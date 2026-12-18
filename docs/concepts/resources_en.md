---
title: "Resources and tags"
description: "A resource is a record for a database, secret, or micro-VM in a project. Use tags to label and group resources."
---

Every database, secret, and micro-VM in a project has a resource record. The record includes a `public_id` for API request paths and timestamps for creation and the latest update. To list a project's resources, send `GET /projects/{project_id}/resources`.

## Resource fields

| Field            | Type           | Description |
| ---------------- | -------------- | ----------- |
| `public_id`      | hex-string     | Public ID (12 lowercase hexadecimal characters). Use it in API request paths. |
| `id`             | UUID           | Internal ID. |
| `kind`           | string         | Resource type (`dbi`, `secret`, or `vm`). |
| `resource_state` | object \| null | State. |
| `created_at`     | timestamp      | Creation time. |
| `updated_at`     | timestamp      | Last update time. |

## Tags

A tag is a key-value label you can attach to a resource. Tags are used only to filter and group resources. For example, use `env` = `production` to find resources in the production environment or `team` = `backend` to find resources for the backend team.

### Tag fields

| Field         | Type           | Description                                |
| ------------- | -------------- | ------------------------------------------ |
| `id`          | integer        | Tag identifier.                            |
| `project_id`  | UUID           | Project the tag belongs to.                |
| `tag_key`     | string         | Key, for example `env`.                    |
| `tag_value`   | string         | Value, for example `production`.           |
| `color`       | string \| null | Tag color, if set.                          |
| `is_system`   | boolean        | The platform created the tag.              |
| `is_readonly` | boolean        | The tag cannot be changed or detached.     |

## System tags

Sb0rka creates system tags automatically, for example for an LLM gateway API key or a database password.

<Warning>

You can't attach, remove, or edit system tags manually.

</Warning>
