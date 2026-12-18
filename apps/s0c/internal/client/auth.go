package client

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"net/http"
	"net/mail"
	"strings"
	"time"

	"github.com/sb0rka/sb0rka/packages/contract"
)

const (
	RouteAuthLogin          = "/auth/login"
	RouteAuthLogout         = "/auth/logout"
	RouteAuthSessionRefresh = "/auth/refresh"
)

func (c *Client) Login(ctx context.Context, usernameOrEmail string, password string) (string, string, *time.Time, error) {
	usernameOrEmail = strings.TrimSpace(usernameOrEmail)
	if usernameOrEmail == "" {
		return "", "", nil, fmt.Errorf("username or email is required")
	}
	if password == "" {
		return "", "", nil, fmt.Errorf("password is required")
	}

	reqBody := contract.AuthLoginRequest{Password: password}
	if looksLikeEmail(usernameOrEmail) {
		reqBody.Email = &usernameOrEmail
	} else {
		reqBody.Username = &usernameOrEmail
	}
	raw, err := json.Marshal(reqBody)
	if err != nil {
		return "", "", nil, err
	}

	respBody, httpResp, err := c.doRequest(
		ctx,
		http.MethodPost,
		RouteAuthLogin,
		bytes.NewReader(raw),
		requestOptions{
			accept:      "application/json",
			contentType: "application/json",
		},
	)
	if err != nil {
		return "", "", nil, err
	}

	return c.decodeSession(respBody, httpResp)
}

func (c *Client) Logout(ctx context.Context, bearer string) error {
	_, resp, err := c.doRequest(ctx, http.MethodPost, RouteAuthLogout, nil, requestOptions{
		accept: "*/*",
		bearer: bearer,
	})
	if err != nil {
		return err
	}
	if resp.StatusCode != http.StatusNoContent {
		return fmt.Errorf("unexpected logout response: HTTP %d (expected 204)", resp.StatusCode)
	}
	return nil
}

func (c *Client) RefreshSession(ctx context.Context, refreshToken, operation string) (string, string, *time.Time, error) {
	respBody, httpResp, err := c.doRequest(ctx, http.MethodPost, RouteAuthSessionRefresh, bytes.NewBufferString("{}"), requestOptions{
		accept:      "application/json",
		contentType: "application/json",
		operation:   operation,
		cookies: []*http.Cookie{
			{
				Name:  c.refreshTokenCookieName,
				Value: refreshToken,
				Path:  "/",
			},
		},
	})
	if err != nil {
		return "", "", nil, err
	}

	return c.decodeSession(respBody, httpResp)
}

// Native login and refresh both return the access token in JSON and the
// refresh token in Set-Cookie. Never include these responses in errors.
func (c *Client) decodeSession(body []byte, resp *http.Response) (string, string, *time.Time, error) {
	var session contract.AuthLoginResponse
	if err := json.Unmarshal(body, &session); err != nil {
		return "", "", nil, fmt.Errorf("invalid session response")
	}
	access := strings.TrimSpace(session.AccessToken)
	if access == "" {
		return "", "", nil, fmt.Errorf("session response missing access token")
	}
	refresh := readRefreshTokenFromCookies(resp, c.refreshTokenCookieName)
	if refresh == "" {
		return "", "", nil, fmt.Errorf("session response missing refresh cookie")
	}
	expiresAt, err := parseJWTAccessExp(access)
	if err != nil {
		return "", "", nil, fmt.Errorf("session response contains an invalid expiry")
	}
	return access, refresh, expiresAt, nil
}

func readRefreshTokenFromCookies(httpResp *http.Response, cookieName string) string {
	for _, cookie := range httpResp.Cookies() {
		if cookie.Name == cookieName && cookie.Value != "" {
			return cookie.Value
		}
	}
	return ""
}

func parseJWTAccessExp(accessToken string) (*time.Time, error) {
	parts := strings.Split(accessToken, ".")
	if len(parts) != 3 {
		return nil, fmt.Errorf("invalid access JWT")
	}

	payload, err := base64.RawURLEncoding.DecodeString(parts[1])
	if err != nil {
		return nil, fmt.Errorf("decode jwt payload: %w", err)
	}

	var claims struct {
		Exp int64 `json:"exp"`
	}
	if err := json.Unmarshal(payload, &claims); err != nil {
		return nil, fmt.Errorf("decode jwt claims: %w", err)
	}
	if claims.Exp <= 0 {
		return nil, fmt.Errorf("access JWT missing valid exp claim")
	}

	t := time.Unix(claims.Exp, 0).UTC()
	return &t, nil
}

func looksLikeEmail(v string) bool {
	_, err := mail.ParseAddress(v)
	return err == nil
}
