package cli

import (
	"net/http"

	"github.com/sb0rka/sb0rka/apps/s0c/internal/app"
	"github.com/spf13/cobra"
)

func NewCmdPlan() *cobra.Command {
	cmd := resourceCommand("plan", "Get current user plan", app.Platform, http.MethodGet, app.RouteAccountPlan, idNone, nil)
	cmd.Flags().Bool("pretty", false, "Pretty-print JSON response")
	return cmd
}
