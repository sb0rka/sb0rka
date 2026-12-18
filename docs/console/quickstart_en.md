---
title: "Console"
description: "Sign in to the Sb0rka console, create a project and a database, and get the connection string."
---

Use the Sb0rka console to manage projects and databases in your browser. To connect an application, create a database in a project and copy its connection string.

Open the [Sb0rka console](https://sb0rka.ru/console) and sign in or create an account.

## Getting started

### Create your first project

After you sign in, create a project to hold your databases and other resources.

<img src="../imgs/console-1.png" alt="Creating a project in the console" />

### Create a database

In your project, open the **Databases** tab and create a database. Sb0rka provisions it automatically.

<img src="../imgs/console-2.png" alt="Creating a database in the console" />

### Copy the connection string

Open the database page and click **Copy URI**. Use the connection string in your application or a PostgreSQL client, or store it in an environment variable such as `DATABASE_URL`.

<img src="../imgs/console-3.png" alt="Copying the connection string in the console" />
