---
title: "Organizations"
description: "Organizations in Sb0rka bring teams and their projects together. You can invite teammates and assign them roles."
---

An organization in Sb0rka brings a team and its projects together. Whoever creates the organization becomes its owner. To give a teammate access to databases, secrets, or other resources, add them to the [project that contains those resources](/concepts/projects_en).

## Organization fields

| Field          | Type            | Description                                         |
| -------------- | --------------- | --------------------------------------------------- |
| `id`           | UUID            | Organization identifier used in API request URLs.    |
| `name`         | string          | Organization name.                                  |
| `description`  | string \| null  | Organization description.                           |
| `member_count` | integer \| null | Number of members.                                  |
| `created_at`   | timestamp       | Date and time the organization was created.         |
| `updated_at`   | timestamp       | Date and time of the most recent update.            |

## Roles

Each organization member has one role.

- **Owner (`owner`)** manages the organization and is the only one who can delete it. The owner's account is the billing account for the organization's projects.
- **Administrator (`admin`)** can update the organization's name and description and manage its membership.
- **Member (`member`)** can view the organization's details and member list.

<Note>

You can't assign the owner role through an invitation. You can't remove the last owner from the organization or change their role.

</Note>

## Invitations

The person you invite must already have a Sb0rka account. Enter their email address or username and choose the `admin` or `member` role.

An invitation is valid for seven days. The user joins the organization when they accept it.
