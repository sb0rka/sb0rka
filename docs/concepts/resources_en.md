---
title: "Resources and tags"
description: "A resource is the record for objects in a project: databases, secrets, and micro-VMs. Key-value tags label any resource."
---

Every object inside a project — a database, a secret, or a micro-VM — is a resource record. They share the same identity: a `public_id` for API paths and lifecycle timestamps. The project's resources are listed with one call, `GET /projects/{project_id}/resources`. Tags are only labels and filters for the user, and they are not a constant at the infrastructure level.

## Resource fields

| Field            | Type           | Description                                                                      |
| ---------------- | -------------- | -------------------------------------------------------------------------------- |
| `public_id`      | hex-string     | Public identifier (12 lowercase hex characters). API paths use this value.       |
| `id`             | UUID           | Internal identifier.                                                             |
| `kind`           | string         | Resource type: `dbi`, `secret`, or `vm`.                                         |
| `resource_state` | object \| null | State.                                                                           |
| `created_at`     | timestamp      | Creation time.                                                                   |
| `updated_at`     | timestamp      | Last update time.                                                                |

## Tags

Tags are key-value labels attached to a single resource. They let the user filter and group resources in any order, for example `env` = `production` or `team` = `backend`.

### Tag fields

| Field         | Type           | Description                                |
| ------------- | -------------- | ------------------------------------------ |
| `id`          | integer        | Tag identifier.                            |
| `project_id`  | UUID           | Project the tag belongs to.                |
| `tag_key`     | string         | Key, for example `env`.                    |
| `tag_value`   | string         | Value, for example `production`.           |
| `color`       | string \| null | Optional display color.                    |
| `is_system`   | boolean        | The platform created the tag.              |
| `is_readonly` | boolean        | The tag cannot be changed or detached.     |

## System tags

The platform creates system tags itself, for example for an LLM gateway API key or a database password.

<Warning>

You cannot attach or detach such a tag manually.

</Warning>
