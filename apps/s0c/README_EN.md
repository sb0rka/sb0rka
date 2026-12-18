# s0c

`s0c` is a CLI tool for working with the Sb0rka platform.

English | [Русский](README.md)

**Note: authorization currently works until the CLI is restarted. A migration to service accounts is expected in the future.**

## Quick start

```bash
# Build locally:
go build -o s0c .

# Log in using a username/email and password:
./s0c login
```

- Auth state is stored in `~/.s0c/credentials.json`.
- Default settings are stored in `~/.s0c/config.json`.

## Commands

Commands take the project from `--project-id` when the flag is set, otherwise from `~/.s0c/config.json`. Defaults are set with `s0c config set -p <project_id> [-d <database_id>] [-o <organization_id>]`. Organization commands take `--id` when it is set, otherwise the saved organization.

- `s0c plan` — show the user's current plan
- `s0c projects list` — list projects
- `s0c projects get --id <project_id>` — get a project by its public ID
- `s0c projects create --name <name> [--description <description>] [--organization-id <organization_id>]` — create a project (an organization project requires the owner role)
- `s0c dbis list` — list databases
- `s0c dbis uri` — return the database connection URI
- `s0c dbis create --name <name> [--description <description>]` — create a database in the project
- `s0c psql` — open a full local interactive `psql` session using sb0rka connection details. It requires the default project and database to be set first.
- `s0c orgs list` — list organizations
- `s0c orgs members list [--id <organization_id>]` — list organization members
- `s0c secrets list` — list project secrets
- `s0c secrets get --id <secret_id>` — show secret metadata
- `s0c secrets create --name <name>` — create a secret with the value from stdin
- `s0c secrets update --id <secret_id> --description <description>` — update the secret description
- `s0c secrets reveal --id <secret_id> [--version <number>]` — write the secret value to stdout (the current version is used by default)
- `s0c secrets delete --id <secret_id>` — delete a secret
- `s0c secrets versions list --id <secret_id>` — list secret versions
- `s0c secrets versions create --id <secret_id>` — create a secret version with the value from stdin
- `s0c secrets versions disable --id <secret_id> --version <number>` — disable a previous secret version
- `s0c llm models list` — list available models and their prices
- `s0c llm gateway get` — show the LLM gateway base URL
- `s0c llm gateway ping` — check that the LLM gateway is reachable
- `s0c llm keys create --name <name>` — create a project LLM key
- `s0c llm keys rotate --id <secret_id>` — issue a new LLM key version and disable the previous one
- `s0c llm keys models list --id <secret_id>` — list the models bound to a key
- `s0c llm keys models set --id <secret_id> --model-ids "uuid1,uuid2"` — replace the list of bound models

## Predictable behavior for AI agents

- on error, the command exits with a non-zero code
- on HTTP 4xx, the CLI writes the server JSON to `stdout`; for a text response it writes an object with `status` and `error` fields. The exit code is 1. Connection errors, HTTP 5xx, and local errors go to `stderr`
- API JSON responses are printed to `stdout` — one line by default, and in a readable format with `--pretty`
- `s0c dbis uri` writes only the connection URI to `stdout`
