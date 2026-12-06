---
title: "Projects"
description: "Projects are the top-level namespace in Sb0rka. Databases, secrets, and micro-VMs live inside a project, isolated from resources in your other projects."
---

A project is the root container for your work on Sb0rka. Databases, secrets — including LLM gateway keys — and micro-VMs are created inside a specific project and stay isolated from resources in your other projects. You can create several projects to separate environments, teams, or applications.

## Project fields

| Field                | Type           | Description                                                                                          |
| -------------------- | -------------- | ---------------------------------------------------------------------------------------------------- |
| `public_id`          | hex-string     | Public identifier (10 lowercase hex characters). API paths use this value.                           |
| `id`                 | UUID           | Internal identifier.                                                                                 |
| `owner_subject_id`   | UUID           | Owner: a user or an organization.                                                                    |
| `billing_subject_id` | UUID           | Subject the account limits are counted against. For an organization this is its owner.               |
| `plan_id`            | UUID           | The project's plan.                                                                                  |
| `name`               | string         | Name. Unique together with `owner_subject_id`.                                                       |
| `description`        | string \| null | Description.                                                                                         |
| `is_active`          | boolean        | Whether the project is active.                                                                       |
| `created_at`         | timestamp      | Creation time.                                                                                       |
| `updated_at`         | timestamp      | Last update time.                                                                                    |

## Organization project

An organization can own a project: pass its identifier in `owner_subject_id` when you create the project. Only the organization owner can create it, and `billing_subject_id` is then set to that owner. The organization itself is not a project member.

Access for the rest of the team to this project's resources is configured separately. Add an organization member to the project and assign a role — `owner`, `admin`, `editor`, or `viewer`. That role is how they work with the project's resources. You can add only a user who already belongs to the organization.

`POST /projects/{project_id}/members`

```json
{ "subject_id": "<uuid>", "role": "editor" }
```

## Limits

How many projects you can keep at once is set by the `projects.count` quota on the account plan of `billing_subject_id`: the count includes every project of that subject. The project's own plan (`plan_id`) separately caps resources inside it — `dbis.count`, `secrets.count`, and others. The same resources are also capped by the account quotas `total.dbis.count` and `total.secrets.count` across all projects of that `billing_subject_id`.
