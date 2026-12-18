package app

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/url"
	"strings"

	"github.com/sb0rka/sb0rka/apps/s0c/internal/client"
	"github.com/sb0rka/sb0rka/packages/contract"
)

func (s *PlatformService) RotateLLMKey(ctx context.Context, projectID, secretID string) (json.RawMessage, error) {
	return changeLLMKey(ctx, s, projectID, secretID, http.MethodPost, "/versions", contract.CreateSecretVersionRequest{})
}

func (s *PlatformService) SetLLMKeyModels(ctx context.Context, projectID, secretID string, ids []string) (json.RawMessage, error) {
	return changeLLMKey(ctx, s, projectID, secretID, http.MethodPatch, "/models", contract.UpdateSecretModelsRequest{Models: ids})
}

func (s *PlatformService) PingLLMGateway(ctx context.Context) (string, error) {
	var payload struct {
		BaseURL string `json:"base_url"`
	}
	if err := s.Request(ctx, Public, http.MethodGet, RouteLLMGateway, nil, &payload); err != nil {
		return "", err
	}
	origin, err := gatewayOrigin(payload.BaseURL)
	if err != nil {
		return "", err
	}
	body, err := s.newClient(origin, "s0c/"+s.version).DoText(ctx, http.MethodGet, "/ping", "")
	if err != nil {
		return "", fmt.Errorf("ping gateway: %w", err)
	}
	return body, nil
}

// The catalog returns an OpenAI-compatible base URL ending in /v1. Ping is served at the gateway root.
func gatewayOrigin(base string) (string, error) {
	u, err := url.Parse(strings.TrimSpace(base))
	if err != nil || u.Hostname() == "" || (u.Scheme != "http" && u.Scheme != "https") || u.User != nil {
		return "", fmt.Errorf("invalid gateway URL")
	}
	path := strings.TrimRight(u.Path, "/")
	if strings.HasSuffix(strings.ToLower(path), "/v1") {
		path = strings.TrimRight(path[:len(path)-len("/v1")], "/")
	}
	u.Path = path
	u.RawQuery = ""
	u.Fragment = ""
	return strings.TrimRight(u.String(), "/"), nil
}

func changeLLMKey(ctx context.Context, s *PlatformService, projectID, secretID, method, suffix string, body any) (json.RawMessage, error) {
	path := Path(RouteSecretItem, PathArgs{Project: projectID, ID: secretID})
	return runAuthorized(s, ctx, func(ctx context.Context, c *client.Client, bearer string) (json.RawMessage, error) {
		var result json.RawMessage
		var meta contract.SecretResponse
		if err := c.DoJSON(ctx, http.MethodGet, path, bearer, nil, &meta); err != nil {
			return result, err
		}
		if meta.PublicID != secretID {
			return result, errors.New("unexpected secret in LLM key metadata")
		}
		// The API also accepts these operations for ordinary secrets. An empty
		// version request would replace a text secret's current value.
		for _, version := range meta.Versions {
			if version.Digest != nil {
				err := c.DoJSON(ctx, method, path+suffix, bearer, body, &result)
				return result, err
			}
		}
		return result, errors.New("resource has no LLM key version")
	})
}
