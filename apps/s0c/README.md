# s0c

`s0c` — CLI-инструмент для работы платформой Sb0rka.

Русский | [English](README_EN.md)

**Note: Авторизация на данный момент работает до перезапуска CLI. Ожидается в будущем миграция на сервисные аккаунты.**

## Быстрый старт

```bash
# Собрать локально:
go build -o s0c .

# Войти используя username/email и пароль:
./s0c login
```

- Состояние авторизации сохраняется в `~/.s0c/credentials.json`.
- Настройки по умолчанию сохраняются в `~/.s0c/config.json`.

## Команды

Команды берут значение проекта из `--project-id`, если флаг указан, иначе из `~/.s0c/config.json`. Значения по умолчанию задаются командой `s0c config set -p <project_id> [-d <database_id>] [-o <organization_id>]`. Команды организации берут `--id`, если он указан, иначе сохранённую организацию.

- `s0c plan` — показать текущий тарифный план пользователя
- `s0c projects list` — вывести список проектов
- `s0c projects get --id <project_id>` — получить проект по публичному ID
- `s0c projects create --name <name> [--description <description>] [--organization-id <organization_id>]` — создать проект (для проекта организации требуется роль владельца)
- `s0c dbis list` — вывести список баз данных
- `s0c dbis uri` — вернуть URI подключения к базе данных
- `s0c dbis create --name <name> [--description <description>]` — создать базу данных в проекте
- `s0c psql` — открыть полноценную локальную интерактивную сессию `psql`, используя данные подключения sb0rka. Требует заранее заданных проекта и базы по умолчанию.
- `s0c orgs list` — вывести список организаций
- `s0c orgs members list [--id <organization_id>]` — вывести список участников организации
- `s0c secrets list` — вывести список секретов проекта
- `s0c secrets get --id <secret_id>` — показать метаданные секрета
- `s0c secrets create --name <name>` — создать секрет со значением из stdin
- `s0c secrets update --id <secret_id> --description <description>` — изменить описание секрета
- `s0c secrets reveal --id <secret_id> [--version <number>]` — вывести значение секрета в stdout (по умолчанию используется текущая версия)
- `s0c secrets delete --id <secret_id>` — удалить секрет
- `s0c secrets versions list --id <secret_id>` — вывести список версий секрета
- `s0c secrets versions create --id <secret_id>` — создать версию секрета со значением из stdin
- `s0c secrets versions disable --id <secret_id> --version <number>` — отключить предыдущую версию секрета
- `s0c llm models list` — вывести список доступных моделей и их цены
- `s0c llm gateway get` — показать базовый URL шлюза LLM
- `s0c llm gateway ping` — проверить доступность шлюза LLM
- `s0c llm keys create --name <name>` — создать LLM-ключ проекта
- `s0c llm keys rotate --id <secret_id>` — выпустить новую версию LLM-ключа и отключить предыдущую
- `s0c llm keys models list --id <secret_id>` — вывести модели, привязанные к ключу
- `s0c llm keys models set --id <secret_id> --model-ids "uuid1,uuid2"` — заменить список привязанных моделей

## Поведение, предсказуемое для AI-агентов

- при ошибке команда завершается с ненулевым кодом
- при HTTP 4xx CLI выводит JSON сервера в `stdout`; для текстового ответа выводит объект с полями `status` и `error`. Код выхода — 1. Ошибки соединения, HTTP 5xx и локальные ошибки идут в `stderr`
- JSON-ответы API печатаются в `stdout` — по умолчанию в одну строку, а с `--pretty` в читаемом формате
- команда `s0c dbis uri` выводит в `stdout` только URI подключения
