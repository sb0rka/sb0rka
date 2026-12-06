package cli

import (
	"bytes"
	"encoding/json"
	"fmt"
	"regexp"
	"strings"

	"github.com/sb0rka/sb0rka/apps/s0c/internal/app"
	"github.com/sb0rka/sb0rka/apps/s0c/internal/config"
	"github.com/spf13/cobra"
)

var (
	projectIDPattern  = regexp.MustCompile("^[0-9a-f]{10}$")
	resourceIDPattern = regexp.MustCompile("^[0-9a-f]{12}$")
	uuidPattern       = regexp.MustCompile("(?i)^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$")
)

func validUUID(id string) bool {
	return uuidPattern.MatchString(id) && id != "00000000-0000-0000-0000-000000000000"
}

func commandGroup(use, short string) *cobra.Command {
	return &cobra.Command{
		Use:   use,
		Short: short,
		Args:  cobra.NoArgs,
		RunE: func(cmd *cobra.Command, _ []string) error {
			return cmd.Help()
		},
	}
}

func resourceGroup(name, help string, project bool) *cobra.Command {
	cmd := commandGroup(name, help)
	cmd.PersistentFlags().Bool("pretty", false, "Pretty-print JSON")
	if project {
		cmd.PersistentFlags().StringP("project-id", "p", "", "Project public ID (defaults to configured project)")
	}
	return cmd
}

func resolveProjectID(flagValue string, cfg config.Config) (string, error) {
	s := strings.TrimSpace(flagValue)
	if s != "" {
		return s, nil
	}
	s = strings.TrimSpace(cfg.ProjectID)
	if s != "" {
		return s, nil
	}
	return "", fmt.Errorf("project ID is required: use --project-id or `s0c config set -p`")
}

func resolveDatabaseID(flagValue string, cfg config.Config) (string, error) {
	s := strings.TrimSpace(flagValue)
	if s != "" {
		return s, nil
	}
	s = strings.TrimSpace(cfg.DatabaseID)
	if s != "" {
		return s, nil
	}
	return "", fmt.Errorf("database ID is required: use --id or `s0c config set -d`")
}

func projectIDFromFlagsOrConfig(cmd *cobra.Command, cfg config.Config) (string, error) {
	s, err := cmd.Flags().GetString("project-id")
	if err != nil {
		return "", err
	}
	return resolveProjectID(s, cfg)
}

func databaseIDFromFlagsOrConfig(cmd *cobra.Command, cfg config.Config) (string, error) {
	s, err := cmd.Flags().GetString("id")
	if err != nil {
		return "", err
	}
	return resolveDatabaseID(s, cfg)
}

func resourceProjectID(cmd *cobra.Command) (string, error) {
	var cfg config.Config
	if !cmd.Flags().Changed("project-id") {
		var err error
		cfg, err = config.Load()
		if err != nil {
			return "", err
		}
	}
	id, err := projectIDFromFlagsOrConfig(cmd, cfg)
	if err != nil {
		return "", err
	}
	if !projectIDPattern.MatchString(id) {
		return "", fmt.Errorf("project ID must be 10 lowercase hex characters")
	}
	return id, nil
}

func printJSON(cmd *cobra.Command, raw json.RawMessage) error {
	if len(raw) == 0 {
		return nil
	}
	var formatted bytes.Buffer
	pretty, _ := cmd.Flags().GetBool("pretty")
	var err error
	if pretty {
		err = json.Indent(&formatted, raw, "", "  ")
	} else {
		err = json.Compact(&formatted, raw)
	}
	if err != nil {
		return err
	}
	formatted.WriteByte('\n')
	_, err = formatted.WriteTo(cmd.OutOrStdout())
	return err
}

// idKind decides how a command's --id flag is validated.
type idKind int

const (
	idNone idKind = iota
	idProject
	idResource
	idOrganization
)

func (k idKind) usage() string {
	switch k {
	case idProject:
		return "Project public ID"
	case idResource:
		return "Resource public ID"
	case idOrganization:
		return "Organization UUID (defaults to configured organization)"
	default:
		return ""
	}
}

func (k idKind) validate(id string) error {
	switch k {
	case idProject:
		if !projectIDPattern.MatchString(id) {
			return fmt.Errorf("--id must be a 10-character lowercase hex project ID")
		}
	case idResource:
		if !resourceIDPattern.MatchString(id) {
			return fmt.Errorf("--id must be a 12-character lowercase hex resource ID")
		}
	case idOrganization:
		if !validUUID(id) {
			return fmt.Errorf("--id must be an organization UUID")
		}
	}
	return nil
}

func readIDFlag(cmd *cobra.Command, kind idKind) (string, error) {
	if kind == idNone {
		return "", nil
	}
	id, err := cmd.Flags().GetString("id")
	if err != nil {
		return "", err
	}
	if kind == idOrganization && strings.TrimSpace(id) == "" {
		cfg, err := config.Load()
		if err != nil {
			return "", err
		}
		id = cfg.OrganizationID
		if strings.TrimSpace(id) == "" {
			return "", fmt.Errorf("organization ID is required: use --id or `s0c config set -o`")
		}
	}
	if err := kind.validate(id); err != nil {
		return "", err
	}
	return id, nil
}

type requestBody func(*cobra.Command) (any, error)

func resourceCommand(use, help string, endpoint app.Endpoint, method, route string, id idKind, body requestBody) *cobra.Command {
	cmd := &cobra.Command{
		Use:   use,
		Short: help,
		Args:  cobra.NoArgs,
	}
	if id != idNone {
		cmd.Flags().StringP("id", "i", "", id.usage())
		if id != idOrganization {
			_ = cmd.MarkFlagRequired("id")
		}
	}
	versioned := strings.Contains(route, "{version}")
	if versioned {
		cmd.Flags().Int32P("version", "v", 0, "Secret version number")
		_ = cmd.MarkFlagRequired("version")
	}
	cmd.RunE = func(cmd *cobra.Command, _ []string) error {
		args := app.PathArgs{}
		var err error
		if strings.Contains(route, "{project}") {
			args.Project, err = resourceProjectID(cmd)
			if err != nil {
				return err
			}
		}
		args.ID, err = readIDFlag(cmd, id)
		if err != nil {
			return err
		}
		if versioned {
			args.Version, err = cmd.Flags().GetInt32("version")
			if err != nil || args.Version < 1 {
				return fmt.Errorf("version must be a positive integer")
			}
		}
		var input any
		if body != nil {
			input, err = body(cmd)
			if err != nil {
				return err
			}
		}
		var result json.RawMessage
		svc := app.NewPlatformService(S0CVersion)
		if err := svc.Request(cmd.Context(), endpoint, method, app.Path(route, args), input, &result); err != nil {
			return err
		}
		return printJSON(cmd, result)
	}
	return cmd
}
