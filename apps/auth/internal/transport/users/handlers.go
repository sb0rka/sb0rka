package users

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/sb0rka/sb0rka/apps/auth/internal/captcha"
	"github.com/sb0rka/sb0rka/apps/auth/internal/domain/model"
	"github.com/sb0rka/sb0rka/apps/auth/internal/service"
	"github.com/sb0rka/sb0rka/apps/auth/internal/store/db"
	"github.com/sb0rka/sb0rka/apps/auth/internal/transport/runtime"
	"github.com/sb0rka/sb0rka/apps/auth/pkg/invite"
	"github.com/sb0rka/sb0rka/packages/contract"
	coretransport "github.com/sb0rka/sb0rka/packages/core/transport"
	"github.com/sb0rka/sb0rka/packages/core/transport/authctx"
)

type Handler struct {
	deps          runtime.Dependencies
	passwordSlots chan struct{}
}

func NewHandler(deps runtime.Dependencies) *Handler {
	return &Handler{deps: deps, passwordSlots: make(chan struct{}, 4)}
}

// RegisterUser handles POST /identity/users — creates a new user-backed subject.
// @Summary Register a user
// @Accept json
// @Produce json,plain
// @Param registration body contract.RegisterUserRequest true "captcha_token is required when DG_CAPTCHA_ENABLED is true"
// @Success 201 {object} contract.UserResponse
// @Failure 400 {string} string "Invalid fields, captcha_required or captcha_invalid"
// @Failure 409 {string} string "User already exists"
// @Failure 413 {string} string "Request body too large"
// @Failure 429 {string} string "Too many attempts"
// @Failure 503 {string} string "Authentication unavailable or captcha_unavailable"
// @Router /identity/users [post]
func (h *Handler) RegisterUser(w http.ResponseWriter, r *http.Request) {
	var req contract.RegisterUserRequest
	if !runtime.DecodeIdentityJSON(w, r, &req) {
		return
	}

	if req.Username == "" || req.Email == "" || req.Password == "" {
		http.Error(w, "Username, email and password are required", http.StatusBadRequest)
		return
	}

	if h.deps.Captcha != nil && strings.TrimSpace(req.CaptchaToken) == "" {
		h.deps.Log.Info("registration_captcha", "outcome", "invalid", "reason", "missing_token", "duration_ms", 0)
		http.Error(w, "captcha_required", http.StatusBadRequest)
		return
	}

	username, err := service.ValidateUsername(req.Username)
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}

	email, err := service.ValidateEmail(req.Email)
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}

	password, err := service.ValidatePassword(req.Password)
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}

	phoneStr := ""
	if req.Phone != nil {
		phoneStr = *req.Phone
	}
	phone, err := service.ValidatePhone(phoneStr, h.deps.Cfg.IsPhoneRequired)
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}

	if !h.allowPasswordAttempt(w, r, "register:"+credentialPeer(r, h.deps.Cfg.TrustedProxies), 30, time.Hour) {
		return
	}
	if h.deps.Captcha != nil && !h.verifyRegistrationCaptcha(w, r, req.CaptchaToken) {
		return
	}
	release := h.passwordSlot(w)
	if release == nil {
		return
	}
	defer release()
	passwordHash, err := service.HashPassword(password, h.deps.Cfg.AuthConfig)
	if err != nil {
		h.deps.Log.Error("register_hash_password_failed", "error", err)
		http.Error(w, "Failed to hash password", http.StatusInternalServerError)
		return
	}

	userID := uuid.New()

	regReq := invite.Request{Username: username, Email: email, Extras: req.Extras}
	if err := h.deps.InviteHook.BeforeCreate(r.Context(), regReq); err != nil {
		coretransport.WriteHookError(w, err, h.deps.Log, "invite_hook_failed")
		return
	}

	postInsert := func(ctx context.Context, tx pgx.Tx) error {
		if h.deps.TrustEmailOnRegister {
			if err := h.deps.Database.StampEmailVerified(ctx, tx, userID); err != nil {
				return err
			}
		}
		return h.deps.InviteHook.Provision(ctx, tx, regReq, userID)
	}
	user, err := h.deps.Database.CreateUser(r.Context(), userID, true, username, email, passwordHash, phone, postInsert)
	if err != nil {
		if errors.Is(err, db.ErrUserAlreadyExists) {
			http.Error(w, "Username, email or phone already exists", http.StatusConflict)
			return
		}
		coretransport.WriteHookError(w, err, h.deps.Log, "invite_hook_failed")
		return
	}
	if h.deps.TrustEmailOnRegister {
		if verified, getErr := h.deps.Database.GetUser(r.Context(), userID.String(), "", ""); getErr == nil {
			user = verified
		}
	}

	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusCreated)
	json.NewEncoder(w).Encode(ToUserResponse(user))
}

