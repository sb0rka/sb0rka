package secrets

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"math"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"unicode/utf8"

	"github.com/sb0rka/sb0rka/apps/api/internal/authz"
	"github.com/sb0rka/sb0rka/apps/api/internal/domain/model"
	"github.com/sb0rka/sb0rka/apps/api/internal/service"
	"github.com/sb0rka/sb0rka/apps/api/internal/store/db"
	"github.com/sb0rka/sb0rka/apps/api/internal/transport/runtime"
	secrethook "github.com/sb0rka/sb0rka/apps/api/pkg/secret"
	"github.com/sb0rka/sb0rka/packages/contract"
	coreauth "github.com/sb0rka/sb0rka/packages/core/auth"
	coretransport "github.com/sb0rka/sb0rka/packages/core/transport"
	"github.com/sb0rka/sb0rka/packages/core/transport/authctx"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

type Handler struct {
	deps runtime.Dependencies
}

func NewHandler(deps runtime.Dependencies) *Handler {
	return &Handler{deps: deps}
}

func parseSubjectID(r *http.Request) (uuid.UUID, bool) {
	subjectIDStr, ok := authctx.SubjectIDFromContext(r.Context())
	if !ok {
		return uuid.Nil, false
	}
	subjectID, err := uuid.Parse(strings.TrimSpace(subjectIDStr))
	if err != nil {
		return uuid.Nil, false
	}
	return subjectID, true
}

func parsePathID(raw, name string) (string, error) {
	return runtime.ParsePublicID(raw, name)
}

func parseVersionNo(raw string) (int32, error) {
	versionNo, err := strconv.ParseInt(strings.TrimSpace(raw), 10, 32)
	if err != nil || versionNo <= 0 {
		return 0, errors.New("version_no must be a positive integer")
	}
	return int32(versionNo), nil
}

func (h *Handler) authorize(w http.ResponseWriter, r *http.Request, callerID uuid.UUID, action authz.Action, projectPublicID string) (uuid.UUID, bool) {
	decision, err := h.deps.Authorizer.Authorize(r.Context(), authz.PrincipalFromContext(r.Context(), callerID), action, authz.ResourceRef{
		Type:     "project",
		PublicID: projectPublicID,
	})
	if err != nil {
		h.deps.Log.Error("authorize_failed", "action", action, "project_public_id", projectPublicID, "error", err)
		http.Error(w, "Internal server error", http.StatusInternalServerError)
		return uuid.Nil, false
	}
	if !decision.Allowed {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusForbidden)
		_, _ = w.Write([]byte(`{"error":"forbidden"}`))
		return uuid.Nil, false
	}
	return decision.Resource.ID, true
}

func normalizePayloadKind(raw string) (string, error) {
	kind := strings.TrimSpace(raw)
	if kind == "" {
		return model.SecretPayloadKindText, nil
	}
	switch kind {
	case model.SecretPayloadKindText, model.SecretPayloadKindJSON, model.SecretPayloadKindBinary:
		return kind, nil
	default:
		return "", errors.New("invalid payload_kind")
	}
}

func (h *Handler) encryptSecretValue(r *http.Request, projectID uuid.UUID, secretID uuid.UUID, versionNo int32, protectionClass string, value string) (model.EncryptionKey, []byte, []byte, error) {
	key, err := h.deps.PlatformDatabase.GetActiveEncryptionKey(r.Context(), h.deps.Cfg.AuthConfig.SecretKeyRef)
	if err != nil {
		return model.EncryptionKey{}, nil, nil, err
	}
	aad, err := service.BuildSecretAAD(projectID, secretID, versionNo, protectionClass)
	if err != nil {
		return model.EncryptionKey{}, nil, nil, err
	}
	encryptedMessage, err := h.deps.SecretCrypto.Encrypt(r.Context(), []byte(value), aad, key.KeyRef)
	if err != nil {
		return model.EncryptionKey{}, nil, nil, err
	}
	return key, aad, encryptedMessage, nil
}

