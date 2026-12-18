package cli

import (
	"fmt"
	"net/http"

	"github.com/sb0rka/sb0rka/apps/s0c/internal/app"
	"github.com/sb0rka/sb0rka/apps/s0c/internal/config"
	"github.com/sb0rka/sb0rka/packages/contract"
	"github.com/spf13/cobra"
)

func NewCmdDatabases() *cobra.Command {
	cmd := resourceGroup("dbis", "Database API operations", true)
	cmd.AddCommand(
		resourceCommand("list", "List databases", app.Platform, http.MethodGet, app.RouteDatabases, idNone, nil),
		newCmdDatabaseCreate(),
		newCmdDatabaseURI(),
	)
	return cmd
}

func newCmdDatabaseCreate() *cobra.Command {
	var name, description string
	cmd := resourceCommand("create", "Create a database", app.Platform, http.MethodPost, app.RouteDatabase, idNone, func(*cobra.Command) (any, error) {
		req := contract.CreateDBInstanceRequest{
			Name:                name,
			DesiredRuntimeState: contract.DBInstanceDesiredRuntimeStateRunning,
		}
		if description != "" {
			req.Description = &description
		}
		return req, nil
	})
	cmd.Flags().StringVarP(&name, "name", "n", "", "Database name")
	cmd.Flags().StringVar(&description, "description", "", "Database description")
	_ = cmd.MarkFlagRequired("name")
	return cmd
}

func newCmdDatabaseURI() *cobra.Command {
	cmd := &cobra.Command{
		Use:   "uri",
		Short: "Get database connection URI",
		Args:  cobra.NoArgs,
		RunE: func(cmd *cobra.Command, _ []string) error {
			cfg, err := config.Load()
			if err != nil {
				return err
			}
			projectID, err := projectIDFromFlagsOrConfig(cmd, cfg)
			if err != nil {
				return err
			}
			dbID, err := databaseIDFromFlagsOrConfig(cmd, cfg)
			if err != nil {
				return err
			}
			if !projectIDPattern.MatchString(projectID) {
				return fmt.Errorf("project ID must be 10 lowercase hex characters")
			}
			if !resourceIDPattern.MatchString(dbID) {
				return fmt.Errorf("--id must be a 12-character lowercase hex resource ID")
			}
			uri, err := app.NewPlatformService(S0CVersion).GetDatabaseURI(cmd.Context(), projectID, dbID)
			if err != nil {
				return err
			}
			_, err = fmt.Fprintln(cmd.OutOrStdout(), uri)
			return err
		},
	}
	cmd.Flags().StringP("id", "i", "", "Database resource ID (overrides configured default)")
	return cmd
}
