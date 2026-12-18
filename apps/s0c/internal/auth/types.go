package auth

import "time"

type Origins struct {
	Auth string `json:"auth_url"`
	API  string `json:"api_url"`
}

type Access struct {
	Value      string
	S0CLoginID string
}

type AuthState struct {
	S0CLoginID string `json:"s0c_login_id"`
	Origins
	RefreshToken         string     `json:"refresh_token"`
	AccessToken          string     `json:"access_token"`
	AccessTokenExpiresAt *time.Time `json:"access_token_expires_at"`
	Operation            string     `json:"refresh_operation,omitempty"`
	Started              int64      `json:"refresh_started,omitempty"`
}
