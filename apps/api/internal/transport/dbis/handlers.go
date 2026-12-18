package dbis

import (
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strings"

	"github.com/sb0rka/sb0rka/apps/api/internal/authz"
	"github.com/sb0rka/sb0rka/apps/api/internal/domain/model"
	"github.com/sb0rka/sb0rka/apps/api/internal/service"
	"github.com/sb0rka/sb0rka/apps/api/internal/store/db"
	"github.com/sb0rka/sb0rka/apps/api/internal/transport/runtime"
	"github.com/sb0rka/sb0rka/packages/contract"
	coretransport "github.com/sb0rka/sb0rka/packages/core/transport"
	"github.com/sb0rka/sb0rka/packages/core/transport/authctx"

	"github.com/google/uuid"
)

type Handler struct {
	deps runtime.Dependencies
}

func NewHandler(deps runtime.Dependencies) *Handler {
	return &Handler{deps: deps}
}

func parseSubjectID(r *http.Request) (uuid.UUID, bool) {
	raw, ok := authctx.SubjectIDFromContext(r.Context())
	if !ok {
		return uuid.Nil, false
	}
	id, err := uuid.Parse(strings.TrimSpace(raw))
	if err != nil {
		return uuid.Nil, false
	}
	return id, true
}

func parsePathID(raw, name string) (string, error) {
	return runtime.ParsePublicID(raw, name)
}

