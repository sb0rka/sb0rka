---
title: "Projects"
description: "A project is a top-level namespace in Sb0rka. Its databases, secrets, and micro-VMs are isolated from resources in other projects."
---

In Sb0rka, you create databases, micro-VMs, and secrets such as LLM gateway keys within a project. Each project's resources are isolated from those in other projects. You can create separate projects for different environments, teams, or applications.

## Project fields

| Field                | Type           | Description |
| -------------------- | -------------- | ----------- |
| `public_id`          | hex-string     | Public ID (10 lowercase hexadecimal characters). Use it in API request paths. |
| `id`                 | UUID           | Internal ID. |
| `owner_subject_id`   | UUID           | ID of the user or organization that owns the project. |
| `billing_subject_id` | UUID           | ID of the account whose limits apply. For an organization project, this is the organization owner's account. |
| `plan_id`            | UUID           | The project's plan. |
| `name`               | string         | Project name. Must be unique for a given `owner_subject_id`. |
| `description`        | string \| null | Description. |
| `is_active`          | boolean        | Whether the project is active. |
| `created_at`         | timestamp      | Creation time. |
| `updated_at`         | timestamp      | Last update time. |

## Organization projects

To create a project owned by an organization, pass the organization's ID as `owner_subject_id`. Only an owner of the organization can create the project. Sb0rka sets `billing_subject_id` to that owner's account ID. The organization owns the project without being listed as a project member.

You can add only existing organization members to the project. When you add a member, assign them the `owner`, `admin`, `editor`, or `viewer` role. Their role determines what they can do with the project's resources.

`POST /projects/{project_id}/members`

```json
{ "subject_id": "<uuid>", "role": "editor" }
```

## Limits

The `projects.count` quota in the plan for the account identified by `billing_subject_id` limits how many projects that account can have. The project's plan (`plan_id`) sets per-project resource limits, including `dbis.count` and `secrets.count`. The account quotas `total.dbis.count` and `total.secrets.count` cap the total number of databases and secrets across all projects on the account.