func (h *Handler) verifyRegistrationCaptcha(w http.ResponseWriter, r *http.Request, token string) bool {
	start := time.Now()
	result := h.deps.Captcha.Verify(r.Context(), token)
	attrs := []any{"outcome", string(result.Outcome), "reason", result.Reason, "duration_ms", time.Since(start).Milliseconds()}
	if result.ProviderStatus != 0 {
		attrs = append(attrs, "provider_status", result.ProviderStatus)
	}
	if result.Outcome == captcha.AllowedOnError {
		h.deps.Log.Warn("registration_captcha", attrs...)
		return true
	}
	h.deps.Log.Info("registration_captcha", attrs...)
	switch result.Outcome {
	case captcha.Verified:
		return true
	case captcha.Canceled:
		return false
	case captcha.Invalid:
		http.Error(w, "captcha_invalid", http.StatusBadRequest)
	default:
		http.Error(w, "captcha_unavailable", http.StatusServiceUnavailable)
	}
	return false
}

// SearchUser godoc
// @Summary Find a user by id
// @Tags identity
// @Produce json
// @Param user_id query string true "User UUID"
// @Success 200 {object} contract.UserSearchResponse
// @Failure 400 {string} string
// @Failure 401 {string} string
// @Failure 404 {string} string
// @Security BearerAuth
// @Router /identity/users/search [get]
func (h *Handler) SearchUser(w http.ResponseWriter, r *http.Request) {
	if _, ok := authctx.RequireUserSubject(r.Context()); !ok {
		http.Error(w, "Unauthorized", http.StatusUnauthorized)
		return
	}

	raw := strings.TrimSpace(r.URL.Query().Get("user_id"))
	if raw == "" {
		http.Error(w, "user_id is required", http.StatusBadRequest)
		return
	}
	userID, err := uuid.Parse(raw)
	if err != nil {
		http.Error(w, "Invalid user_id", http.StatusBadRequest)
		return
	}

	user, err := h.deps.Database.SearchUserByID(r.Context(), userID)
	if err != nil {
		if errors.Is(err, db.ErrUserNotFound) {
			http.Error(w, "User not found", http.StatusNotFound)
			return
		}
		h.deps.Log.Error("search_user_failed", "user_id", userID.String(), "error", err)
		http.Error(w, "Failed to search user", http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(contract.UserSearchResponse{
		ID:       user.ID.String(),
		Username: user.Username,
	})
}

func (h *Handler) GetUser(w http.ResponseWriter, r *http.Request) {
	subjectID, ok := authctx.RequireUserSubject(r.Context())
	if !ok {
		http.Error(w, "Unauthorized", http.StatusUnauthorized)
		return
	}

	user, err := h.deps.Database.GetUser(r.Context(), subjectID, "", "")
	if err != nil {
		if errors.Is(err, db.ErrUserNotFound) || errors.Is(err, db.ErrTokenExpired) {
			http.Error(w, "Unauthorized", http.StatusUnauthorized)
			return
		}
		h.deps.Log.Error("get_user_failed", "subject_id", subjectID, "error", err)
		http.Error(w, "Failed to get user", http.StatusInternalServerError)
		return
	}

	if !user.IsActive {
		http.Error(w, "Unauthorized", http.StatusUnauthorized)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(ToUserResponse(user))
}

func (h *Handler) UserPatch(w http.ResponseWriter, r *http.Request) {
	subjectIDRaw, ok := authctx.RequireUserSubject(r.Context())
	if !ok {
		http.Error(w, "Unauthorized", http.StatusUnauthorized)
		return
	}

	var req contract.UserUpdateRequest
	if !runtime.DecodeIdentityJSON(w, r, &req) {
		return
	}
	if req.Username == nil && req.Email == nil && req.Phone == nil {
		http.Error(w, "At least one field must be provided", http.StatusBadRequest)
		return
	}

	currentUser, err := h.deps.Database.GetUser(r.Context(), subjectIDRaw, "", "")
	if err != nil {
		if errors.Is(err, db.ErrUserNotFound) {
			http.Error(w, "Unauthorized", http.StatusUnauthorized)
			return
		}
		h.deps.Log.Error("user_patch_get_user_failed", "subject_id", subjectIDRaw, "error", err)
		http.Error(w, "Failed to get user", http.StatusInternalServerError)
		return
	}
	if !currentUser.IsActive {
		http.Error(w, "Unauthorized", http.StatusUnauthorized)
		return
	}

	username := currentUser.Username
	email := currentUser.Email
	phone := 0
	if currentUser.Phone != nil {
		phone = int(*currentUser.Phone)
	}

	if req.Username != nil {
		username, err = service.ValidateUsername(*req.Username)
		if err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
	}
	if req.Email != nil {
		email, err = service.ValidateEmail(*req.Email)
		if err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
	}
	if req.Phone != nil {
		phone, err = service.ValidatePhone(*req.Phone, h.deps.Cfg.IsPhoneRequired)
		if err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
	}

	phoneValue := ""
	if phone != 0 {
		phoneValue = strconv.Itoa(phone)
	}

	updatedUser, err := h.deps.Database.UpdateUser(r.Context(), currentUser.ID, username, email, phoneValue)
	if err != nil {
		if errors.Is(err, db.ErrUserAlreadyExists) {
			http.Error(w, "Username, email or phone already exists", http.StatusConflict)
			return
		}
		if errors.Is(err, db.ErrUserNotFound) {
			http.Error(w, "Unauthorized", http.StatusUnauthorized)
			return
		}
		h.deps.Log.Error("user_patch_update_failed", "user_id", currentUser.ID.String(), "subject_id", subjectIDRaw, "error", err)
		http.Error(w, "Failed to update user", http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(ToUserResponse(updatedUser))
}

func (h *Handler) UserPasswordUpdate(w http.ResponseWriter, r *http.Request) {
	subjectIDRaw, ok := authctx.RequireUserSubject(r.Context())
	if !ok {
		http.Error(w, "Unauthorized", http.StatusUnauthorized)
		return
	}

	var req contract.UserPasswordUpdateRequest
	if !runtime.DecodeIdentityJSON(w, r, &req) {
		return
	}
	if req.CurrentPassword == "" || req.NewPassword == "" {
		http.Error(w, "Current password and new password are required", http.StatusBadRequest)
		return
	}

	currentPassword, err := service.ValidatePassword(req.CurrentPassword)
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	newPassword, err := service.ValidatePassword(req.NewPassword)
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	release := h.passwordWork(w, r, "password-proof:"+subjectIDRaw, 10, 15*time.Minute)
	if release == nil {
		return
	}
	defer release()

	user, err := h.deps.Database.GetUser(r.Context(), subjectIDRaw, "", "")
	if err != nil {
		if errors.Is(err, db.ErrUserNotFound) || errors.Is(err, db.ErrTokenExpired) {
			http.Error(w, "Unauthorized", http.StatusUnauthorized)
			return
		}
		h.deps.Log.Error("user_password_get_user_failed", "subject_id", subjectIDRaw, "error", err)
		http.Error(w, "Failed to get user", http.StatusInternalServerError)
		return
	}
	if !user.IsActive {
		http.Error(w, "Unauthorized", http.StatusUnauthorized)
		return
	}

	ok, err = service.VerifyPassword(currentPassword, user.PasswordHash, h.deps.Cfg.AuthConfig)
	if err != nil {
		h.deps.Log.Error("user_password_verify_failed", "user_id", user.ID.String(), "subject_id", subjectIDRaw, "error", err)
		http.Error(w, "Failed to verify current password", http.StatusInternalServerError)
		return
	}
	if !ok {
		http.Error(w, "Current password is incorrect", http.StatusBadRequest)
		return
	}

	passwordHash, err := service.HashPassword(newPassword, h.deps.Cfg.AuthConfig)
	if err != nil {
		h.deps.Log.Error("user_password_hash_failed", "user_id", user.ID.String(), "subject_id", subjectIDRaw, "error", err)
		http.Error(w, "Failed to hash new password", http.StatusInternalServerError)
		return
	}

	sessionRaw, _ := authctx.SessionIDFromContext(r.Context())
	sessionID, sessionErr := uuid.Parse(sessionRaw)
	if sessionErr != nil {
		http.Error(w, "Unauthorized", http.StatusUnauthorized)
		return
	}
	userID := user.ID
	if userID == uuid.Nil {
		h.deps.Log.Error("user_password_empty_user_id", "subject_id", subjectIDRaw)
		http.Error(w, "Invalid user id", http.StatusInternalServerError)
		return
	}

	if err := h.deps.Database.UpdateUserPassword(r.Context(), userID, sessionID, user.PasswordHash, passwordHash); err != nil {
		if errors.Is(err, db.ErrUserNotFound) || errors.Is(err, db.ErrTokenExpired) {
			http.Error(w, "Unauthorized", http.StatusUnauthorized)
			return
		}
		h.deps.Log.Error("user_password_update_failed", "user_id", userID.String(), "subject_id", subjectIDRaw, "error", err)
		http.Error(w, "Failed to update password", http.StatusInternalServerError)
		return
	}

	w.Header().Set("Cache-Control", "no-store")
	http.SetCookie(w, &http.Cookie{Name: h.deps.Cfg.AuthConfig.RefreshTokenCookieName, Value: "", Path: h.deps.Cfg.AuthConfig.RefreshTokenCookiePath, Domain: h.deps.Cfg.AuthConfig.RefreshTokenCookieDomain, MaxAge: -1, Expires: time.Unix(1, 0), HttpOnly: h.deps.Cfg.AuthConfig.RefreshTokenCookieHttpOnly, Secure: h.deps.Cfg.AuthConfig.RefreshTokenCookieSecure, SameSite: h.deps.Cfg.AuthConfig.RefreshTokenCookieSameSite})
	w.WriteHeader(http.StatusNoContent)
}

// UserDelete handles DELETE /identity/users/current — marks the user as inactive.
func (h *Handler) UserDelete(w http.ResponseWriter, r *http.Request) {
	subjectIDRaw, ok := authctx.RequireUserSubject(r.Context())
	if !ok {
		http.Error(w, "Unauthorized", http.StatusUnauthorized)
		return
	}

	userID, err := uuid.Parse(subjectIDRaw)
	if err != nil {
		h.deps.Log.Error("user_delete_invalid_id", "subject_id", subjectIDRaw, "error", err)
		http.Error(w, "Internal server error", http.StatusInternalServerError)
		return
	}

	if err := h.deps.Database.DeactivateUser(r.Context(), userID); err != nil {
		if errors.Is(err, db.ErrUserNotFound) {
			http.Error(w, "Unauthorized", http.StatusUnauthorized)
			return
		}
		h.deps.Log.Error("user_delete_failed", "user_id", userID.String(), "error", err)
		http.Error(w, "Failed to deactivate user", http.StatusInternalServerError)
		return
	}

	w.WriteHeader(http.StatusNoContent)
}

func ToUserResponse(u model.User) contract.UserResponse {
	user := contract.UserResponse{
		ID:              u.ID.String(),
		Username:        u.Username,
		Email:           u.Email,
		EmailVerifiedAt: u.EmailVerifiedAt,
		PhoneVerifiedAt: u.PhoneVerifiedAt,
		CreatedAt:       u.CreatedAt,
		UpdatedAt:       u.UpdatedAt,
	}
	if u.Phone != nil {
		p := strconv.Itoa(int(*u.Phone))
		user.Phone = &p
	}
	return user
}
