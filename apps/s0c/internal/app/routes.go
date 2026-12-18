package app

import (
	"net/url"
	"strconv"
	"strings"
)

// A placeholder names where the value comes from, not what it identifies.
// {project} is the project from --project-id or the saved default, {id} is the
// command's own --id, and {version} is --version.
const (
	RouteAccountPlan = "/account/plan"
	RouteProjects    = "/projects"
	RouteProject     = "/projects/{id}"

	RouteDatabases   = "/projects/{project}/dbis"
	RouteDatabase    = "/projects/{project}/dbi"
	RouteDatabaseGet = "/projects/{project}/resources/{id}/dbi"
	RouteDatabaseURI = "/projects/{project}/resources/{id}/dbi/uri/direct/reveal"

	RouteSecrets        = "/projects/{project}/secrets"
	RouteSecret         = "/projects/{project}/secret"
	RouteSecretItem     = "/projects/{project}/resources/{id}/secret"
	RouteSecretVersions = "/projects/{project}/resources/{id}/secret/versions"
	RouteSecretVersion  = "/projects/{project}/resources/{id}/secret/versions/{version}"
	RouteSecretModels   = "/projects/{project}/resources/{id}/secret/models"

	RouteOrganizations = "/identity/organizations"
	RouteOrgMembers    = "/identity/organizations/{id}/memberships"

	RouteLLMModels  = "/llm/models"
	RouteLLMGateway = "/llm/gateway"
)

type PathArgs struct {
	Project string
	ID      string
	Version int32
}

func Path(route string, args PathArgs) string {
	path := strings.ReplaceAll(route, "{project}", url.PathEscape(args.Project))
	path = strings.ReplaceAll(path, "{id}", url.PathEscape(args.ID))
	return strings.ReplaceAll(path, "{version}", strconv.FormatInt(int64(args.Version), 10))
}