// CreateSecret godoc
// @Summary  Создать секрет
// @Tags     secrets
// @Accept   json
// @Produce  json
// @Param    project_id  path      string                         true  "Public ID проекта (10 строчных hex-символов)" minlength(10) maxlength(10)
// @Param    body        body      contract.CreateSecretRequest   true  "Параметры секрета"
// @Description payload_kind: text, json, binary. json requires valid JSON; original text, whitespace and key order are preserved. secret_value is a string containing the complete document. purpose=llm_key генерирует текст независимо от secret_value. purpose=agent_key привязывает секрет к agent_subject_id в той же транзакции; значение передаёт вызывающий.
// @Description Delegated access requires secrets.create and current user RBAC. SOM delegation requires purpose=agent_key for an agent attested by the actor. An agent token can create only its own key.
// @Success  201         {object}  contract.CreateSecretResponse
// @Failure  400         {string}  string
// @Failure  403         {string}  string
// @Failure  404         {string}  string
// @Failure  409         {string}  string
// @Failure  422         {string}  string
// @Security BearerAuth
// @Router   /projects/{project_id}/secret [post]
func (h *Handler) CreateSecret(w http.ResponseWriter, r *http.Request) {
	subjectID, ok := parseSubjectID(r)
	if !ok {
		http.Error(w, "Unauthorized", http.StatusUnauthorized)
		return
	}
	projectPublicID, err := parsePathID(r.PathValue("project_id"), "project_id")
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	projectID, ok := h.authorize(w, r, subjectID, authz.ActionSecretCreate, projectPublicID)
	if !ok {
		return
	}
	if err := h.deps.QuotaHook.BeforeCreateResource(r.Context(), subjectID, projectID, model.ResourceKindSecret); err != nil {
		coretransport.WriteHookError(w, err, h.deps.Log, "assert_resource_quota_failed")
		return
	}

	var req contract.CreateSecretRequest
	r.Body = http.MaxBytesReader(w, r.Body, 512<<10)
	raw, err := io.ReadAll(r.Body)
	if err != nil || !utf8.Valid(raw) {
		http.Error(w, "Invalid request body", http.StatusBadRequest)
		return
	}
	decoder := json.NewDecoder(bytes.NewReader(raw))
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(&req); err != nil || decoder.Decode(new(any)) != io.EOF {
		http.Error(w, "Invalid request body", http.StatusBadRequest)
		return
	}
	name, err := service.ValidateSecretName(req.Name)
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	description, err := service.ValidateCommonDescription(req.Description)
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	if strings.TrimSpace(req.PayloadKind) == "" {
		http.Error(w, "payload_kind is required", http.StatusUnprocessableEntity)
		return
	}
	payloadKind, err := normalizePayloadKind(req.PayloadKind)
	if err != nil {
		http.Error(w, err.Error(), http.StatusUnprocessableEntity)
		return
	}
	identity, _ := authctx.IdentityFromContext(r.Context())
	delegated := identity.ActorSubjectID != ""
	agentCaller := identity.SubjectKind == coreauth.SubjectAgent
	var agentSubjectID *uuid.UUID
	var value string
	hookPurpose := req.Purpose
	if req.Purpose == "agent_key" || delegated && identity.ClientID == coreauth.ClientSOMWeb || agentCaller {
		if req.Purpose != "agent_key" {
			http.Error(w, "agent_key purpose is required", http.StatusUnprocessableEntity)
			return
		}
		value, err = service.ValidateSecretValue(req.SecretValue)
		if err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		rawAgent := strings.TrimSpace(req.AgentSubjectID)
		if agentCaller {
			if rawAgent != "" && rawAgent != identity.SubjectID {
				http.Error(w, "Forbidden", http.StatusForbidden)
				return
			}
			rawAgent = identity.SubjectID
		}
		parsedAgent, parseErr := uuid.Parse(rawAgent)
		if parseErr != nil || parsedAgent == uuid.Nil {
			http.Error(w, "agent_subject_id is required", http.StatusUnprocessableEntity)
			return
		}
		if delegated {
			actorID, actorErr := uuid.Parse(identity.ActorSubjectID)
			attested := false
			if actorErr == nil {
				attested, err = h.deps.PlatformDatabase.AgentOwnedByUser(r.Context(), parsedAgent, actorID, subjectID)
			}
			if err != nil || actorErr != nil {
				http.Error(w, "Authorization unavailable", http.StatusServiceUnavailable)
				return
			}
			if !attested {
				http.Error(w, "Forbidden", http.StatusForbidden)
				return
			}
		} else if !agentCaller {
			member, memberErr := h.deps.PlatformDatabase.IsProjectAgent(r.Context(), projectID, parsedAgent)
			if memberErr != nil {
				http.Error(w, "Authorization unavailable", http.StatusServiceUnavailable)
				return
			}
			if !member {
				http.Error(w, "Agent is not a member of the project", http.StatusForbidden)
				return
			}
		}
		agentSubjectID = &parsedAgent
		hookPurpose = ""
	}
	value, err = h.prepareSecretValue(r.Context(), payloadKind, req.SecretValue, hookPurpose)
	if err != nil {
		coretransport.WriteHookError(w, err, h.deps.Log, "prepare_secret_value_failed")
		return
	}
	secretID, err := h.deps.PlatformDatabase.GenerateResourceID(r.Context())
	if err != nil {
		http.Error(w, "Failed to generate secret id", http.StatusInternalServerError)
		return
	}
	key, aad, encryptedMessage, err := h.encryptSecretValue(r, projectID, secretID, 1, model.SecretProtectionClassServerManaged, value)
	if err != nil {
		h.deps.Log.Error("encrypt_secret_failed", "project_id", projectID, "secret_id", secretID, "error", err)
		http.Error(w, "Failed to encrypt secret value", http.StatusInternalServerError)
		return
	}
	var digest *contract.SecretVersionDigestResponse
	params := db.CreateSecretWithInitialVersionParams{
		AgentSubjectID:        agentSubjectID,
		ProjectID:             projectID,
		SecretID:              secretID,
		Name:                  name,
		Description:           description,
		PayloadKind:           payloadKind,
		ProtectionClass:       model.SecretProtectionClassServerManaged,
		CreatedBySubjectID:    subjectID,
		EncryptionKeyID:       key.ID,
		CryptoProvider:        model.CryptoProviderTinkAEAD,
		CryptoEnvelopeVersion: model.CryptoEnvelopeVersionTinkAEADV1,
		ContentAlgorithm:      key.Algorithm,
		AADContext:            aad,
		EncryptedMessage:      encryptedMessage,
	}
	params.PostInsert = func(ctx context.Context, tx pgx.Tx) error {
		var hookErr error
		digest, hookErr = h.deps.SecretHook.AfterVersion(ctx, tx, secrethook.Version{
			ProjectID: projectID, SecretID: secretID, VersionNo: 1, Value: value,
		}, hookPurpose)
		return hookErr
	}
	secret, version, err := h.deps.PlatformDatabase.CreateSecretWithInitialVersion(r.Context(), params)
	if err != nil {
		if errors.Is(err, db.ErrSecretAlreadyExists) {
			http.Error(w, "Secret with this name already exists", http.StatusConflict)
			return
		}
		coretransport.WriteHookError(w, err, h.deps.Log, "create_secret_failed", "project_id", projectID, "secret_id", secretID)
		return
	}

	versionMeta := toSecretVersionResponse(version)
	versionMeta.Digest = digest
	out := contract.CreateSecretResponse{SecretResponse: toSecretResponse(secret)}
	out.Versions = []contract.SecretVersionResponse{versionMeta}
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusCreated)
	_ = json.NewEncoder(w).Encode(out)
}

