# Архитектура веб-консоли

Внутреннее устройство `apps/console`. Общая картина системы — в [корневом ARCHITECTURE.md](../../ARCHITECTURE.md).

## Стек

React 18 + Vite + TypeScript + Tailwind. UI — Radix + `class-variance-authority`. Данные с сервера — TanStack Query. Роутинг — react-router 7. Локализация — i18next (ru/en).

## Структура

У каждой фичи свой каталог `src/features/<feature>/`. Для новых запросов и при переносе существующих используем следующую структуру.

| Модуль | Ответственность |
| --- | --- |
| `api.ts` | Типизированные HTTP-вызовы через общий клиент |
| `queries.ts` | Фабрики ключей и общие определения запросов через `queryOptions()` |
| `hooks.ts` | React-хуки, условия запуска, зависящие от авторизации, и композиция запросов |
| `mutations.ts` | Хуки мутаций и синхронизация кэша после записи |
| `components/` | Отображение и действия пользователя |

```
src/
├── App.tsx                 маршруты + провайдеры (Query, Auth, Theme, Tooltip, Toast, Confirm)
├── features/
│   ├── auth/               логин/регистрация, AuthProvider, RequireAuth
│   ├── projects/           основной модуль: проекты, БД, секреты, теги,
│   │                       data-explorer, AI-SQL, метрики
│   ├── subscription/       тариф, баланс, квоты, потребление
│   └── user/               профиль
├── components/
│   ├── ui/                 общие примитивы (Radix + cva)
│   └── layout/             каркас (header, sidebar, app-layout)
└── lib/
    ├── api-client.ts       HTTP, отмена запросов и обновление токена
    ├── query-client.ts     конфиг TanStack Query
    ├── query-policy.ts     общие настройки свежести и повторных попыток
    ├── auth-store.ts        токен в localStorage + авто-refresh
    └── i18n.ts             i18next
```

## Маршруты и страницы

Из `src/App.tsx`. Публичные — `/login`, `/register`. Остальное под `RequireAuth` → `AppLayout`:

| Путь | Страница | Назначение |
| --- | --- | --- |
| `/projects` | `ProjectsPage` | список проектов |
| `/projects/:id` | `ProjectDetailPage` | вкладки: overview / databases / secrets / settings / metrics |
| `/projects/:id/data-explorer` | `DataExplorerPage` | интерактивный SQL + AI-ассистент |
| `/projects/:id/databases/:resourceId` | `DatabaseDetailPage` | схема БД (таблицы/колонки) |
| `/projects/:id/databases/:resourceId/query` | `DatabaseQueryPage` | SQL-терминал с выполнением |
| `/projects/:id/metrics/:metric` | `MetricDetailPage` | график метрики |
| `/subscription` | `SubscriptionPage` | подписка |
| `/profile` | `ProfilePage` | профиль |
| `*` | → `/projects` | редирект |

## Поток данных

```mermaid
flowchart LR
    comp[Компонент страницы] --> hook[hooks.ts]
    hook --> query[queries.ts]
    query --> api[api.ts]
    comp --> mutation[mutations.ts]
    mutation --> api
    mutation --> query
    comp --> chat[use-ai-query-chat.ts]
    chat --> api
    api --> client[lib/api-client.ts]
    client -->|auth| AUTH[(auth-сервис)]
    client -->|resource| API[(Platform API)]
    client -->|queryRunner| PROXY[(proxy-ql-executor)]
    api -.LLM напрямую из браузера.-> LLM[(OpenAI-совместимый API)]
    client --> store[auth-store: токен + refresh]
```

Компоненты получают серверные данные через хуки TanStack Query. Хуки используют определения запросов фичи, а её API-функции вызывают общий HTTP-клиент. LLM-вызовы из `api.ts` идут из браузера напрямую к стороннему OpenAI-совместимому API.

## Слой данных (`src/lib`)

- **`api-client.ts`** — весь HTTP. Знает базовые URL (env `VITE_*`) для Auth, Platform API и выполнения SQL. При 401 делает одну попытку восстановить сессию и повторяет запрос, только если сессия сохранилась.
- **`auth-store.ts`** — хранит access-токен в `localStorage`, синхронизирует его через события `storage` и планирует обновление за 30 секунд до `exp`. Выход и смена сессии сбрасывают состояние аутентификации и кэш запросов. Обычное обновление токена не меняет поколение сессии. При замене сессии в другой вкладке открытые страницы перезагружаются, даже если пользователь тот же.
- **`auth-coordinator.ts`** — сериализует обновление токена, вход, выход, смену пароля и деактивацию аккаунта через общий Web Lock. После получения блокировки перечитывает токен. Ключ идемпотентности сохраняется до запроса и повторно используется при ошибках сети, тайм-аутах и ответах 408, 429 или 5xx. Тайм-аут обновления составляет 15 секунд. Автоматические повторы используют задержки и событие `online` в течение первых четырёх минут.
- Гарантия сериализации действует для вкладок одного origin, которые поддерживают Web Locks и уже загрузили новую версию консоли. Старые вкладки нужно перезагрузить. Без Web Locks синхронизация остаётся, но возможны параллельные запросы. После длительного отключения сети или приостановки вкладки серверное окно повтора в пять минут может истечь, и пользователю потребуется войти заново.
- **`query-client.ts`** — один экземпляр `QueryClient`, который применяет настройки из `query-policy.ts`. Автоматические повторы мутаций отключены.
- **`query-policy.ts`** — общие пресеты жизненного цикла кэша: `defaultQueryPolicy` (свежесть 5 минут, без обновления при возврате фокуса), `liveQueryPolicy` / `membershipQueryPolicy` (устаревают сразу, обновляются при возврате фокуса), `staticQueryPolicy` (`staleTime: Infinity`, без обновления при возврате фокуса) и `ephemeralQueryPolicy` (`staleTime: 0`, `gcTime: 0`, `retry: false`). Клиент повторяет запрос один раз только при ошибке HTTP 5xx или сетевом `TypeError` из `fetch()`. Отмена, HTTP 4xx, ошибки валидации/парсинга и тайм-ауты исключены из повторов. Явные настройки запроса, такие как `retry: false`, имеют приоритет.

