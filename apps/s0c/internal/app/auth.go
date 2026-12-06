package app

import (
	"context"
	"crypto/rand"
	"errors"
	"fmt"
	"net/http"
	"strings"

	"github.com/sb0rka/sb0rka/apps/s0c/internal/auth"
	"github.com/sb0rka/sb0rka/apps/s0c/internal/client"
	"github.com/sb0rka/sb0rka/apps/s0c/internal/config"
)

type AuthService struct {
	getenv    func(string) string
	version   string
	newClient func(baseURL string, userAgent string, opts ...client.ClientOption) *client.Client
}

func NewAuthService(version string) *AuthService {
	return &AuthService{
		getenv:    nil,
		version:   version,
		newClient: client.NewClient,
	}
}

func (s *AuthService) Login(ctx context.Context, usernameOrEmail string, password string) error {
	usernameOrEmail = strings.TrimSpace(usernameOrEmail)
	if usernameOrEmail == "" {
		return fmt.Errorf("username or email cannot be empty")
	}

	if password == "" {
		return fmt.Errorf("password cannot be empty")
	}

	apiBaseURL, authBaseURL := ResolveBaseURLs(s.getenv)
	store, err := auth.NewStore(auth.Origins{Auth: authBaseURL, API: apiBaseURL})
	if err != nil {
		return err
	}
	unlock, err := store.Lock(ctx)
	if err != nil {
		return err
	}
	defer unlock()
	refreshCookieName := ResolveRefreshTokenCookieName(s.getenv)
	authClient := s.newClient(
		authBaseURL,
		fmt.Sprintf("s0c/%s", s.version),
		client.WithRefreshTokenCookieName(refreshCookieName),
	)

	accessToken, refreshToken, expiresAt, err := authClient.Login(ctx, usernameOrEmail, password)
	if err != nil {
		return fmt.Errorf("login failed: %w", err)
	}

	state := auth.AuthState{
		S0CLoginID:   rand.Text(),
		RefreshToken: refreshToken,
		AccessToken:  accessToken,
	}
	state.AccessTokenExpiresAt = expiresAt

	if err := store.Save(state); err != nil {
		return fmt.Errorf("save auth state: %w", err)
	}

	return nil
}

func (s *AuthService) Logout(ctx context.Context) error {
	store, err := auth.NewStore(auth.Origins{})
	if err != nil {
		return err
	}
	unlock, err := store.Lock(ctx)
	if err != nil {
		return err
	}
	defer unlock()
	state, err := store.Read()
	if err != nil {
		return err
	}
	// Revoke at the Auth URL recorded at login, even if the environment changed.
	store.Origins = state.Origins
	refreshCookieName := ResolveRefreshTokenCookieName(s.getenv)
	authClient := s.newClient(
		store.Auth,
		fmt.Sprintf("s0c/%s", s.version),
		client.WithRefreshTokenCookieName(refreshCookieName),
	)

	if err := revokeSession(ctx, store, state, authClient); err != nil {
		return fmt.Errorf("session revocation unconfirmed, credentials retained: %w", err)
	}
	if err := store.Clear(); err != nil {
		return fmt.Errorf("server session revoked, clear local credentials: %w", err)
	}
	if err := config.Unset(); err != nil {
		return fmt.Errorf("server session revoked, clear config defaults: %w", err)
	}
	return nil
}

func revokeSession(ctx context.Context, store auth.Store, state auth.AuthState, c *client.Client) error {
	if state.AccessToken != "" {
		err := c.Logout(ctx, state.AccessToken)
		var httpErr *client.HTTPError
		if !errors.As(err, &httpErr) || httpErr.StatusCode != http.StatusUnauthorized {
			return err
		}
	}
	if state.RefreshToken == "" {
		return errors.New("no refresh token available for this session")
	}
	bearer, err := store.TokenLocked(ctx, c, auth.Access{Value: state.AccessToken, S0CLoginID: state.S0CLoginID})
	if err != nil {
		return err
	}
	return c.Logout(ctx, bearer.Value)
}
