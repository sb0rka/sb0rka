---
title: "Encrypted secret storage"
description: "Store sensitive project data as encrypted, versioned secrets. An llm_key secret holds an API key for the LLM API Gateway."
---

Use project secrets to store API keys, tokens, environment variables, and database passwords. Sb0rka encrypts each value when you save it and stores it in its own version.

<Note>

You can retrieve a secret's plaintext value only through `reveal`. Responses to create and list requests, as well as secret metadata, omit the value.

</Note>

## Secret fields

| Field                | Type           | Description                                                                                                        |
| -------------------- | -------------- | ------------------------------------------------------------------------------------------------------------------ |
| `public_id`          | hex-string     | Public resource ID (12 lowercase hexadecimal characters). Use it in place of `{resource_id}` in API request URLs. |
| `name`               | string         | Secret name.                                                                                                       |
| `description`        | string \| null | Optional description.                                                                                              |
| `current_version_no` | integer        | Number of the current version. A `reveal` request without a version number returns this version's value.            |

## Versions

When you create a secret, Sb0rka saves its first value as version `1`. To update the value, create a new version.

`POST /projects/{project_id}/resources/{resource_id}/secret/versions`

```json
{ "secret_value": "..." }
```

Sb0rka assigns the new version the number `current_version_no + 1` and makes it the current version.

| Method | Path                                                                                 | What it does                                      |
| ------ | ------------------------------------------------------------------------------------ | ------------------------------------------------- |
| GET    | `/projects/{project_id}/resources/{resource_id}/secret/versions`                     | Lists versions.                                   |
| GET    | `/projects/{project_id}/resources/{resource_id}/secret/versions/{version_no}`        | Returns version metadata without the secret value. |
| POST   | `/projects/{project_id}/resources/{resource_id}/secret/versions/{version_no}/disable` | Sets the version's `state` to `disabled`.         |

An active version has its `state` set to `active`.

## Revealing a secret

To retrieve the current version's plaintext value, replace `{resource_id}` with the secret's `public_id` in this request.

`POST /projects/{project_id}/resources/{resource_id}/secret/reveal`

To retrieve a specific version, substitute its number for `{version_no}`. This works for disabled versions as well.

`POST /projects/{project_id}/resources/{resource_id}/secret/versions/{version_no}/reveal`

```json
{
  "version_no": 1,
  "payload_kind": "text",
  "value": "sk_live_abc123..."
}
```

## Keys for model access

A secret with `purpose` set to `llm_key` holds an API key for accessing models through the LLM API Gateway. Send it as `Authorization: Bearer <key>` in gateway requests. Sb0rka generates the key on the server when you create the secret and again for every new version. It ignores `secret_value` in requests to create the secret.

## System secrets

Sb0rka creates some secrets on your behalf. For example, when you create a database, Sb0rka generates a password and saves it as a system secret named `DATABASE_<public_id>_PASSWORD`.

- The secret's name and description identify the database it belongs to.
- The system tag `database_resource_id = <resource_id>` links the secret to its database.
- You can retrieve and use its value just like any other secret value.

<Warning>

System secrets with the `DATABASE_` prefix are tied to their databases. You can't delete or rename them.

</Warning>

## Secret limits

Your plan's `secret_limit` sets the total number of secrets you can store across all your projects. Once you reach the limit, attempts to create a secret fail. To create another, delete an unused secret or switch to a plan with a higher limit.
