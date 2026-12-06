package cli

import (
	"fmt"
	"net/http"

	"github.com/sb0rka/sb0rka/apps/s0c/internal/app"
	"github.com/sb0rka/sb0rka/packages/contract"
	"github.com/spf13/cobra"
)

func NewCmdProjects() *cobra.Command {
	cmd := resourceGroup("projects", "Manage projects", false)
	cmd.AddCommand(
		resourceCommand("list", "List projects", app.Platform, http.MethodGet, app.RouteProjects, idNone, nil),
		resourceCommand("get", "Get a project", app.Platform, http.MethodGet, app.RouteProject, idProject, nil),
		newCmdProjectCreate(),
	)
	return cmd
}

func newCmdProjectCreate() *cobra.Command {
	var name, description, owner string
	cmd := resourceCommand("create", "Create a project", app.Platform, http.MethodPost, app.RouteProjects, idNone, func(cmd *cobra.Command) (any, error) {
		if cmd.Flags().Changed("organization-id") && !validUUID(owner) {
			return nil, fmt.Errorf("organization-id must be a UUID")
		}
		return contract.CreateProjectRequest{Name: name, Description: description, OwnerSubjectID: owner}, nil
	})
	cmd.Flags().StringVarP(&owner, "organization-id", "o", "", "Organization owner UUID")
	cmd.Flags().StringVarP(&name, "name", "n", "", "Project name")
	cmd.Flags().StringVar(&description, "description", "", "Project description")
	_ = cmd.MarkFlagRequired("name")
	return cmd
}
