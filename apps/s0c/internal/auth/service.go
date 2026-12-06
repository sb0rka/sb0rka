package auth

import (
	"context"
	"crypto/rand"
	"errors"
	"fmt"
	"net/http"
	"time"

	"github.com/sb0rka/sb0rka/apps/s0c/internal/client"
)

const (
	accessTokenSkew = 30 * time.Second
	// refreshReplayWindow matches the server-side response_expires_at window
	// (apps/auth/internal/store/db/auth.go): a retry with the same operation key
	// replays the sealed result of the first rotation until it closes.
	refreshReplayWindow = 5 * time.Minute
	refreshReplayMargin = 15 * time.Second
)

var ErrAuthRequired = errors.New("auth_required - run: s0c login")

func (s Store) Token(ctx context.Context, c *client.Client, rejected Access) (Access, error) {
	unlock, err := s.Lock(ctx)
	if err != nil {
		return Access{}, err
	}
	defer unlock()
	return s.TokenLocked(ctx, c, rejected)
}

func (s Store) TokenLocked(ctx context.Context, c *client.Client, rejected Access) (Access, error) {
	if err := ctx.Err(); err != nil {
		return Access{}, err
	}
	state, err := s.load()
	if err != nil {
		return Access{}, err
	}
	if rejected.S0CLoginID != "" && rejected.S0CLoginID != state.S0CLoginID {
		return Access{}, errors.New("session changed during request")
	}
	now := time.Now()
	if state.Operation == "" && state.accessTokenUsable(now, rejected.Value) {
		return Access{Value: state.AccessToken, S0CLoginID: state.S0CLoginID}, nil
	}
	if state.Operation == "" {
		state.Operation = rand.Text()
		state.Started = now.Unix()
		if err = s.Save(state); err != nil {
			return Access{}, err
		}
	} else if age := now.Sub(time.Unix(state.Started, 0)); age < 0 || age >= refreshReplayWindow-refreshReplayMargin {
		return Access{}, ErrAuthRequired
	}
	access, refresh, exp, err := c.RefreshSession(ctx, state.RefreshToken, state.Operation)
	if err != nil {
		var httpErr *client.HTTPError
		if errors.As(err, &httpErr) && httpErr.StatusCode == http.StatusUnauthorized {
			return Access{}, errors.Join(ErrAuthRequired, err)
		}
		return Access{}, fmt.Errorf("refresh session: %w", err)
	}
	if access == "" || refresh == "" || exp == nil {
		return Access{}, errors.New("incomplete refresh response")
	}
	if err := s.Save(AuthState{S0CLoginID: state.S0CLoginID, RefreshToken: refresh, AccessToken: access, AccessTokenExpiresAt: exp}); err != nil {
		return Access{}, err
	}
	return Access{Value: access, S0CLoginID: state.S0CLoginID}, nil
}

func (s AuthState) accessTokenUsable(now time.Time, rejected string) bool {
	if s.AccessToken == "" || s.AccessToken == rejected || s.AccessTokenExpiresAt == nil {
		return false
	}
	return now.Add(accessTokenSkew).Before(*s.AccessTokenExpiresAt)
}