func (h *Handler) authorize(w http.ResponseWriter, r *http.Request, callerID uuid.UUID, action authz.Action, resource authz.ResourceRef) (uuid.UUID, bool) {
	decision, err := h.deps.Authorizer.Authorize(r.Context(), authz.PrincipalFromContext(r.Context(), callerID), action, resource)
	if err != nil {
		h.deps.Log.Error("authorize_failed", "action", action, "project_id", resource.ID, "project_public_id", resource.PublicID, "error", err)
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

// CreateDBInstance godoc
// @Summary  Создать инстанс БД
// @Tags     dbis
// @Accept   json
// @Produce  json
// @Param    project_id  path      string                              true  "Public ID проекта (10 строчных hex-символов)" minlength(10) maxlength(10)
// @Param    body        body      contract.CreateDBInstanceRequest    true  "Параметры инстанса БД"
// @Success  201         {object}  contract.DatabaseWithSecretResponse
// @Failure  400         {string}  string
// @Failure  403         {string}  string
// @Failure  404         {string}  string
// @Failure  409         {string}  string
// @Security BearerAuth
// @Router   /projects/{project_id}/dbi [post]
func (h *Handler) CreateDBInstance(w http.ResponseWriter, r *http.Request) {
	if true {
		http.Error(w, "not implemented", http.StatusNotImplemented)
		return
	}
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
	projectID, ok := h.authorize(w, r, subjectID, authz.ActionDBCreate, authz.ResourceRef{Type: "project", PublicID: projectPublicID})
	if !ok {
		return
	}

	var req contract.CreateDBInstanceRequest
	decoder := json.NewDecoder(r.Body)
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(&req); err != nil {
		http.Error(w, "Invalid request body", http.StatusBadRequest)
		return
	}
	name, err := service.ValidateCommonName(req.Name)
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	normalizedName, err := service.NormalizeDatabaseName(req.Name)
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	description, err := service.ValidateCommonDescription(req.Description)
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}

	if err := h.deps.QuotaHook.BeforeCreateResource(r.Context(), subjectID, projectID, model.ResourceKindDatabase); err != nil {
		coretransport.WriteHookError(w, err, h.deps.Log, "assert_resource_quota_failed")
		return
	}

	secretValue, err := service.GenerateAlphaNumPassword()
	if err != nil {
		h.deps.Log.Error("generate_password_failed", "error", err)
		http.Error(w, "Failed to generate password", http.StatusInternalServerError)
		return
	}
	dbID, err := h.deps.PlatformDatabase.GenerateResourceID(r.Context())
	if err != nil {
		http.Error(w, "Failed to generate database id", http.StatusInternalServerError)
		return
	}
	secretID, err := h.deps.PlatformDatabase.GenerateResourceID(r.Context())
	if err != nil {
		http.Error(w, "Failed to generate secret id", http.StatusInternalServerError)
		return
	}
	key, err := h.deps.PlatformDatabase.GetActiveEncryptionKey(r.Context(), h.deps.Cfg.AuthConfig.SecretKeyRef)
	if err != nil {
		h.deps.Log.Error("get_active_encryption_key_failed", "error", err)
		http.Error(w, "Failed to resolve encryption key", http.StatusInternalServerError)
		return
	}
	aad, err := service.BuildSecretAAD(projectID, secretID, 1, model.SecretProtectionClassServerManaged)
	if err != nil {
		http.Error(w, "Failed to build secret AAD", http.StatusInternalServerError)
		return
	}
	encryptedSecretValue, err := h.deps.SecretCrypto.Encrypt(r.Context(), []byte(secretValue), aad, key.KeyRef)
	if err != nil {
		h.deps.Log.Error("encrypt_database_password_secret_failed", "project_id", projectID, "secret_id", secretID, "error", err)
		http.Error(w, "Failed to encrypt secret value", http.StatusInternalServerError)
		return
	}
	passwordVerifier, err := service.GeneratePostgresSCRAMSHA256Verifier(secretValue)
	if err != nil {
		h.deps.Log.Error("generate_password_verifier_failed", "error", err)
		http.Error(w, "Failed to generate password verifier", http.StatusInternalServerError)
		return
	}

	dbRow, secretRow, _, err := h.deps.PlatformDatabase.CreateDatabase(r.Context(), db.CreateDatabaseParams{
		ProjectID:             projectID,
		DBID:                  dbID,
		SecretID:              secretID,
		Name:                  name,
		NormalizedName:        normalizedName,
		Description:           description,
		PasswordVerifier:      passwordVerifier,
		ActorSubjectID:        subjectID,
		EncryptionKeyID:       key.ID,
		CryptoProvider:        model.CryptoProviderTinkAEAD,
		CryptoEnvelopeVersion: model.CryptoEnvelopeVersionTinkAEADV1,
		ContentAlgorithm:      key.Algorithm,
		AADContext:            aad,
		EncryptedMessage:      encryptedSecretValue,
	})
	if err != nil {
		if errors.Is(err, db.ErrDatabaseAlreadyExists) {
			http.Error(w, "Database with this name already exists", http.StatusConflict)
			return
		}
		h.deps.Log.Error("create_database_failed", "error", err)
		http.Error(w, "Failed to create database", http.StatusInternalServerError)
		return
	}

	resp := contract.DatabaseWithSecretResponse{
		DBInstance: toDBInstanceResponse(dbRow),
		Secret:     toSecretResponse(secretRow),
	}

	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusCreated)
	_ = json.NewEncoder(w).Encode(resp)
}

// ListDBInstances godoc
// @Summary  Список инстансов БД проекта
// @Tags     dbis
// @Produce  json
// @Param    project_id  path      string                          true  "Public ID проекта (10 строчных hex-символов)" minlength(10) maxlength(10)
// @Success  200         {object}  contract.DBInstanceListResponse
// @Failure  400         {string}  string
// @Failure  403         {string}  string
// @Security BearerAuth
// @Router   /projects/{project_id}/dbis [get]
func (h *Handler) ListDBInstances(w http.ResponseWriter, r *http.Request) {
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
	projectID, ok := h.authorize(w, r, subjectID, authz.ActionDBList, authz.ResourceRef{Type: "project", PublicID: projectPublicID})
	if !ok {
		return
	}

	rows, err := h.deps.PlatformDatabase.ListDatabases(r.Context(), projectID)
	if err != nil {
		h.deps.Log.Error("list_databases_failed", "error", err)
		http.Error(w, "Failed to list databases", http.StatusInternalServerError)
		return
	}

	out := make([]contract.DBInstanceResponse, 0, len(rows))
	for _, r := range rows {
		out = append(out, toDBInstanceResponse(r))
	}

	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusOK)
	_ = json.NewEncoder(w).Encode(contract.DBInstanceListResponse{
		ProjectID:   projectID.String(),
		DBInstances: out,
	})
}