// ListSecrets godoc
// @Summary  Список секретов проекта
// @Description Delegated access requires any of secrets.read or secrets.write and current user RBAC. SOM sees only keys bound to its attested agents; an agent sees only its own keys.
// @Tags     secrets
// @Produce  json
// @Param    project_id  path      string                          true  "Public ID проекта (10 строчных hex-символов)" minlength(10) maxlength(10)
// @Success  200         {object}  contract.SecretListResponse
// @Failure  400         {string}  string
// @Failure  403         {string}  string
// @Security BearerAuth
// @Router   /projects/{project_id}/secrets [get]
func (h *Handler) ListSecrets(w http.ResponseWriter, r *http.Request) {
	subjectID, ok := parseSubjectID(r)
	if !ok {
		http.Error(w, "Unauthorized", http.StatusUnauthorized)
		return
	}
	projectPublicID, err := parsePathID(r.PathValue("project_id"), "project_id")
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	projectID, ok := h.authorize(w, r, subjectID, authz.ActionSecretList, projectPublicID)
	if !ok {
		return
	}
	rows, err := h.deps.PlatformDatabase.ListSecrets(r.Context(), projectID)
	if err != nil {
		h.deps.Log.Error("list_secrets_failed", "error", err)
		http.Error(w, "Failed to list secrets", http.StatusInternalServerError)
		return
	}
	if identity, delegated := authz.DelegatedIdentity(r.Context()); delegated && identity.ClientID == coreauth.ClientSOMWeb {
		accessible, err := h.deps.PlatformDatabase.ListUserAgentSecretIDs(r.Context(), projectPublicID, identity.ActorSubjectID, identity.SubjectID)
		if err != nil {
			h.deps.Log.Error("list_accessible_secrets_failed", "error", err)
			http.Error(w, "Authorization unavailable", http.StatusServiceUnavailable)
			return
		}
		rows = slices.DeleteFunc(rows, func(s model.Secret) bool { return !slices.Contains(accessible, s.PublicID) })
	} else if identity, ok := authctx.IdentityFromContext(r.Context()); ok && identity.SubjectKind == coreauth.SubjectAgent {
		accessible, err := h.deps.PlatformDatabase.ListAgentSecretIDs(r.Context(), projectPublicID, identity.SubjectID)
		if err != nil {
			h.deps.Log.Error("list_agent_secrets_failed", "error", err)
			http.Error(w, "Authorization unavailable", http.StatusServiceUnavailable)
			return
		}
		rows = slices.DeleteFunc(rows, func(s model.Secret) bool { return !slices.Contains(accessible, s.PublicID) })
	}
	out := make([]contract.SecretListItem, 0, len(rows))
	for _, s := range rows {
		out = append(out, toSecretListItem(s))
	}

	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusOK)
	_ = json.NewEncoder(w).Encode(contract.SecretListResponse{
		ProjectID: projectID.String(),
		Secrets:   out,
	})
}

// GetSecret godoc
// @Summary  Получить метаданные секрета
// @Description Возвращает метаданные секрета, versions и agent_subject_ids. Delegated access requires secrets.read; secret values require secrets.reveal on a separate reveal route.
// @Tags     secrets
// @Produce  json
// @Param    project_id   path      string                    true  "Public ID проекта (10 строчных hex-символов)" minlength(10) maxlength(10)
// @Param    resource_id  path      string                    true  "Public ID ресурса (12 строчных hex-символов)" minlength(12) maxlength(12)
// @Success  200          {object}  contract.SecretResponse
// @Failure  400          {string}  string
// @Failure  403          {string}  string
// @Failure  404          {string}  string
// @Security BearerAuth
// @Router   /projects/{project_id}/resources/{resource_id}/secret [get]
func (h *Handler) GetSecret(w http.ResponseWriter, r *http.Request) {
	subjectID, ok := parseSubjectID(r)
	if !ok {
		http.Error(w, "Unauthorized", http.StatusUnauthorized)
		return
	}
	projectPublicID, secretPublicID, ok := h.parseSecretPath(w, r)
	if !ok {
		return
	}
	projectID, ok := h.authorize(w, r, subjectID, authz.ActionSecretReadMeta, projectPublicID)
	if !ok {
		return
	}
	secret, err := h.deps.PlatformDatabase.GetSecretByPublicID(r.Context(), projectID, secretPublicID)
	if err != nil {
		h.writeSecretStoreError(w, "get_secret_failed", projectID, secretPublicID, err)
		return
	}
	versions, err := h.deps.PlatformDatabase.ListSecretVersions(r.Context(), projectID, secretPublicID)
	if err != nil {
		h.writeSecretStoreError(w, "list_secret_versions_failed", projectID, secretPublicID, err)
		return
	}
	digests, err := h.deps.SecretHook.Digests(r.Context(), projectID, secret.ResourceID)
	if err != nil {
		coretransport.WriteHookError(w, err, h.deps.Log, "read_secret_digests_failed")
		return
	}
	out := toSecretResponse(secret)
	agentIDs, err := h.deps.PlatformDatabase.ListSecretAgentIDs(r.Context(), projectID, secret.ResourceID)
	if err != nil {
		h.writeSecretStoreError(w, "list_secret_agents_failed", projectID, secretPublicID, err)
		return
	}
	out.AgentSubjectIDs = make([]string, 0, len(agentIDs))
	for _, id := range agentIDs {
		out.AgentSubjectIDs = append(out.AgentSubjectIDs, id.String())
	}
	out.Versions = make([]contract.SecretVersionResponse, 0, len(versions))
	for _, version := range versions {
		meta := toSecretVersionResponse(version)
		if digest, exists := digests[version.VersionNo]; exists {
			meta.Digest = &digest
		}
		out.Versions = append(out.Versions, meta)
	}
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusOK)
	_ = json.NewEncoder(w).Encode(out)
}