## Запросы и кэш

- Ключи принадлежат фиче и возвращаются как readonly-кортежи. Включай в ключ параметры, от которых зависит результат, используя идентификаторы и версии вместо секретных значений.
- Используй одну фабрику `queryOptions()` в `useQuery`, `useQueries` и императивных вызовах вроде `fetchQuery`. Тип результата выводится из API-функции. Пример находится в [запросах участников проектов](src/features/projects/queries.ts).
- Передавай `signal` из `queryFn` через API-функцию в `apiRequest` или `apiRequestText`. Сигнал действует на исходный запрос и повтор после обновления токена. Отмена запроса оставляет общее обновление токена доступным для остальных запросов.
- Запросы читают данные. Мутации используют те же фабрики ключей для записи в кэш и инвалидации. Используй `exact: true` для отдельной записи и совпадение по префиксу для всего поддерева. Хуки смены роли, удаления участника и предоставления доступа обновляют список участников конкретного проекта.
- При миграции запросов с данными пользователя учитывай смену учётной записи и проверяй актуальность сессии перед отложенными записями в кэш. Значения секретов и строки подключения держи вне общего кэша и очищай после использования.

## AI-генерация SQL (главная фича)

Ассистент, превращающий запрос на естественном языке в SQL, проверяющий и объясняющий его. Логика — `features/projects/use-ai-query-chat.ts` (~830 строк), LLM-вызовы — `features/projects/api.ts`.

**Ключевое:** запросы к модели идут **из браузера напрямую** к OpenAI-совместимому API. URL и ключ берутся из секретов проекта `LLM_BASE_URL` и `LLM_API_KEY` (если ключ пуст — ошибка «Secret LLM_API_KEY is empty»). Стриминг — через `POST {LLM_BASE_URL}/responses` (SSE), fallback — `/chat/completions`.

### Уровни reasoning

`resolveReasoningPolicy` задаёт глубину проверок (`maxCorrectnessPasses` — сколько проходов проверки корректности, `runFurtherSteps` — запускать ли оптимизацию):

| Уровень | Проверок корректности | Оптимизация | Поведение |
| --- | --- | --- | --- |
| `low` | 0 | нет | генерация → объяснение |
| `medium` | 2 | нет | генерация → до 2× (проверка корректности → fix) → объяснение |
| `high` | 3 | да | генерация → до 3× проверка → проверка оптимальности → выбор лучшего → объяснение |

### Поток при отправке промпта (генерация)

1. **Генерация** — `generateSqlWithOpenAiStream` → текущий SQL.
2. **Корректность** (если проходов > 0): в цикле `reviewSqlCorrectness` — статус `correct` (выход) или `rewrite` (берём новый SQL, повторяем до лимита).
3. **Оптимальность** (только `high`): `reviewSqlOptimality` → если `alternative`, то `resolveOptimalSql` выбирает финальный между корректным и альтернативным.
4. **Объяснение** — `explainSqlWithOpenAiStream` с финальным SQL и выбранным стилем (`none`/`detailed`/`short`/`haiku`, см. `explain-styles.ts`).

Исправление ошибок (когда запрос упал) — отдельный двухфазный поток `fixSqlWithOpenAiStream`: сначала диагноз (explanation), затем исправленный SQL (`onSqlPhaseStart` разделяет фазы).

### Типы сообщений чата

Пользовательские: `UserTextMessage` (текст промпта), `UserFixMessage` (SQL + текст ошибки). Ассистента: `SqlMessage` (готовый SQL), `ExplanationMessage` (объяснение + стиль), `FixMessage` (диагноз + исправленный SQL), `ThinkingMessage` (reasoning, сворачиваемый), `ErrorMessage`.

### Выполнение SQL

Готовый SQL выполняется не через api, а через **proxy-ql-executor**: `runDatabaseQuery({project_id, database_id, query})` → `POST {VITE_QUERY_RUNNER_BASE_URL}/query` → `{columns, rows, duration_ms, row_count, truncated}`. Схема БД для подсказок ассистенту подтягивается тем же путём (`fetchQueryRunnerSchema` — интроспекция information_schema).

## Конвенции

- Любой пользовательский текст — через i18next (`src/lib/i18n.ts`), ru и en сразу. Без захардкоженных строк в JSX.
- Данные с сервера — только через TanStack Query (`hooks.ts`), не голый `fetch` в компонентах.
- HTTP — через `api-client.ts`, без дублирования базовых адресов.
- Ответы внешних API (особенно LLM) проверяй структурно, не парси как `Record<string,unknown>` вслепую.

> Технический долг (см. план улучшений): `api.ts` (~1570 строк) и `use-ai-query-chat.ts` (~830) разрослись — кандидаты на разбиение; большие компоненты `detail-timeseries-chart.tsx` (~660), `database-detail-page.tsx` (~780).
