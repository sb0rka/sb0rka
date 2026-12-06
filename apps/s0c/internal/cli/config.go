package cli

import (
	"fmt"

	"github.com/sb0rka/sb0rka/apps/s0c/internal/config"

	"github.com/spf13/cobra"
)

func NewCmdConfig() *cobra.Command {
	cmd := commandGroup("config", "Manage local project, database, and organization defaults")
	cmd.AddCommand(newCmdConfigSet(), &cobra.Command{
		Use:   "unset",
		Short: "Remove all local config defaults",
		Args:  cobra.NoArgs,
		RunE: func(cmd *cobra.Command, args []string) error {
			if err := config.Unset(); err != nil {
				return err
			}
			_, err := fmt.Fprintln(cmd.OutOrStdout(), "Local defaults cleared.")
			return err
		},
	})
	return cmd
}

func newCmdConfigSet() *cobra.Command {
	cmd := &cobra.Command{
		Use:   "set",
		Short: "Save defaults in local config",
		Args:  cobra.NoArgs,
		RunE: func(cmd *cobra.Command, args []string) error {
			if !cmd.Flags().Changed("project-id") && !cmd.Flags().Changed("dbi-id") && !cmd.Flags().Changed("organization-id") {
				return fmt.Errorf("provide at least one of --project-id, --dbi-id, or --organization-id")
			}

			cfg, err := config.Load()
			if err != nil {
				return err
			}

			if cmd.Flags().Changed("project-id") {
				cfg.ProjectID, err = cmd.Flags().GetString("project-id")
				if err != nil {
					return err
				}
			}
			if cmd.Flags().Changed("dbi-id") {
				cfg.DatabaseID, err = cmd.Flags().GetString("dbi-id")
				if err != nil {
					return err
				}
			}
			if cmd.Flags().Changed("organization-id") {
				cfg.OrganizationID, err = cmd.Flags().GetString("organization-id")
				if err != nil {
					return err
				}
			}

			if err := config.Save(cfg); err != nil {
				return fmt.Errorf("save config: %w", err)
			}

			path, err := config.Path()
			if err != nil {
				return err
			}
			_, err = fmt.Fprintf(cmd.OutOrStdout(), "Defaults saved to %s\n", path)
			return err
		},
	}

	cmd.Flags().StringP("project-id", "p", "", "Default project ID")
	cmd.Flags().StringP("dbi-id", "d", "", "Default database resource ID")
	cmd.Flags().StringP("organization-id", "o", "", "Default organization UUID")

	return cmd
}
