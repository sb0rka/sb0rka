---
title: "Encrypted secrets storage"
description: "Secrets store sensitive project values in encrypted form. A value lives in versions and is returned only by the reveal endpoint. An llm_key secret is an API key for accessing models through the gateway."
---

Secrets are encrypted values scoped to a project: API keys, tokens, environment variables, and database passwords. Each value is stored as a version. Sb0rka encrypts it on write and decrypts it only when you call **reveal**.

<Note>
  The secret value is not returned on create, in lists, or in metadata. Only reveal returns it.
</Note>

## Secret fields

| Field                | Type           | Description                                                                                          |
| -------------------- | -------------- | ---------------------------------------------------------------------------------------------------- |
| `public_id`          | hex-string     | Public identifier of the resource (12 lowercase hex characters). API paths use it as `{resource_id}`. |
| `name`               | string         | Secret name.                                                                                         |
| `description`        | string \| null | Optional description.                                                                                |
| `current_version_no` | integer        | Number of the current version. Reveal without a version number reads this version.                  |

## Versions

Creating a secret writes version `1`. A new value is a new version:

`POST /projects/{project_id}/resources/{resource_id}/secret/versions`

```json
{ "secret_value": "..." }
```

The version number is `current_version_no + 1` and becomes current.

| Method | Path                                                                                          | What it does                                      |
| ------ | --------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| GET    | `/projects/{project_id}/resources/{resource_id}/secret/versions`                              | List versions                                     |
| GET    | `/projects/{project_id}/resources/{resource_id}/secret/versions/{version_no}`                 | Version metadata, without the value               |
| POST   | `/projects/{project_id}/resources/{resource_id}/secret/versions/{version_no}/disable`         | Disable a version (`state`: `disabled`)           |

An active version has `state` = `active`.

## Revealing a secret

To retrieve the plaintext value of the current version, call the reveal endpoint with the secret's `public_id`:

`POST /projects/{project_id}/resources/{resource_id}/secret/reveal`

A specific version, including a disabled one:

`POST /projects/{project_id}/resources/{resource_id}/secret/versions/{version_no}/reveal`

```json
{
  "version_no": 1,
  "payload_kind": "text",
  "value": "sk_live_abc123..."
}
```

## Keys for model access

A secret with `purpose` = `llm_key` is an API key for accessing models through the LLM API Gateway. The client sends it in the `Authorization: Bearer <key>` header. The platform issues the value; `secret_value` in the create request is ignored. A new version of such a key is also generated on the server.

## System secrets

Sb0rka creates some secrets automatically on your behalf. When you provision a database, the platform generates a password and stores it as a secret named `DATABASE_<public_id>_PASSWORD`. These system-managed secrets:

- Are created with a descriptive name and description linking them to their database.
- Are tagged with `database_resource_id = <resource_id>` (a system tag) to tie the secret to its database.
- Can be revealed and used exactly like any other secret.

<Warning>
  System secrets prefixed with DATABASE_ are bound to specific database resources and cannot be deleted or renamed.
</Warning>

## Secret limits

Your plan's `secret_limit` controls the total number of secrets you can store across all projects. Creating a secret when you have already reached the limit will return an error. Upgrade your plan or remove unused secrets to free up capacity.
