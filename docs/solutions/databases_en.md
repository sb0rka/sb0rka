---
title: "Managed PostgreSQL"
description: "Sb0rka provisions dedicated PostgreSQL instances in your projects. Each database gets its own hostname, automatically generated credentials, and a ready-to-use connection string."
---

To create a database, give it a name. Sb0rka provisions and manages a dedicated PostgreSQL instance in your project's isolated environment. Your service can use the connection string right away.

## Database fields

| Field         | Type           | Description                                                                        |
| ------------- | -------------- | ---------------------------------------------------------------------------------- |
| `public_id`   | hex-string     | Public database ID used in API request URLs (12 lowercase hexadecimal characters). |
| `name`        | string         | Database name.                                                                     |
| `description` | string \| null | Optional database description.                                                     |

## Credentials

Sb0rka sets up the credentials when you create a database.

1. Generates a random alphanumeric password.
2. Encrypts it and stores it as a secret named `DATABASE_<public_id>_PASSWORD`.
3. Adds the `db_secret` tag with the value `<database_public_id>_<secret_public_id>` to both the database and the secret so the UI can link them.

Each database has one secret that holds its password.

## Connection string

The API returns a ready-to-use connection string in URI format.

```
postgresql://<username>:<password>@<unique_host>:5432/<database_name>?sslmode=require&sslnegotiation=direct
```

Sb0rka fills in the password from the linked secret automatically.

## Database limits

Your plan's `db_limit` sets the total number of databases you can have across all your projects. Once you reach the limit, attempts to create a database fail. To create another, stop an existing database or switch to a plan with a higher limit.
