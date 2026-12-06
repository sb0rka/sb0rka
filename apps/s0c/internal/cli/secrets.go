package cli

import (
	"fmt"
	"io"
	"net/http"
	"os"
	"unicode/utf8"

	"github.com/sb0rka/sb0rka/apps/s0c/internal/app"
	"github.com/sb0rka/sb0rka/packages/contract"
	"github.com/spf13/cobra"
	"golang.org/x/term"
)

func readSecretValue(reader io.Reader) (string, error) {
	if f, ok := reader.(*os.File); ok && term.IsTerminal(int(f.Fd())) {
		return "", fmt.Errorf("secret input requires non-interactive stdin")
	}
	const limit = 512 << 10
	data, err := io.ReadAll(io.LimitReader(reader, limit+1))
	if err != nil {
		return "", err
	}
	if len(data) > limit || !utf8.Valid(data) {
		return "", fmt.Errorf("secret input must be valid UTF-8 and at most 512 KiB")
	}
	return string(data), nil
}

func newCmdSecretCreate(llm bool) *cobra.Command {
	var name, kind, description string
	cmd := resourceCommand("create", "Create a project secret", app.Platform, http.MethodPost, app.RouteSecret, idNone, func(cmd *cobra.Command) (any, error) {
		req := contract.CreateSecretRequest{Name: name, PayloadKind: kind}
		if cmd.Flags().Changed("description") {
			req.Description = &description
		}
		if llm {
			req.Purpose = "llm_key"
			req.PayloadKind = "text"
			return req, nil
		}
		value, err := readSecretValue(cmd.InOrStdin())
		req.SecretValue = value
		return req, err
	})
	cmd.Flags().StringVarP(&name, "name", "n", "", "Secret name")
	_ = cmd.MarkFlagRequired("name")
	cmd.Flags().StringVar(&description, "description", "", "Secret description")
	if llm {
		cmd.Short = "Generate LLM API-key as project secret"
	} else {
		cmd.Flags().StringVarP(&kind, "payload-kind", "k", "text", "API payload kind: text, json, binary (UTF-8 wire value)")
	}
	return cmd
}

func NewCmdSecrets() *cobra.Command {
	group := resourceGroup("secrets", "Project secrets and versions", true)
	var description string
	update := resourceCommand("update", "Update secret description", app.Platform, http.MethodPatch, app.RouteSecretItem, idResource, func(*cobra.Command) (any, error) {
		return contract.UpdateSecretRequest{Description: &description}, nil
	})
	update.Flags().StringVar(&description, "description", "", "Replacement description")
	_ = update.MarkFlagRequired("description")
	versions := commandGroup("versions", "Manage secret versions")
	createVersion := resourceCommand("create", "Create a secret version", app.Platform, http.MethodPost, app.RouteSecretVersions, idResource, func(cmd *cobra.Command) (any, error) {
		value, err := readSecretValue(cmd.InOrStdin())
		return contract.CreateSecretVersionRequest{SecretValue: value}, err
	})
	versions.AddCommand(
		resourceCommand("list", "List versions", app.Platform, http.MethodGet, app.RouteSecretVersions, idResource, nil),
		resourceCommand("disable", "Disable a version", app.Platform, http.MethodPost, app.RouteSecretVersion+"/disable", idResource, nil),
		createVersion,
	)
	group.AddCommand(versions, newCmdSecretCreate(false), update, newCmdSecretReveal(),
		resourceCommand("list", "List project secrets", app.Platform, http.MethodGet, app.RouteSecrets, idNone, nil),
		resourceCommand("get", "Get secret metadata", app.Platform, http.MethodGet, app.RouteSecretItem, idResource, nil),
		resourceCommand("delete", "Delete a secret", app.Platform, http.MethodDelete, app.RouteSecretItem, idResource, nil),
	)
	return group
}

func newCmdSecretReveal() *cobra.Command {
	var version int32
	cmd := &cobra.Command{
		Use:   "reveal",
		Short: "Write the exact secret value to stdout",
		Args:  cobra.NoArgs,
	}
	cmd.RunE = func(cmd *cobra.Command, _ []string) error {
		id, err := readIDFlag(cmd, idResource)
		if err != nil {
			return err
		}
		projectID, err := resourceProjectID(cmd)
		if err != nil {
			return err
		}
		route := app.RouteSecretItem
		if cmd.Flags().Changed("version") {
			if version <= 0 {
				return fmt.Errorf("version must be positive")
			}
			route = app.RouteSecretVersion
		}
		// An empty string is a valid secret; a missing or null value is not.
		var result struct {
			Value *string `json:"value"`
		}
		path := app.Path(route, app.PathArgs{Project: projectID, ID: id, Version: version})
		if err := app.NewPlatformService(S0CVersion).Request(cmd.Context(), app.Platform, http.MethodPost, path+"/reveal", nil, &result); err != nil {
			return err
		}
		if result.Value == nil {
			return fmt.Errorf("secret reveal response is missing its value")
		}
		_, err = io.WriteString(cmd.OutOrStdout(), *result.Value)
		return err
	}
	cmd.Flags().StringP("id", "i", "", idResource.usage())
	_ = cmd.MarkFlagRequired("id")
	cmd.Flags().Int32VarP(&version, "version", "v", 0, "Version number (default: current)")
	return cmd
}
