package cli

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"strings"

	"github.com/sb0rka/sb0rka/apps/s0c/internal/app"
	"github.com/spf13/cobra"
)

func NewCmdLLM() *cobra.Command {
	svc := app.NewPlatformService(S0CVersion)
	llm := resourceGroup("llm", "LLM catalog and project keys", false)
	keys := commandGroup("keys", "Manage project LLM keys")
	keys.PersistentFlags().StringP("project-id", "p", "", "Project public ID (defaults to configured project)")
	models := commandGroup("models", "Manage models available to a key")
	var ids string
	set := llmKeyCommand("set", "Replace allowed model UUIDs", func(ctx context.Context, projectID, secretID string) (json.RawMessage, error) {
		models, err := selectedModels(ids)
		if err != nil {
			return nil, err
		}
		return svc.SetLLMKeyModels(ctx, projectID, secretID, models)
	})
	set.Flags().StringVarP(&ids, "model-ids", "m", "", "Comma-separated list of allowed model UUIDs")
	_ = set.MarkFlagRequired("model-ids")
	models.AddCommand(set, resourceCommand("list", "List bound models", app.Platform, http.MethodGet, app.RouteSecretModels, idResource, nil))
	rotate := llmKeyCommand("rotate", "Generate a new key version and disable the previous version", svc.RotateLLMKey)
	keys.AddCommand(newCmdSecretCreate(true), rotate, models)
	gateway := commandGroup("gateway", "LLM gateway address")
	gateway.AddCommand(
		resourceCommand("get", "Get the gateway base URL", app.Public, http.MethodGet, app.RouteLLMGateway, idNone, nil),
		newCmdGatewayPing(svc),
	)
	catalog := commandGroup("models", "Public LLM models")
	catalog.AddCommand(resourceCommand("list", "List public models and pricing", app.Public, http.MethodGet, app.RouteLLMModels, idNone, nil))
	llm.AddCommand(keys, catalog, gateway)
	return llm
}

func newCmdGatewayPing(svc *app.PlatformService) *cobra.Command {
	return &cobra.Command{
		Use:   "ping",
		Short: "Ping the LLM gateway",
		Args:  cobra.NoArgs,
		RunE: func(cmd *cobra.Command, _ []string) error {
			body, err := svc.PingLLMGateway(cmd.Context())
			if err != nil {
				return err
			}
			_, err = fmt.Fprintln(cmd.OutOrStdout(), body)
			return err
		},
	}
}

func selectedModels(value string) ([]string, error) {
	if strings.TrimSpace(value) == "" {
		return nil, fmt.Errorf("--model-ids is required")
	}
	ids := strings.Split(value, ",")
	result := make([]string, 0, len(ids))
	seen := make(map[string]bool, len(ids))
	for _, id := range ids {
		id = strings.TrimSpace(id)
		if !validUUID(id) {
			return nil, fmt.Errorf("each entry in --model-ids must be a UUID")
		}
		id = strings.ToLower(id)
		if !seen[id] {
			result = append(result, id)
			seen[id] = true
		}
	}
	return result, nil
}

func llmKeyCommand(use, short string, mutate func(context.Context, string, string) (json.RawMessage, error)) *cobra.Command {
	cmd := &cobra.Command{
		Use:   use,
		Short: short,
		Args:  cobra.NoArgs,
		RunE: func(cmd *cobra.Command, _ []string) error {
			id, err := readIDFlag(cmd, idResource)
			if err != nil {
				return err
			}
			projectID, err := resourceProjectID(cmd)
			if err != nil {
				return err
			}
			result, err := mutate(cmd.Context(), projectID, id)
			if err != nil {
				return err
			}
			return printJSON(cmd, result)
		},
	}
	cmd.Flags().StringP("id", "i", "", idResource.usage())
	_ = cmd.MarkFlagRequired("id")
	return cmd
}
