---
title: "s0c CLI"
description: "Use s0c to create an API key for LLM API Gateway, choose which models it can access, and send your first request."
---

`s0c` is the official Sb0rka CLI. You can use it to manage project infrastructure and create API keys for [LLM API Gateway](/solutions/llm-api_en) from your terminal.

## Quickstart

<Steps>

<Step title="Install s0c">

```bash
curl -fsSL https://raw.githubusercontent.com/sb0rka/install/main/s0c/install.sh | bash
```

If you have Go installed, you can also run `go install github.com/sb0rka/sb0rka/apps/s0c@latest`. Prebuilt binaries are available from [GitHub Releases](https://github.com/sb0rka/sb0rka/releases).

</Step>

<Step title="Sign in and select a project">

Run `s0c login` and enter your username or email address and your password. Find an existing project with `s0c projects list`, or create one with `s0c projects create --name example`.

Copy the project's `public_id` from the response and set it as your default with `s0c config set --project-id '<project-public-id>'`. To use another project for a command, pass its ID with `--project-id`.

</Step>

<Step title="Create an API key">

```bash
s0c llm keys create --name example-llm
```

Sb0rka generates the key and stores it as a project secret with the purpose `llm_key`. Save the `public_id` from the response. You'll use it to manage model access and retrieve the key.

</Step>

<Step title="Grant access to a model">

Run `s0c llm models list --pretty` to browse the model catalog. Use the model's `id` (a UUID) to configure access and its `slug` when you send a request to the gateway.

```bash
KEY_ID='<secret-public-id>'
s0c llm keys models set --id "$KEY_ID" --model-ids '<model-id>'
```

This command replaces the entire list of allowed models. To grant access to more than one model, pass their UUIDs as a comma-separated list. Run `s0c llm keys models list --id "$KEY_ID"` to check which models the key can access.

</Step>

<Step title="Send your first request">

Run `s0c llm gateway get` and copy `base_url` from the response. The URL already includes `/v1`. Replace the URL and model slug placeholders below. The example captures the value from `s0c secrets reveal` in `SB0RKA_LLM_KEY` without printing it.

```bash
BASE_URL='<base-url>'
SB0RKA_LLM_KEY="$(s0c secrets reveal --id "$KEY_ID")" &&
curl -sS "$BASE_URL/chat/completions" \
  -H "Authorization: Bearer $SB0RKA_LLM_KEY" \
  -H 'Content-Type: application/json' \
  --data '{"model":"<model-slug>","messages":[{"role":"user","content":"Hello!"}]}'
```

</Step>

</Steps>

## Other commands

- **LLM keys.** Run `s0c llm keys rotate --id "$KEY_ID"` to generate a new version of the key. Retrieve its value with `s0c secrets reveal --id "$KEY_ID"`.
- **Secrets.** Run `s0c secrets list` to see the project's secrets. When you create a regular secret or a new version, `s0c secrets create` and `s0c secrets versions create` read the value from standard input. Use the `s0c secrets versions` command group to list or disable versions.
- **Organizations.** Run `s0c orgs list` to see your organizations and `s0c orgs members list --id '<organization-uuid>'` to see an organization's members. If you own the organization, you can create a project for it by passing its `id` to `s0c projects create` with `--organization-id`.
- **Databases.** Use `s0c dbis list` to list the databases in a project, `s0c dbis create` to create one, and `s0c dbis uri` to get its connection string.

## Scripts and AI agents

- By default, `s0c` writes API responses to stdout as single-line JSON. Use `--pretty` to format the output across multiple lines with indentation.
- For HTTP 4xx responses, `s0c` writes the server's JSON to stdout. If the server returns plain text, `s0c` wraps it in an object with `status` and `error` fields. Local errors, network errors, and HTTP 5xx responses go to stderr.
- On failure, `s0c` returns a nonzero exit code that a script or agent can check.
