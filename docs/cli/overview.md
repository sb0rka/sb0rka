---
title: "s0c CLI"
description: "Выпустите ключ для LLM API Gateway через s0c, выберите доступные модели и отправьте первый запрос к шлюзу."
---

`s0c` — официальный интерфейс командной строки Sb0rka. С его помощью можно управлять инфраструктурой проекта, выпустить API-ключ для [LLM API Gateway](/solutions/llm-api) и выполнять множество других действий из терминала.

## Быстрый старт

<Steps>

<Step title="Установка">

```bash
curl -fsSL https://raw.githubusercontent.com/sb0rka/install/main/s0c/install.sh | bash
```

Если у вас установлен Go, можно выполнить `go install github.com/sb0rka/sb0rka/apps/s0c@latest`. Готовый исполняемый файл также доступен в разделе [Releases на GitHub](https://github.com/sb0rka/sb0rka/releases).

</Step>

<Step title="Вход и выбор проекта">

Выполните `s0c login` и введите имя пользователя или адрес электронной почты и пароль. Найдите существующий проект командой `s0c projects list` или создайте новый командой `s0c projects create --name example`.

Сохраните `public_id` проекта из ответа командой `s0c config set --project-id '<public_id проекта>'`. При необходимости в командах для проекта можно указать другой `--project-id`.

</Step>

<Step title="Выпуск ключа">

```bash
s0c llm keys create --name example-llm
```

Sb0rka сгенерирует ключ и сохранит его как секрет проекта с назначением `llm_key`. Запишите `public_id` из ответа. Он понадобится для настройки моделей и получения значения ключа.

</Step>

<Step title="Доступ к модели">

Откройте каталог командой `s0c llm models list --pretty`. У выбранной модели возьмите `id` (UUID) для настройки ключа и `slug` для запроса к шлюзу.

```bash
KEY_ID='<public_id секрета>'
s0c llm keys models set --id "$KEY_ID" --model-ids '<id модели>'
```

Команда заменяет весь список разрешённых моделей. Чтобы открыть доступ к нескольким моделям, передайте их UUID через запятую. Проверить список можно командой `s0c llm keys models list --id "$KEY_ID"`.

</Step>

<Step title="Первый запрос к шлюзу">

Выполните `s0c llm gateway get` и возьмите `base_url` из ответа. Этот адрес уже включает `/v1`. Подставьте его и `slug` модели в пример. Значение ключа из `s0c secrets reveal` сохраняется в переменной `SB0RKA_LLM_KEY` без вывода на экран.

```bash
BASE_URL='<base_url из ответа>'
SB0RKA_LLM_KEY="$(s0c secrets reveal --id "$KEY_ID")" &&
curl -sS "$BASE_URL/chat/completions" \
  -H "Authorization: Bearer $SB0RKA_LLM_KEY" \
  -H 'Content-Type: application/json' \
  --data '{"model":"<slug модели>","messages":[{"role":"user","content":"Привет!"}]}'
```

</Step>

</Steps>

## Другие команды

- **Ключи LLM.** `s0c llm keys rotate --id "$KEY_ID"` выпускает новую версию ключа. Получите её значение командой `s0c secrets reveal --id "$KEY_ID"`.
- **Секреты.** `s0c secrets list` показывает секреты проекта. При создании обычного секрета или его новой версии команды `s0c secrets create` и `s0c secrets versions create` читают значение из стандартного ввода. В группе `s0c secrets versions` можно посмотреть список версий или отключить версию.
- **Организации.** `s0c orgs list` показывает ваши организации, а `s0c orgs members list --id '<UUID организации>'` — участников выбранной организации. Чтобы создать проект организации, её владелец может передать `id` из списка организаций через `--organization-id` в команде `s0c projects create`.
- **Базы данных.** `s0c dbis list` показывает базы проекта, `s0c dbis create` создаёт базу, а `s0c dbis uri` возвращает строку подключения.

## Скрипты и ИИ-агенты

- По умолчанию `s0c` выводит ответы API в stdout в виде JSON в одну строку. Флаг `--pretty` включает многострочный вывод с отступами.
- Для ответов HTTP 4xx `s0c` выводит в stdout JSON с сервера. Если сервер вернул текст, `s0c` формирует объект с полями `status` и `error`. Локальные ошибки, ошибки сети и ответы HTTP 5xx выводятся в stderr.
- При ошибке команда возвращает ненулевой код завершения, который может проверить скрипт или агент.