// UpdateSecret godoc
// @Summary  Обновить метаданные секрета
// @Description Обновляет описание. Непереданное description сохраняется, пустая строка очищает его.
// @Tags     secrets
// @Accept   json
// @Produce  json
// @Param    project_id   path      string                         true  "Public ID проекта (10 строчных hex-символов)" minlength(10) maxlength(10)
// @Param    resource_id  path      string                         true  "Public ID ресурса (12 строчных hex-символов)" minlength(12) maxlength(12)
// @Param    body         body      contract.UpdateSecretRequest   true  "Изменяемые поля"
// @Success  200          {object}  contract.SecretResponse
// @Failure  400          {string}  string
// @Failure  403          {string}  string
// @Failure  404          {string}  string
// @Failure  422          {string}  string
// @Security BearerAuth
// @Router   /projects/{project_id}/resources/{resource_id}/secret [patch]
func (h *Handler) UpdateSecret(w http.ResponseWriter, r *http.Request) {
	subjectID, ok := parseSubjectID(r)
	if !ok {
		http.Error(w, "Unauthorized", http.StatusUnauthorized)
		return
	}
	projectPublicID, secretPublicID, ok := h.parseSecretPath(w, r)
	if !ok {
		return
	}
	projectID, ok := h.authorize(w, r, subjectID, authz.ActionSecretUpdateMeta, projectPublicID)
	if !ok {
		return
	}
	var req contract.UpdateSecretRequest
	decoder := json.NewDecoder(r.Body)
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(&req); err != nil {
		http.Error(w, "Invalid request body", http.StatusBadRequest)
		return
	}
	description, err := service.ValidateCommonDescription(req.Description)
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	params := db.UpdateSecretMetaParams{
		ProjectID: projectID, ResourcePublicID: secretPublicID,
		Description: description, UpdateDescription: req.Description != nil,
	}
	secret, err := h.deps.PlatformDatabase.UpdateSecretMeta(r.Context(), params)
	if err != nil {
		h.writeSecretMutationError(w, "update_secret_failed", projectID, secretPublicID, err)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusOK)
	_ = json.NewEncoder(w).Encode(toSecretResponse(secret))
}

// ListSecretVersions godoc
// @Summary  Список версий секрета
// @Description Delegated access requires secrets.read and current user RBAC.
// @Tags     secrets
// @Produce  json
// @Param    project_id   path      string                              true  "Public ID проекта (10 строчных hex-символов)" minlength(10) maxlength(10)
// @Param    resource_id  path      string                              true  "Public ID ресурса (12 строчных hex-символов)" minlength(12) maxlength(12)
// @Success  200          {object}  contract.SecretVersionListResponse
// @Failure  400          {string}  string
// @Failure  403          {string}  string
// @Failure  404          {string}  string
// @Security BearerAuth
// @Router   /projects/{project_id}/resources/{resource_id}/secret/versions [get]
func (h *Handler) ListSecretVersions(w http.ResponseWriter, r *http.Request) {
	subjectID, ok := parseSubjectID(r)
	if !ok {
		http.Error(w, "Unauthorized", http.StatusUnauthorized)
		return
	}
	projectPublicID, secretPublicID, ok := h.parseSecretPath(w, r)
	if !ok {
		return
	}
	projectID, ok := h.authorize(w, r, subjectID, authz.ActionSecretVersionList, projectPublicID)
	if !ok {
		return
	}
	versions, err := h.deps.PlatformDatabase.ListSecretVersions(r.Context(), projectID, secretPublicID)
	if err != nil {
		h.writeSecretStoreError(w, "list_secret_versions_failed", projectID, secretPublicID, err)
		return
	}
	out := make([]contract.SecretVersionListItem, 0, len(versions))
	for _, version := range versions {
		out = append(out, toSecretVersionListItem(version))
	}
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusOK)
	_ = json.NewEncoder(w).Encode(contract.SecretVersionListResponse{
		ProjectID: projectID.String(),
		SecretID:  versions[0].SecretID.String(),
		Versions:  out,
	})
}

// GetSecretVersion godoc
// @Summary  Получить версию секрета
// @Description Delegated access requires secrets.read and current user RBAC.
// @Tags     secrets
// @Produce  json
// @Param    project_id   path      string                           true  "Public ID проекта (10 строчных hex-символов)" minlength(10) maxlength(10)
// @Param    resource_id  path      string                           true  "Public ID ресурса (12 строчных hex-символов)" minlength(12) maxlength(12)
// @Param    version_no   path      integer                          true  "Номер версии" format(int32)
// @Success  200          {object}  contract.SecretVersionResponse
// @Failure  400          {string}  string
// @Failure  403          {string}  string
// @Failure  404          {string}  string
// @Security BearerAuth
// @Router   /projects/{project_id}/resources/{resource_id}/secret/versions/{version_no} [get]
func (h *Handler) GetSecretVersion(w http.ResponseWriter, r *http.Request) {
	subjectID, ok := parseSubjectID(r)
	if !ok {
		http.Error(w, "Unauthorized", http.StatusUnauthorized)
		return
	}
	projectPublicID, secretPublicID, ok := h.parseSecretPath(w, r)
	if !ok {
		return
	}
	versionNo, err := parseVersionNo(r.PathValue("version_no"))
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	projectID, ok := h.authorize(w, r, subjectID, authz.ActionSecretVersionRead, projectPublicID)
	if !ok {
		return
	}
	version, err := h.deps.PlatformDatabase.GetSecretVersion(r.Context(), projectID, secretPublicID, versionNo)
	if err != nil {
		h.writeSecretStoreError(w, "get_secret_version_failed", projectID, secretPublicID, err)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusOK)
	_ = json.NewEncoder(w).Encode(toSecretVersionResponse(version))
}

