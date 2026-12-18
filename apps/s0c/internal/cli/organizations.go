package cli

import (
	"net/http"

	"github.com/sb0rka/sb0rka/apps/s0c/internal/app"
	"github.com/spf13/cobra"
)

func NewCmdOrganizations() *cobra.Command {
	cmd := resourceGroup("orgs", "Read organizations and memberships", false)
	members := commandGroup("members", "Manage organization members")
	members.AddCommand(
		resourceCommand("list", "List organization members", app.Identity, http.MethodGet, app.RouteOrgMembers, idOrganization, nil),
	)
	cmd.AddCommand(
		resourceCommand("list", "List your organizations", app.Identity, http.MethodGet, app.RouteOrganizations, idNone, nil),
		members,
	)
	return cmd
}
