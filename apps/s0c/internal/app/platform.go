package app

import (
	"context"
	"errors"
	"fmt"
	"net/http"

	"github.com/sb0rka/sb0rka/apps/s0c/internal/auth"
	"github.com/sb0rka/sb0rka/apps/s0c/internal/client"
	"github.com/sb0rka/sb0rka/packages/contract"
)

type HTTPError = client.HTTPError

var ErrNoCredentials = auth.ErrNoCredentials

type PlatformService struct {
	getenv    func(string) string
	version   string
	newClient func(baseURL string, userAgent string, opts ...client.ClientOption) *client.Client
}

func NewPlatformService(version string) *PlatformService {
	return &PlatformService{
		getenv:    nil,
		version:   version,
		newClient: client.NewClient,
	}
}

func (s *PlatformService) GetProject(ctx context.Context, projectID string) (contract.ProjectResponse, error) {
	return runAuthorized(s, ctx, func(ctx context.Context, c *client.Client, bearer string) (contract.ProjectResponse, error) {
		var payload contract.ProjectResponse
		err := c.DoJSON(ctx, http.MethodGet, Path(RouteProject, PathArgs{ID: projectID}), bearer, nil, &payload)
		if err != nil {
			return contract.ProjectResponse{}, fmt.Errorf("get project: %w", err)
		}
		return payload, nil
	})
}

func (s *PlatformService) GetDatabase(ctx context.Context, projectID string, databaseID string) (contract.DBInstanceResponse, error) {
	return runAuthorized(s, ctx, func(ctx context.Context, c *client.Client, bearer string) (contract.DBInstanceResponse, error) {
		var payload contract.DBInstanceResponse
		err := c.DoJSON(ctx, http.MethodGet, Path(RouteDatabaseGet, PathArgs{Project: projectID, ID: databaseID}), bearer, nil, &payload)
		if err != nil {
			return contract.DBInstanceResponse{}, fmt.Errorf("get database: %w", err)
		}
		return payload, nil
	})
}

func (s *PlatformService) GetDatabaseURI(ctx context.Context, projectID string, databaseID string) (string, error) {
	return runAuthorized(s, ctx, func(ctx context.Context, c *client.Client, bearer string) (string, error) {
		uri, err := c.DoText(ctx, http.MethodPost, Path(RouteDatabaseURI, PathArgs{Project: projectID, ID: databaseID}), bearer)
		if err != nil {
			return "", fmt.Errorf("get database URI: %w", err)
		}
		return uri, nil
	})
}

func runAuthorized[T any](
	s *PlatformService,
	ctx context.Context,
	do func(ctx context.Context, c *client.Client, bearer string) (T, error),
) (T, error) {
	var result T
	err := s.withClient(ctx, Platform, func(ctx context.Context, c *client.Client, bearer string) error {
		var err error
		result, err = do(ctx, c, bearer)
		return err
	})
	return result, err
}

type Endpoint int

const (
	Platform Endpoint = iota
	Identity
	Public
)

func (s *PlatformService) Request(ctx context.Context, endpoint Endpoint, method, path string, body, out any) error {
	return s.withClient(ctx, endpoint, func(ctx context.Context, c *client.Client, bearer string) error {
		return c.DoJSON(ctx, method, path, bearer, body, out)
	})
}

func (s *PlatformService) withClient(ctx context.Context, endpoint Endpoint, do func(context.Context, *client.Client, string) error) error {
	apiURL, authURL := ResolveBaseURLs(s.getenv)
	userAgent := "s0c/" + s.version
	if endpoint == Public {
		return do(ctx, s.newClient(apiURL, userAgent), "")
	}
	authClient := s.newClient(authURL, userAgent, client.WithRefreshTokenCookieName(ResolveRefreshTokenCookieName(s.getenv)))
	var target *client.Client
	switch endpoint {
	case Platform:
		target = s.newClient(apiURL, userAgent)
	case Identity:
		target = authClient
	default:
		return fmt.Errorf("unknown API endpoint %d", endpoint)
	}

	store, err := auth.NewStore(auth.Origins{Auth: authURL, API: apiURL})
	if err != nil {
		return err
	}
	access, err := store.Token(ctx, authClient, auth.Access{})
	if err != nil {
		return err
	}
	err = do(ctx, target, access.Value)
	var httpErr *client.HTTPError
	if !errors.As(err, &httpErr) || httpErr.StatusCode != http.StatusUnauthorized {
		return err
	}
	access, err = store.Token(ctx, authClient, access)
	if err != nil {
		return err
	}
	return do(ctx, target, access.Value)
}