// GetDBInstance godoc
// @Summary  Получить инстанс БД
// @Tags     dbis
// @Produce  json
// @Param    project_id   path      string                      true  "Public ID проекта (10 строчных hex-символов)" minlength(10) maxlength(10)
// @Param    resource_id  path      string                      true  "Public ID ресурса (12 строчных hex-символов)" minlength(12) maxlength(12)
// @Success  200          {object}  contract.DBInstanceResponse
// @Failure  400          {string}  string
// @Failure  403          {string}  string
// @Failure  404          {string}  string
// @Security BearerAuth
// @Router   /projects/{project_id}/resources/{resource_id}/dbi [get]
func (h *Handler) GetDBInstance(w http.ResponseWriter, r *http.Request) {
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
	resourcePublicID, err := parsePathID(r.PathValue("resource_id"), "resource_id")
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	projectID, ok := h.authorize(w, r, subjectID, authz.ActionDBRead, authz.ResourceRef{Type: "project", PublicID: projectPublicID})
	if !ok {
		return
	}

	row, err := h.deps.PlatformDatabase.GetDatabaseByPublicID(r.Context(), subjectID, projectID, resourcePublicID)
	if err != nil {
		if errors.Is(err, db.ErrResourceNotFound) {
			http.Error(w, "Database not found", http.StatusNotFound)
			return
		}
		h.deps.Log.Error("get_database_failed", "error", err)
		http.Error(w, "Failed to get database", http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusOK)
	_ = json.NewEncoder(w).Encode(toDBInstanceResponse(row))
}

// UpdateDBInstance godoc
// @Summary  Обновить метаданные инстанса БД
// @Tags     dbis
// @Accept   json
// @Produce  json
// @Param    project_id   path      string                            true  "Public ID проекта (10 строчных hex-символов)" minlength(10) maxlength(10)
// @Param    resource_id  path      string                            true  "Public ID ресурса (12 строчных hex-символов)" minlength(12) maxlength(12)
// @Param    body         body      contract.UpdateDBInstanceRequest  true  "Обновляемые поля"
// @Success  200          {object}  contract.DBInstanceResponse
// @Failure  400          {string}  string
// @Failure  403          {string}  string
// @Failure  404          {string}  string
// @Security BearerAuth
// @Router   /projects/{project_id}/resources/{resource_id}/dbi [patch]
func (h *Handler) UpdateDBInstance(w http.ResponseWriter, r *http.Request) {
	if true {
		http.Error(w, "not implemented", http.StatusNotImplemented)
		return
	}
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
	resourcePublicID, err := parsePathID(r.PathValue("resource_id"), "resource_id")
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	projectID, ok := h.authorize(w, r, subjectID, authz.ActionDBUpdateMeta, authz.ResourceRef{Type: "project", PublicID: projectPublicID})
	if !ok {
		return
	}

	var req contract.UpdateDBInstanceRequest
	decoder := json.NewDecoder(r.Body)
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(&req); err != nil {
		http.Error(w, "Invalid request body", http.StatusBadRequest)
		return
	}
	if req.Name == nil && req.Description == nil {
		http.Error(w, "at least one of name or description must be provided", http.StatusBadRequest)
		return
	}

	var name, description *string
	if req.Name != nil {
		validatedName, err := service.ValidateCommonName(*req.Name)
		if err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		name = &validatedName
	}
	if req.Description != nil {
		description, err = service.ValidateCommonDescription(req.Description)
		if err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
	}

	row, err := h.deps.PlatformDatabase.UpdateDatabase(r.Context(), projectID, resourcePublicID, name, description)
	if err != nil {
		if errors.Is(err, db.ErrResourceNotFound) {
			http.Error(w, "Database not found", http.StatusNotFound)
			return
		}
		h.deps.Log.Error("update_database_failed", "error", err)
		http.Error(w, "Failed to update database", http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusOK)
	_ = json.NewEncoder(w).Encode(toDBInstanceResponse(row))
}

// StartDBInstance godoc
// @Summary  Запустить инстанс БД
// @Tags     dbis
// @Produce  json
// @Param    project_id   path      string                      true  "Public ID проекта (10 строчных hex-символов)" minlength(10) maxlength(10)
// @Param    resource_id  path      string                      true  "Public ID ресурса (12 строчных hex-символов)" minlength(12) maxlength(12)
// @Success  200          {object}  contract.DBInstanceResponse
// @Failure  400          {string}  string
// @Failure  403          {string}  string
// @Failure  404          {string}  string
// @Security BearerAuth
// @Router   /projects/{project_id}/resources/{resource_id}/dbi/state/start [post]
func (h *Handler) StartDBInstance(w http.ResponseWriter, r *http.Request) {
	if true {
		http.Error(w, "not implemented", http.StatusNotImplemented)
		return
	}
	h.setDBInstanceDesiredRuntimeState(w, r, authz.ActionDBStart, model.DBDesiredRuntimeStateRunning)
}

// StopDBInstance godoc
// @Summary  Остановить инстанс БД
// @Tags     dbis
// @Produce  json
// @Param    project_id   path      string                      true  "Public ID проекта (10 строчных hex-символов)" minlength(10) maxlength(10)
// @Param    resource_id  path      string                      true  "Public ID ресурса (12 строчных hex-символов)" minlength(12) maxlength(12)
// @Success  200          {object}  contract.DBInstanceResponse
// @Failure  400          {string}  string
// @Failure  403          {string}  string
// @Failure  404          {string}  string
// @Security BearerAuth
// @Router   /projects/{project_id}/resources/{resource_id}/dbi/state/stop [post]
func (h *Handler) StopDBInstance(w http.ResponseWriter, r *http.Request) {
	if true {
		http.Error(w, "not implemented", http.StatusNotImplemented)
		return
	}
	h.setDBInstanceDesiredRuntimeState(w, r, authz.ActionDBStop, model.DBDesiredRuntimeStateSuspended)
}

func (h *Handler) setDBInstanceDesiredRuntimeState(w http.ResponseWriter, r *http.Request, action authz.Action, desiredRuntimeState string) {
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
	resourcePublicID, err := parsePathID(r.PathValue("resource_id"), "resource_id")
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	projectID, ok := h.authorize(w, r, subjectID, action, authz.ResourceRef{Type: "project", PublicID: projectPublicID})
	if !ok {
		return
	}

	row, err := h.deps.PlatformDatabase.SetDatabaseDesiredRuntimeState(r.Context(), projectID, resourcePublicID, desiredRuntimeState)
	if err != nil {
		if errors.Is(err, db.ErrResourceNotFound) {
			http.Error(w, "Database not found", http.StatusNotFound)
			return
		}
		h.deps.Log.Error("set_database_desired_runtime_state_failed", "project_id", projectID, "resource_id", resourcePublicID, "desired_runtime_state", desiredRuntimeState, "error", err)
		http.Error(w, "Failed to update database runtime state", http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusOK)
	_ = json.NewEncoder(w).Encode(toDBInstanceResponse(row))
}

// GetDBInstanceConnection godoc
// @Summary  Параметры прямого подключения к инстансу БД
// @Tags     dbis
// @Produce  json
// @Param    project_id   path      string                                true  "Public ID проекта (10 строчных hex-символов)" minlength(10) maxlength(10)
// @Param    resource_id  path      string                                true  "Public ID ресурса (12 строчных hex-символов)" minlength(12) maxlength(12)
// @Success  200          {object}  contract.DBInstanceConnParamsResponse
// @Failure  400          {string}  string
// @Failure  403          {string}  string
// @Failure  404          {string}  string
// @Failure  409          {string}  string
// @Security BearerAuth
// @Router   /projects/{project_id}/resources/{resource_id}/dbi/connection/direct [get]
func (h *Handler) GetDBInstanceConnection(w http.ResponseWriter, r *http.Request) {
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
	resourcePublicID, err := parsePathID(r.PathValue("resource_id"), "resource_id")
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	projectID, ok := h.authorize(w, r, subjectID, authz.ActionDBConnectionInfoRead, authz.ResourceRef{Type: "project", PublicID: projectPublicID})
	if !ok {
		return
	}

	dbRow, secret, err := h.deps.PlatformDatabase.GetDatabaseConnParams(r.Context(), projectID, resourcePublicID)
	if err != nil {
		if errors.Is(err, db.ErrResourceNotFound) {
			http.Error(w, "Database not found", http.StatusNotFound)
			return
		}
		if errors.Is(err, db.ErrMultipleResourceRows) {
			http.Error(w, "Database secret mapping is ambiguous", http.StatusConflict)
			return
		}
		h.deps.Log.Error("get_database_uri_params_failed", "error", err)
		http.Error(w, "Failed to get database URI params", http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusOK)
	_ = json.NewEncoder(w).Encode(contract.DBInstanceConnParamsResponse{
		Host:                   fmt.Sprintf("%s.%s", dbRow.ResourceID, h.deps.Cfg.TenantsDatabasePublicBaseHost),
		Port:                   h.deps.Cfg.TenantsDatabasePublicPort,
		User:                   h.deps.Cfg.TenantsDatabaseUser,
		PasswordSecretID:       secret.ResourceID.String(),
		PasswordSecretPublicID: secret.PublicID,
		DatabaseName:           dbRow.NormalizedName,
	})
}

// RevealDBInstanceURI godoc
// @Summary  Раскрыть строку подключения (URI) инстанса БД
// @Tags     dbis
// @Produce  plain
// @Param    project_id   path      string  true  "Public ID проекта (10 строчных hex-символов)" minlength(10) maxlength(10)
// @Param    resource_id  path      string  true  "Public ID ресурса (12 строчных hex-символов)" minlength(12) maxlength(12)
// @Success  200          {string}  string  "Строка подключения PostgreSQL"
// @Failure  400          {string}  string
// @Failure  403          {string}  string
// @Failure  404          {string}  string
// @Failure  409          {string}  string
// @Security BearerAuth
// @Router   /projects/{project_id}/resources/{resource_id}/dbi/uri/direct/reveal [post]
func (h *Handler) RevealDBInstanceURI(w http.ResponseWriter, r *http.Request) {
	if true {
		http.Error(w, "not implemented", http.StatusNotImplemented)
		return
	}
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
	dbPublicID, err := parsePathID(r.PathValue("resource_id"), "resource_id")
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	projectID, ok := h.authorize(w, r, subjectID, authz.ActionDBConnectionInfoRead, authz.ResourceRef{Type: "project", PublicID: projectPublicID})
	if !ok {
		return
	}

	dbRow, secret, version, material, err := h.deps.PlatformDatabase.GetDatabasePasswordSecretMaterial(r.Context(), projectID, dbPublicID)
	if err != nil {
		if errors.Is(err, db.ErrResourceNotFound) {
			http.Error(w, "Database not found", http.StatusNotFound)
			return
		}
		if errors.Is(err, db.ErrMultipleResourceRows) {
			http.Error(w, "Database secret mapping is ambiguous", http.StatusConflict)
			return
		}
		h.deps.Log.Error("get_database_uri_params_failed", "error", err)
		http.Error(w, "Failed to get database URI params", http.StatusInternalServerError)
		return
	}
	_, ok = h.authorize(w, r, subjectID, authz.ActionSecretReveal, authz.ResourceRef{Type: "project", ID: projectID})
	if !ok {
		return
	}

	if version.State != model.SecretVersionStateActive {
		http.Error(w, "Database password secret version is not active", http.StatusConflict)
		return
	}
	aad, err := service.BuildSecretAAD(projectID, secret.ResourceID, version.VersionNo, secret.ProtectionClass)
	if err != nil {
		http.Error(w, "Failed to build secret AAD", http.StatusInternalServerError)
		return
	}
	decryptedSecretValue, err := h.deps.SecretCrypto.Decrypt(r.Context(), material.EncryptedMessage, aad, material.EncryptionKeyRef)
	if err != nil {
		h.deps.Log.Error("decrypt_database_uri_secret_failed", "project_id", projectID, "db_id", dbRow.ResourceID, "secret_id", secret.ResourceID, "version_no", version.VersionNo, "error", err)
		http.Error(w, "Failed to decrypt secret value", http.StatusInternalServerError)
		return
	}

	databaseHost := fmt.Sprintf("%s.%s", dbRow.ResourceID, h.deps.Cfg.TenantsDatabasePublicBaseHost)
	uri := fmt.Sprintf(
		"postgresql://%s:%s@%s:%d/%s?sslmode=require&sslnegotiation=direct",
		h.deps.Cfg.TenantsDatabaseUser, string(decryptedSecretValue), databaseHost, h.deps.Cfg.TenantsDatabasePublicPort, dbRow.NormalizedName,
	)

	w.Header().Set("Content-Type", "text/plain")
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("Pragma", "no-cache")
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write([]byte(uri))
}

// DeleteDBInstance godoc
// @Summary  Удалить инстанс БД
// @Tags     dbis
// @Param    project_id   path  string  true  "Public ID проекта (10 строчных hex-символов)" minlength(10) maxlength(10)
// @Param    resource_id  path  string  true  "Public ID ресурса (12 строчных hex-символов)" minlength(12) maxlength(12)
// @Success  204
// @Failure  400  {string}  string
// @Failure  403  {string}  string
// @Failure  404  {string}  string
// @Security BearerAuth
// @Router   /projects/{project_id}/resources/{resource_id}/dbi [delete]
func (h *Handler) DeleteDBInstance(w http.ResponseWriter, r *http.Request) {
	if true {
		http.Error(w, "not implemented", http.StatusNotImplemented)
		return
	}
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
	resourcePublicID, err := parsePathID(r.PathValue("resource_id"), "resource_id")
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	projectID, ok := h.authorize(w, r, subjectID, authz.ActionDBDelete, authz.ResourceRef{Type: "project", PublicID: projectPublicID})
	if !ok {
		return
	}

	dbRow, dbVerifier, err := h.deps.PlatformDatabase.ClaimDatabaseTermination(r.Context(), projectID, resourcePublicID)
	if err != nil {
		if errors.Is(err, db.ErrResourceNotFound) {
			http.Error(w, "Database not found", http.StatusNotFound)
			return
		}
		h.deps.Log.Error("claim_database_termination_failed", "error", err)
		http.Error(w, "Failed to delete database", http.StatusInternalServerError)
		return
	}

	h.deps.Log.Info("database_termination_claimed", "project_id", projectID, "db_id", dbRow.ResourceID, "secret_id", dbVerifier.PasswordSecretID)
	w.WriteHeader(http.StatusNoContent)
}

func toDBInstanceResponse(d model.DBInstance) contract.DBInstanceResponse {
	resp := contract.DBInstanceResponse{
		PublicID:            d.PublicID,
		DBInstanceID:        d.ResourceID.String(),
		Name:                d.Name,
		NormalizedName:      d.NormalizedName,
		Description:         d.Description,
		DesiredRuntimeState: d.DesiredRuntimeState,
	}

	if d.ResourceState != nil {
		resp.ResourceState = &contract.ResourceStateResponse{
			RuntimeState: d.ResourceState.RuntimeState,
			CreatedAt:    d.ResourceState.CreatedAt,
			UpdatedAt:    d.ResourceState.UpdatedAt,
		}
	}

	if len(d.Tags) > 0 {
		resp.Tags = make([]contract.TagResponse, 0, len(d.Tags))
		for _, tag := range d.Tags {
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

	return resp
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
