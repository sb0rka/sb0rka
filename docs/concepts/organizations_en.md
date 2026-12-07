---
title: "Organizations"
description: "Bring your team and its projects together in a Sb0rka organization. Invite teammates and assign them roles."
---

An organization in Sb0rka brings a team and its projects together. When you create an organization, you become its owner. To give a teammate access to a database, secret, or other resource, add them to the [project that contains it](/concepts/projects_en).

## Organization fields

| Field          | Type            | Description                                         |
| -------------- | --------------- | --------------------------------------------------- |
| `id`           | UUID            | Organization ID used in API request URLs.           |
| `name`         | string          | Organization name.                                  |
| `description`  | string \| null  | Organization description.                          |
| `member_count` | integer \| null | Number of members.                                  |
| `created_at`   | timestamp       | Date and time the organization was created.         |
| `updated_at`   | timestamp       | Date and time of the last update.                   |

## Roles

Each organization member has one role.

- **Owner (`owner`)** manages the organization. Only an owner can delete it. Sb0rka bills the owner's account for the organization's projects.
- **Administrator (`admin`)** can update the organization's name and description and manage its membership.
- **Member (`member`)** can view the organization's details and member list.

<Note>

You can't invite someone as an owner. You can't remove the last owner from the organization or change their role.

</Note>

## Invitations

To invite someone, enter the email address or username for their existing Sb0rka account and choose either `admin` or `member` for their role.

An invitation is valid for seven days. The invitee becomes a member once they accept.