// CreateSecretVersion godoc
// @Summary  Создать новую версию секрета
// @Description Для payload_kind=json проверяется синтаксис JSON; исходный текст сохраняется без переформатирования. При наличии secret_llm_keys сервер генерирует новую версию и digest независимо от переданного secret_value.
// @Tags     secrets
// @Accept   json
// @Produce  json
// @Param    project_id   path      string                                true  "Public ID проекта (10 строчных hex-символов)" minlength(10) maxlength(10)
// @Param    resource_id  path      string                                true  "Public ID ресурса (12 строчных hex-символов)" minlength(12) maxlength(12)
// @Param    body         body      contract.CreateSecretVersionRequest   true  "Значение секрета"
// @Success  201          {object}  contract.SecretVersionResponse
// @Failure  400          {string}  string
// @Failure  403          {string}  string
// @Failure  404          {string}  string
// @Failure  409          {string}  string
// @Failure  422          {string}  string
// @Security BearerAuth
// @Router   /projects/{project_id}/resources/{resource_id}/secret/versions [post]
func (h *Handler) CreateSecretVersion(w http.ResponseWriter, r *http.Request) {
	subjectID, ok := parseSubjectID(r)
	if !ok {
		http.Error(w, "Unauthorized", http.StatusUnauthorized)
		return
	}
	projectPublicID, secretPublicID, ok := h.parseSecretPath(w, r)
	if !ok {
		return
	}
	projectID, ok := h.authorize(w, r, subjectID, authz.ActionSecretVersionCreate, projectPublicID)
	if !ok {
		return
	}
	secret, err := h.deps.PlatformDatabase.GetSecretByPublicID(r.Context(), projectID, secretPublicID)
	if err != nil {
		h.writeSecretStoreError(w, "get_secret_failed", projectID, secretPublicID, err)
		return
	}
	if _, err := normalizePayloadKind(secret.PayloadKind); err != nil {
		http.Error(w, "Unsupported secret payload_kind", http.StatusUnprocessableEntity)
		return
	}
	var req contract.CreateSecretVersionRequest
	r.Body = http.MaxBytesReader(w, r.Body, 512<<10)
	raw, err := io.ReadAll(r.Body)
	if err != nil || !utf8.Valid(raw) {
		http.Error(w, "Invalid request body", http.StatusBadRequest)
		return
	}
	decoder := json.NewDecoder(bytes.NewReader(raw))
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(&req); err != nil || decoder.Decode(new(any)) != io.EOF {
		http.Error(w, "Invalid request body", http.StatusBadRequest)
		return
	}
	purpose, err := h.deps.SecretHook.VersionPurpose(r.Context(), projectID, secret.ResourceID)
	if err != nil {
		coretransport.WriteHookError(w, err, h.deps.Log, "resolve_secret_version_purpose_failed")
		return
	}
	value, err := h.prepareSecretValue(r.Context(), secret.PayloadKind, req.SecretValue, purpose)
	if err != nil {
		coretransport.WriteHookError(w, err, h.deps.Log, "prepare_secret_value_failed")
		return
	}
	if secret.CurrentVersionNo == math.MaxInt32 {
		http.Error(w, "Secret version limit reached", http.StatusConflict)
		return
	}
	secretID := secret.ResourceID
	newVersionNo := secret.CurrentVersionNo + 1
	key, aad, encryptedMessage, err := h.encryptSecretValue(r, projectID, secretID, newVersionNo, secret.ProtectionClass, value)
	if err != nil {
		h.deps.Log.Error("encrypt_secret_version_failed", "project_id", projectID, "secret_id", secretID, "version_no", newVersionNo, "error", err)
		http.Error(w, "Failed to encrypt secret value", http.StatusInternalServerError)
		return
	}
	var digest *contract.SecretVersionDigestResponse
	params := db.CreateSecretVersionParams{
		ProjectID:             projectID,
		SecretID:              secretID,
		VersionNo:             newVersionNo,
		CreatedBySubjectID:    subjectID,
		EncryptionKeyID:       key.ID,
		CryptoProvider:        model.CryptoProviderTinkAEAD,
		CryptoEnvelopeVersion: model.CryptoEnvelopeVersionTinkAEADV1,
		ContentAlgorithm:      key.Algorithm,
		AADContext:            aad,
		EncryptedMessage:      encryptedMessage,
	}
	params.PostInsert = func(ctx context.Context, tx pgx.Tx) error {
		var hookErr error
		digest, hookErr = h.deps.SecretHook.AfterVersion(ctx, tx, secrethook.Version{
			ProjectID: projectID, SecretID: secretID, VersionNo: newVersionNo, Value: value,
		}, purpose)
		return hookErr
	}
	version, err := h.deps.PlatformDatabase.CreateSecretVersion(r.Context(), params)
	if err != nil {
		if errors.Is(err, db.ErrInvalidSecretVersion) {
			http.Error(w, "Secret version conflict", http.StatusConflict)
			return
		}
		h.writeSecretMutationError(w, "create_secret_version_failed", projectID, secretPublicID, err)
		return
	}
	out := toSecretVersionResponse(version)
	out.Digest = digest
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusCreated)
	_ = json.NewEncoder(w).Encode(out)
}

