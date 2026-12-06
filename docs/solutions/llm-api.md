---
title: "LLM API Gateway"
description: "Единый OpenAI-совместимый API к моделям разных провайдеров. Sb0rka маршрутизирует запрос, предоставляя доступ через API-ключ проекта, разрешенному списку моделей."
---

LLM API Gateway — единая точка доступа к моделям разных провайдеров. Клиент обращается к одному API в формате OpenAI, шлюз направляет запрос провайдеру выбранной модели.

## URL

Адрес шлюза отдает публичный метод:

`GET /llm/gateway`

```json
{ "base_url": "https://<хост-шлюза>/v1" }
```

Вызов модели осуществляется по адресу `POST {base_url}/chat/completions`. В поле `model` передают `slug` из каталога моделей. Ключ указывается в заголовке `Authorization: Bearer`.

```bash
curl "$BASE_URL/chat/completions" \
  -H "Authorization: Bearer $SB0RKA_LLM_KEY" \
  -H "Content-Type: application/json" \
  -d '{"model":"<slug>","messages":[{"role":"user","content":"На связи."}]}'
```

## Каталог моделей

`GET /llm/models` возвращает список активнх моделей, их конфигурацию и стоимость. Для привязки к ключу необходим `id` (UUID), в запросе к шлюзу — `slug`.

## API-ключ

Ключ API LLM — секрет проекта с `purpose` = `llm_key`. Как его выпустить, сменить версию и раскрыть, описано в [секретах](/solutions/secrets). Для использования в запросах к API LLM — секрет используется как Bearer-токен при доступе к шлюзу.

## Доступ к моделям

У каждого ключа задается свой список моделей и ключ позволяет взаимодействовать только с моделями из этого списка.

Получить текущий список моделей ключа:

`GET /projects/{project_id}/resources/{resource_id}/secret/models`

Замена списка целиком. В `models` — UUID из поля `id` каталога:

`PATCH /projects/{project_id}/resources/{resource_id}/secret/models`

```json
{ "models": ["<uuid>", "<uuid>"] }
```

`{resource_id}` — `public_id` секрета-ключа.
