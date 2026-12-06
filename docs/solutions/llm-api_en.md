---
title: "LLM API Gateway"
description: "A single OpenAI-compatible API for models from different providers. Sb0rka routes the request and grants access through a project API key to an allowed list of models."
---

The LLM API Gateway is a single access point for models from different providers. The client calls one OpenAI-format API, and the gateway routes the request to the provider of the selected model.

## URL

The gateway address is returned by a public method:

`GET /llm/gateway`

```json
{ "base_url": "https://<gateway-host>/v1" }
```

A model is called at `POST {base_url}/chat/completions`. The `model` field takes a `slug` from the model catalog. The key goes in the `Authorization: Bearer` header.

```bash
curl "$BASE_URL/chat/completions" \
  -H "Authorization: Bearer $SB0RKA_LLM_KEY" \
  -H "Content-Type: application/json" \
  -d '{"model":"<slug>","messages":[{"role":"user","content":"On the line."}]}'
```

## Model catalog

`GET /llm/models` returns the active models, their configuration, and pricing. Binding a model to a key requires its `id` (UUID). A gateway request uses the `slug`.

## API key

An LLM API key is a project secret with `purpose` = `llm_key`. How to issue one, rotate its version, and reveal it is described in [secrets](/solutions/secrets_en). In requests to the LLM API, that secret is the Bearer token for the gateway.

## Model access

Each key has its own model list, and the key can call only the models on that list.

Get the key's current model list:

`GET /projects/{project_id}/resources/{resource_id}/secret/models`

Replace the list in full. `models` contains UUIDs from the catalog `id` field:

`PATCH /projects/{project_id}/resources/{resource_id}/secret/models`

```json
{ "models": ["<uuid>", "<uuid>"] }
```

`{resource_id}` is the `public_id` of the key secret.