// DisableSecretVersion godoc
// @Summary  Отключить версию секрета
// @Tags     secrets
// @Produce  json
// @Param    project_id   path      string                           true  "Public ID проекта (10 строчных hex-символов)" minlength(10) maxlength(10)
// @Param    resource_id  path      string                           true  "Public ID ресурса (12 строчных hex-символов)" minlength(12) maxlength(12)
// @Param    version_no   path      integer                          true  "Номер версии" format(int32)
// @Success  200          {object}  contract.SecretVersionResponse
// @Success  204          "Already disabled"
// @Failure  400          {string}  string
// @Failure  403          {string}  string
// @Failure  404          {string}  string
// @Failure  409          {string}  string
// @Security BearerAuth
// @Router   /projects/{project_id}/resources/{resource_id}/secret/versions/{version_no}/disable [post]
func (h *Handler) DisableSecretVersion(w http.ResponseWriter, r *http.Request) {
	subjectID, ok := parseSubjectID(r)
	if !ok {
		http.Error(w, "Unauthorized", http.StatusUnauthorized)
		return
	}
	projectPublicID, secretPublicID, ok := h.parseSecretPath(w, r)
	if !ok {
		return
	}
	versionNo, err := parseVersionNo(r.PathValue("version_no"))
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	projectID, ok := h.authorize(w, r, subjectID, authz.ActionSecretVersionDisable, projectPublicID)
	if !ok {
		return
	}
	version, err := h.deps.PlatformDatabase.DisableSecretVersion(r.Context(), projectID, secretPublicID, versionNo)
	if err != nil {
		if errors.Is(err, db.ErrSecretVersionAlreadyDisabled) {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		h.writeSecretStoreError(w, "disable_secret_version_failed", projectID, secretPublicID, err)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusOK)
	_ = json.NewEncoder(w).Encode(toSecretVersionResponse(version))
}

// RevealSecret godoc
// @Summary  Раскрыть значение текущей версии секрета
// @Description Delegated access requires secrets.reveal and current user reveal permission. secrets.read does not grant access to the value.
// @Tags     secrets
// @Produce  json
// @Param    project_id   path      string                         true  "Public ID проекта (10 строчных hex-символов)" minlength(10) maxlength(10)
// @Param    resource_id  path      string                         true  "Public ID ресурса (12 строчных hex-символов)" minlength(12) maxlength(12)
// @Success  200          {object}  contract.RevealSecretResponse
// @Failure  400          {string}  string
// @Failure  403          {string}  string
// @Failure  404          {string}  string
// @Failure  409          {string}  string
// @Security BearerAuth
// @Router   /projects/{project_id}/resources/{resource_id}/secret/reveal [post]
func (h *Handler) RevealSecret(w http.ResponseWriter, r *http.Request) {
	subjectID, ok := parseSubjectID(r)
	if !ok {
		http.Error(w, "Unauthorized", http.StatusUnauthorized)
		return
	}
	projectPublicID, secretPublicID, ok := h.parseSecretPath(w, r)
	if !ok {
		return
	}
	projectID, ok := h.authorize(w, r, subjectID, authz.ActionSecretReveal, projectPublicID)
	if !ok {
		return
	}
	secret, err := h.deps.PlatformDatabase.GetSecretByPublicID(r.Context(), projectID, secretPublicID)
	if err != nil {
		h.writeSecretStoreError(w, "get_secret_failed", projectID, secretPublicID, err)
		return
	}
	h.revealSecretVersion(w, r, projectID, secret.ResourceID, secret.CurrentVersionNo)
}

// RevealSecretVersion godoc
// @Summary  Раскрыть значение версии секрета
// @Description Delegated access requires secrets.reveal and current user reveal permission. secrets.read does not grant access to the value.
// @Tags     secrets
// @Produce  json
// @Param    project_id   path      string                         true  "Public ID проекта (10 строчных hex-символов)" minlength(10) maxlength(10)
// @Param    resource_id  path      string                         true  "Public ID ресурса (12 строчных hex-символов)" minlength(12) maxlength(12)
// @Param    version_no   path      integer                        true  "Номер версии" format(int32)
// @Success  200          {object}  contract.RevealSecretResponse
// @Failure  400          {string}  string
// @Failure  403          {string}  string
// @Failure  404          {string}  string
// @Failure  409          {string}  string
// @Security BearerAuth
// @Router   /projects/{project_id}/resources/{resource_id}/secret/versions/{version_no}/reveal [post]
func (h *Handler) RevealSecretVersion(w http.ResponseWriter, r *http.Request) {
	subjectID, ok := parseSubjectID(r)
	if !ok {
		http.Error(w, "Unauthorized", http.StatusUnauthorized)
		return
	}
	projectPublicID, secretPublicID, ok := h.parseSecretPath(w, r)
	if !ok {
		return
	}
	versionNo, err := parseVersionNo(r.PathValue("version_no"))
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	projectID, ok := h.authorize(w, r, subjectID, authz.ActionSecretReveal, projectPublicID)
	if !ok {
		return
	}
	secret, version, material, err := h.deps.PlatformDatabase.GetSecretMaterialForRevealByPublicID(r.Context(), projectID, secretPublicID, versionNo)
	if err != nil {
		h.writeSecretStoreError(w, "get_secret_material_failed", projectID, secretPublicID, err)
		return
	}
	h.writeRevealedSecret(w, r, secret, version, material)
}

// ApplySecretVersionPasswordVerifier godoc
// @Summary  Применить SCRAM-verifier пароля БД для версии секрета
// @Tags     secrets
// @Produce  json
// @Param    project_id   path      string                                          true  "Public ID проекта (10 строчных hex-символов)" minlength(10) maxlength(10)
// @Param    resource_id  path      string                                          true  "Public ID ресурса (12 строчных hex-символов)" minlength(12) maxlength(12)
// @Param    version_no   path      integer                                         true  "Номер версии" format(int32)
// @Success  200          {object}  contract.ApplySecretPasswordVerifierResponse
// @Failure  400          {string}  string
// @Failure  403          {string}  string
// @Failure  404          {string}  string
// @Failure  409          {string}  string
// @Failure  422          {string}  string
// @Security BearerAuth
// @Router   /projects/{project_id}/resources/{resource_id}/secret/versions/{version_no}/verifier/apply [post]
func (h *Handler) ApplySecretVersionPasswordVerifier(w http.ResponseWriter, r *http.Request) {
	subjectID, ok := parseSubjectID(r)
	if !ok {
		http.Error(w, "Unauthorized", http.StatusUnauthorized)
		return
	}
	projectPublicID, secretPublicID, ok := h.parseSecretPath(w, r)
	if !ok {
		return
	}
	versionNo, err := parseVersionNo(r.PathValue("version_no"))
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	projectID, ok := h.authorize(w, r, subjectID, authz.ActionSecretReveal, projectPublicID)
	if !ok {
		return
	}
	secretID, isDBPasswordSecret, err := h.deps.PlatformDatabase.IsDatabasePasswordSecretByPublicID(r.Context(), projectID, secretPublicID)
	if err != nil {
		h.writeSecretStoreError(w, "check_db_password_secret_failed", projectID, secretPublicID, err)
		return
	}
	if !isDBPasswordSecret {
		http.Error(w, "Secret is not a database password secret", http.StatusUnprocessableEntity)
		return
	}
	secret, version, material, err := h.deps.PlatformDatabase.GetSecretMaterialForReveal(r.Context(), projectID, secretID, versionNo)
	if err != nil {
		h.writeSecretStoreError(w, "get_secret_material_failed", projectID, secretPublicID, err)
		return
	}
	if version.State != model.SecretVersionStateActive {
		http.Error(w, "Secret version is not active", http.StatusConflict)
		return
	}
	if secret.PayloadKind != model.SecretPayloadKindText {
		http.Error(w, "Only text payload_kind can be used as a database password", http.StatusUnprocessableEntity)
		return
	}
	aad, err := service.BuildSecretAAD(projectID, secretID, version.VersionNo, secret.ProtectionClass)
	if err != nil {
		http.Error(w, "Failed to build secret AAD", http.StatusInternalServerError)
		return
	}
	plain, err := h.deps.SecretCrypto.Decrypt(r.Context(), material.EncryptedMessage, aad, material.EncryptionKeyRef)
	if err != nil {
		h.deps.Log.Error("decrypt_secret_failed", "project_id", projectID, "secret_id", secretID, "version_no", version.VersionNo, "crypto_provider", material.CryptoProvider, "encryption_key_id", material.EncryptionKeyID, "error", err)
		http.Error(w, "Failed to decrypt secret value", http.StatusInternalServerError)
		return
	}
	passwordVerifier, err := service.GeneratePostgresSCRAMSHA256Verifier(string(plain))
	if err != nil {
		h.deps.Log.Error("generate_db_password_verifier_failed", "project_id", projectID, "secret_id", secretID, "version_no", versionNo, "error", err)
		http.Error(w, "Failed to prepare database password verifier", http.StatusInternalServerError)
		return
	}
	verifierRow, err := h.deps.PlatformDatabase.SetDatabasePasswordSecretVerifier(r.Context(), projectID, secretID, versionNo, passwordVerifier)
	if err != nil {
		h.writeSecretStoreError(w, "set_db_password_verifier_failed", projectID, secretPublicID, err)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusOK)
	_ = json.NewEncoder(w).Encode(contract.ApplySecretPasswordVerifierResponse{
		ProjectID:    projectID.String(),
		SecretID:     secretID.String(),
		VersionNo:    versionNo,
		DBInstanceID: verifierRow.DBInstanceID.String(),
	})
}

func (h *Handler) revealSecretVersion(w http.ResponseWriter, r *http.Request, projectID uuid.UUID, secretID uuid.UUID, versionNo int32) {
	secret, version, material, err := h.deps.PlatformDatabase.GetSecretMaterialForReveal(r.Context(), projectID, secretID, versionNo)
	if err != nil {
		h.writeSecretStoreError(w, "get_secret_material_failed", projectID, secretID.String(), err)
		return
	}
	h.writeRevealedSecret(w, r, secret, version, material)
}

func (h *Handler) writeRevealedSecret(w http.ResponseWriter, r *http.Request, secret model.Secret, version model.SecretVersion, material model.SecretMaterial) {
	projectID, secretID := secret.ProjectID, secret.ResourceID
	switch version.State {
	case model.SecretVersionStateActive, model.SecretVersionStateDisabled:
	default:
		http.Error(w, "Unsupported secret version state", http.StatusConflict)
		return
	}
	aad, err := service.BuildSecretAAD(projectID, secretID, version.VersionNo, secret.ProtectionClass)
	if err != nil {
		http.Error(w, "Failed to build secret AAD", http.StatusInternalServerError)
		return
	}
	value, err := h.deps.SecretCrypto.Decrypt(r.Context(), material.EncryptedMessage, aad, material.EncryptionKeyRef)
	if err != nil {
		h.deps.Log.Error("decrypt_secret_failed", "project_id", projectID, "secret_id", secretID, "version_no", version.VersionNo, "crypto_provider", material.CryptoProvider, "encryption_key_id", material.EncryptionKeyID, "error", err)
		http.Error(w, "Failed to decrypt secret value", http.StatusInternalServerError)
		return
	}
	if err := h.deps.PlatformDatabase.RecordSecretReveal(r.Context(), projectID, secretID); err != nil {
		h.writeSecretStoreError(w, "record_secret_reveal_failed", projectID, secretID.String(), err)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("Pragma", "no-cache")
	w.WriteHeader(http.StatusOK)
	_ = json.NewEncoder(w).Encode(contract.RevealSecretResponse{
		ProjectID:   projectID.String(),
		SecretID:    secretID.String(),
		VersionNo:   version.VersionNo,
		PayloadKind: secret.PayloadKind,
		Value:       string(value),
	})
}

// DeleteSecret godoc
// @Summary  Удалить секрет
// @Tags     secrets
// @Param    project_id   path  string  true  "Public ID проекта (10 строчных hex-символов)" minlength(10) maxlength(10)
// @Param    resource_id  path  string  true  "Public ID ресурса (12 строчных hex-символов)" minlength(12) maxlength(12)
// @Success  204          "No Content"
// @Failure  400          {string}  string
// @Failure  403          {string}  string
// @Failure  404          {string}  string
// @Failure  409          {string}  string
// @Security BearerAuth
// @Router   /projects/{project_id}/resources/{resource_id}/secret [delete]
func (h *Handler) DeleteSecret(w http.ResponseWriter, r *http.Request) {
	subjectID, ok := parseSubjectID(r)
	if !ok {
		http.Error(w, "Unauthorized", http.StatusUnauthorized)
		return
	}
	projectPublicID, secretPublicID, ok := h.parseSecretPath(w, r)
	if !ok {
		return
	}
	projectID, ok := h.authorize(w, r, subjectID, authz.ActionSecretDelete, projectPublicID)
	if !ok {
		return
	}
	err := h.deps.PlatformDatabase.DeleteSecret(r.Context(), projectID, secretPublicID)
	if err != nil {
		h.writeSecretStoreError(w, "delete_secret_failed", projectID, secretPublicID, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *Handler) parseSecretPath(w http.ResponseWriter, r *http.Request) (string, string, bool) {
	projectPublicID, err := parsePathID(r.PathValue("project_id"), "project_id")
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return "", "", false
	}
	secretPublicID, err := parsePathID(r.PathValue("resource_id"), "resource_id")
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return "", "", false
	}
	return projectPublicID, secretPublicID, true
}

func (h *Handler) writeSecretStoreError(w http.ResponseWriter, event string, projectID uuid.UUID, secretID string, err error) {
	switch {
	case errors.Is(err, db.ErrResourceNotFound):
		http.Error(w, "Secret not found", http.StatusNotFound)
	case errors.Is(err, db.ErrResourceInUse), errors.Is(err, db.ErrInvalidSecretVersion),
		errors.Is(err, db.ErrCannotDisableCurrentSecretVersion), errors.Is(err, db.ErrSecretVersionReferencedByDBVerifier):
		switch {
		case errors.Is(err, db.ErrCannotDisableCurrentSecretVersion):
			http.Error(w, "Cannot disable current secret version", http.StatusConflict)
		case errors.Is(err, db.ErrSecretVersionReferencedByDBVerifier):
			http.Error(w, "Secret version is referenced by a database password verifier", http.StatusConflict)
		case errors.Is(err, db.ErrResourceInUse):
			http.Error(w, "Secret is in use by a database", http.StatusConflict)
		default:
			http.Error(w, "Secret version conflict", http.StatusConflict)
		}
	case errors.Is(err, db.ErrEncryptionKeyNotFound):
		http.Error(w, "Encryption key not found", http.StatusInternalServerError)
	case errors.Is(err, db.ErrDBPasswordVerifierNotUpdated):
		http.Error(w, "Database password verifier could not be updated", http.StatusConflict)
	default:
		h.deps.Log.Error(event, "project_id", projectID, "secret_id", secretID, "error", err)
		http.Error(w, "Failed to process secret", http.StatusInternalServerError)
	}
}

func toSecretListItem(s model.Secret) contract.SecretListItem {
	return contract.SecretListItem{
		PublicID:             s.PublicID,
		SecretID:             s.ResourceID.String(),
		Name:                 s.Name,
		Description:          s.Description,
		PayloadKind:          s.PayloadKind,
		ProtectionClass:      s.ProtectionClass,
		CurrentVersionNo:     s.CurrentVersionNo,
		CreatedBySubjectID:   s.CreatedBySubjectID.String(),
		CreatedBySubjectKind: s.CreatedBySubjectKind,
		CreatedAt:            s.CreatedAt,
		UpdatedAt:            s.UpdatedAt,
	}
}

func toSecretResponse(s model.Secret) contract.SecretResponse {
	resp := contract.SecretResponse{
		PublicID:             s.PublicID,
		ProjectID:            s.ProjectID.String(),
		SecretID:             s.ResourceID.String(),
		Name:                 s.Name,
		Description:          s.Description,
		PayloadKind:          s.PayloadKind,
		ProtectionClass:      s.ProtectionClass,
		CurrentVersionNo:     s.CurrentVersionNo,
		CreatedBySubjectID:   s.CreatedBySubjectID.String(),
		CreatedBySubjectKind: s.CreatedBySubjectKind,
		CreatedAt:            s.CreatedAt,
		UpdatedAt:            s.UpdatedAt,
		ScheduledDestroyAt:   s.ScheduledDestroyAt,
	}
	if s.ResourceState != nil {
		resp.ResourceState = &contract.ResourceStateResponse{
			RuntimeState: s.ResourceState.RuntimeState,
			CreatedAt:    s.ResourceState.CreatedAt,
			UpdatedAt:    s.ResourceState.UpdatedAt,
		}
	}
	if len(s.Tags) > 0 {
		resp.Tags = make([]contract.TagResponse, 0, len(s.Tags))
		for _, tag := range s.Tags {
			resp.Tags = append(resp.Tags, contract.TagResponse{
				ID:         tag.ID,
				ProjectID:  tag.ProjectID.String(),
				TagKey:     tag.TagKey,
				TagValue:   tag.TagValue,
				Color:      tag.Color,
				IsSystem:   tag.IsSystem,
				IsReadonly: tag.IsReadonly,
			})
		}
	}
	if s.PasswordVerifier != nil {
		resp.PasswordVerifier = &contract.SecretPasswordVerifierResponse{
			PasswordDesiredVersion: s.PasswordVerifier.PasswordDesiredVersion,
			PasswordDesiredState:   s.PasswordVerifier.PasswordDesiredState,
			CreatedAt:              s.PasswordVerifier.CreatedAt,
			UpdatedAt:              s.PasswordVerifier.UpdatedAt,
		}
	}
	return resp
}

func toSecretVersionListItem(v model.SecretVersion) contract.SecretVersionListItem {
	return contract.SecretVersionListItem{
		VersionNo:          v.VersionNo,
		State:              v.State,
		CreatedBySubjectID: v.CreatedBySubjectID.String(),
		CreatedAt:          v.CreatedAt,
		UpdatedAt:          v.UpdatedAt,
	}
}

func toSecretVersionResponse(v model.SecretVersion) contract.SecretVersionResponse {
	return contract.SecretVersionResponse{
		ProjectID:          v.ProjectID.String(),
		SecretID:           v.SecretID.String(),
		VersionNo:          v.VersionNo,
		State:              v.State,
		CreatedBySubjectID: v.CreatedBySubjectID.String(),
		CreatedAt:          v.CreatedAt,
		UpdatedAt:          v.UpdatedAt,
		DisabledAt:         v.DisabledAt,
	}
}
