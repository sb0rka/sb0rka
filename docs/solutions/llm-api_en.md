---
title: "LLM API Gateway"
description: "One OpenAI-compatible API for models from multiple providers. A project API key gives you access to the models you select."
---

The LLM API Gateway gives you access to models from multiple providers through one API. It accepts requests in OpenAI's format and routes each request to the provider for the model you select.

## Gateway URL

Get the gateway's base URL from this public endpoint.

`GET /llm/gateway`

```json
{ "base_url": "https://<gateway-host>/v1" }
```

Call `POST {base_url}/chat/completions` with the model's `slug` from the catalog in the `model` field. Send your API key as a bearer token in the `Authorization` header.

```bash
curl "$BASE_URL/chat/completions" \
  -H "Authorization: Bearer $SB0RKA_LLM_KEY" \
  -H "Content-Type: application/json" \
  -d '{"model":"<slug>","messages":[{"role":"user","content":"Hello!"}]}'
```

## Model catalog

`GET /llm/models` lists active models, their settings, and pricing. Use a model's `id` (a UUID) to add it to a key's list. Use its `slug` when sending a request to the gateway.

## API key

Sb0rka stores the gateway API key as a project secret with `purpose` set to `llm_key`. Use the secret value as the bearer token in gateway requests. For details on creating, rotating, and retrieving the key, see [Encrypted secret storage](/solutions/secrets_en).

<Note>

Sb0rka generates gateway API keys for you. You can't set the key value manually.

</Note>

## Model access

A key grants access only to the models on its list.

This request lists the models the key can access.

`GET /projects/{project_id}/resources/{resource_id}/secret/models`

This request replaces the entire list. Pass the model UUIDs from the catalog's `id` field in `models`.

`PATCH /projects/{project_id}/resources/{resource_id}/secret/models`

```json
{ "models": ["<uuid>", "<uuid>"] }
```

Replace `{resource_id}` with the `public_id` of the secret that holds the key.
