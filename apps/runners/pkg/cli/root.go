// Package cli provides the community runners CLI for standalone and extended builds.
package cli

import "github.com/spf13/cobra"

// NewCmdRoot returns a fresh command tree. Downstream builds can add commands
// before execution without introducing private dependencies into this module.
func NewCmdRoot() *cobra.Command {
	cmd := &cobra.Command{
		Use:           "runners",
		Short:         "Autonomous runners for Sb0rka",
		Version:       RunnersVersion,
		SilenceUsage:  true,
		SilenceErrors: true,
	}
	cmd.AddCommand(NewCmdVersion())
	return cmd
}
