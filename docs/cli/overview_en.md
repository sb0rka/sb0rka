---
title: "s0c CLI"
description: "s0c is the official Sb0rka CLI. Manage projects and databases, open psql sessions, and integrate Sb0rka into scripts and AI agent workflows."
---

`s0c` is the official command-line interface for Sb0rka. It wraps the Sb0rka API in a set of focused commands so you can manage projects, databases, and connections without leaving your terminal. Every command is designed to be composable: JSON goes to stdout, HTTP 4xx bodies also go to stdout, diagnostics go to stderr, and any failure exits with a non-zero code — making `s0c` safe to embed in scripts, CI pipelines, and AI agent toolchains.

## What you can do with s0c

- **Authenticate** — paste your username/email and password once; `s0c` validates it and stores credentials locally under `~/.s0c/credentials.json`. Linux, macOS, BSD, and Windows are supported; on Windows the file is protected only by the user profile's permissions, without the ownership and permission checks used on Unix.
- **Manage projects** — list all projects on your account.
- **Manage databases** — list databases, create new ones, and retrieve connection URIs.
- **Open psql sessions** — jump straight into an interactive `psql` session using your Sb0rka connection details. The command requires a default project and database to be saved first.
- **Set defaults** — store a default project ID and database ID so you never have to pass them on every command.

## Designed for scripts and agents

`s0c` follows conventions that make it easy to integrate into automated workflows:

- API responses are single-line JSON by default; add `--pretty` for human-readable output.
- HTTP 4xx bodies go to stdout as server JSON or, for text responses, an object with `status` and `error`. Local, network, and HTTP 5xx errors go to stderr.
- Non-zero exit codes on failure mean any shell or agent can detect and handle errors reliably.
- `s0c dbis uri` emits only the raw connection URI string — nothing else — so you can capture it directly with `$(...)`.

## Quickstart

<Steps>

1. Install - Use `go install github.com/sb0rka/sb0rka/apps/s0c@latest` (requires Go), or download a prebuilt binary from [GitHub Releases](https://github.com/sb0rka/sb0rka/releases).

2. Authenticate - Run `s0c login` and sign in with your Sb0rka credentials.

3. Create a project with `s0c projects create --name example`. Pass its `public_id` to `s0c dbis create --project-id <project_id> --name example_db`.

4. Save the default project and database with `s0c config set -p <project_id> -d <database_id>`. Save an organization with `s0c config set -o <organization_id>`. Run `s0c config unset` to clear all defaults.

</Steps>
