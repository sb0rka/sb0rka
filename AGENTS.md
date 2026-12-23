# Sb0rka — инструкции для кодовых агентов

Управляемая инфраструктура для сервисов, данных и AI-агентов. Go-монорепо (`go.work`) + React-консоль.

Карта и потоки — [ARCHITECTURE.md](ARCHITECTURE.md). Сборка/линтер/локальный запуск — [CONTRIBUTING.md](CONTRIBUTING.md). Контракт API — Swagger UI на `/swagger`.

## Карта репозитория

| Путь | Что это | Стек |
| --- | --- | --- |
| `apps/api` | Platform API — ядро | Go, net/http |
| `apps/auth` | Auth API | Go, net/http |
| `apps/console` | веб-консоль | React, Vite, TS |
| `apps/s0c` | CLI | Go, cobra |
| `apps/drones` | фоновые задачи | Go |
| `apps/runners` | автономное управление ресурсами | Go, cobra |
| `apps/proxy-ql-executor` | serverless SQL-исполнитель | Go |
| `packages/contract` | общие DTO (api ↔ s0c) | Go |
| `db/migrations/platform` | миграции БД | SQL (psql) |

## Конвенции

- **Go (`apps/api`)** — строгая слоистость `transport/ → service/ → store/db/ → domain/model/`, зависимости через интерфейсы. Единственная дверь к БД — интерфейс `store/db.Database`. Ошибки — sentinel-значения + `errors.Is` в хендлерах. DTO — в `packages/contract`. Логирование — `log/slog`, без plaintext секретов.
- **React (`apps/console`)** — feature-based (`src/features/<feature>/`), данные через TanStack Query, HTTP через `src/lib/api-client.ts`, тексты через i18next (ru+en).
- **Миграции** — `NNN-name.sql`, psql-переменные `:"DB_API_SCHEMA_NAME"` (схема `api`), обновление `version_platform`. Меняешь схему — правь модели/стор/`contract` и `db/SCHEMA.md`.
- **Эндпоинты** документируются swaggo-аннотациями над хендлером (`swag init`), не markdown.

## Инварианты безопасности

- `proxy-ql-executor`: ноль состояния в глобалах; каждый вызов резолвит URI БД по токену, создаёт и закрывает своё соединение.
- Секреты: Tink AEAD с AAD (`project/secret/version/class`) — AAD при шифровании и расшифровке совпадает. Reveal — с `Cache-Control: no-store`. Plaintext секретов не логировать.
- RBAC — deny-by-default (`authz/`).

## Рабочие правила

- Если пользователь задаёт вопрос, ответь на него. Вноси обсуждаемые изменения только по явной просьбе пользователя.
- **Тесты не писать и не запускать** (на стадии альфа-версии осознанно не пишутся).
- **Docker не запускать** без явного запроса.
- Комментарии — про «почему», не пересказ кода.
- Коммиты — conventional commits; на ветке `main` сначала создавай ветку.
- Полный прод-сценарий локально не поднимается (нет оркестратора) — детали в `CONTRIBUTING.md`.

---

> Блок ниже — инструкции GitNexus, **актуальны только если доступен GitNexus MCP** (инструменты `gitnexus_*`). Без GitNexus игнорируй их.

<!-- gitnexus:start -->
## GitNexus — Code Intelligence

This project is indexed by GitNexus as **sb0rka** (8961 symbols, 24683 relationships, 717 execution flows).

> Index stale? Run `node .gitnexus/run.cjs analyze --index-only`. No `.gitnexus/run.cjs`? Bootstrap with `npx`, `bunx`, or `pnpm dlx`; e.g. `bunx gitnexus@latest analyze` (#1939).
> On query/context/impact/cypher object results, read staleness.status and branch/lastCommit. Re-analyze only for behind or diverged — current is clone HEAD, not main.

### Always Do

- **MUST run impact before code/config/test edits.** Use `impact({target: "symbolName", direction: "upstream"})` or `node .gitnexus/run.cjs impact "symbolName" --direction upstream --repo .`; report callers/processes/risk. Never substitute grep for graph analysis. Docs-only exempt.
- **MUST analyze changes before commit.** Run `detect_changes({scope: "all"})` or `node .gitnexus/run.cjs detect-changes --scope all --repo .`. `partial: true` or `truncated: true` is not a clean check — a zero means unseen, not unaffected; re-run it. For regression review, fetch target branch "main" from its remote; compute its merge base with the reviewed HEAD and pass that SHA to `detect_changes({scope: "compare", base_ref: "<merge-base SHA>"})` or `node .gitnexus/run.cjs detect-changes --scope compare --base-ref "<merge-base SHA>" --repo .`.
- MUST warn on HIGH/CRITICAL `risk` pre-edit; never use `riskSharedAxes` to waive a HIGH/CRITICAL `risk` warning. Compare File/symbol: MCP File omits axes; Graph-RAG expands File.
- **MUST treat `risk: UNKNOWN` as unresolved, not as low.** An empty caller set is not evidence the symbol is unused — it can also mean the callers are not resolvable by the index (plain-object property access, dynamic dispatch, cross-language calls). `impact` pairs `UNKNOWN` with a `riskNote` saying so. Confirm with a text search before treating the symbol as safe to change or delete; do not proceed on the strength of a zero.
- **MUST use `query({search_query: "concept"})` for concepts/flows, `context({name: "symbolName"})` for a named symbol, or `impact` for blast radius, on read-only callers, dependencies, imports, or execution flow.** Graph first; text search only for empty/`UNKNOWN`/literals.
- For security review, `explain({target: "fileOrSymbol"})` lists taint findings (source→sink flows; needs `analyze --pdg`).

### Never Do

- NEVER edit code/config/tests without MCP/CLI impact.
- NEVER ignore HIGH or CRITICAL risk warnings from impact analysis, and never read `UNKNOWN` as an all-clear — it means the walk could not answer, which is the one verdict that requires confirming by other means.
- NEVER rename symbols with find-and-replace — use `rename` with `dry_run: true`, review semantic spans and coverage, then apply with `dry_run: false` and its `plan_token`.
- NEVER commit before MCP/CLI graph change analysis.

### Resources

| Resource | Use for |
| --- | --- |
| `gitnexus://repo/sb0rka/context` | Codebase overview, check index freshness |
| `gitnexus://repo/sb0rka/clusters` | All functional areas |
| `gitnexus://repo/sb0rka/processes` | All execution flows |
| `gitnexus://repo/sb0rka/process/{name}` | Step-by-step execution trace |

### CLI

| Task | Read this skill file |
| --- | --- |
| Understand architecture / "How does X work?" | `.claude/skills/gitnexus-exploring/SKILL.md` |
| Blast radius / "What breaks if I change X?" | `.claude/skills/gitnexus-impact-analysis/SKILL.md` |
| Trace bugs / "Why is X failing?" | `.claude/skills/gitnexus-debugging/SKILL.md` |
| Rename / extract / split / refactor | `.claude/skills/gitnexus-refactoring/SKILL.md` |
| Tools, resources, schema reference | `.claude/skills/gitnexus-guide/SKILL.md` |
| Index, status, clean, wiki CLI commands | `.claude/skills/gitnexus-cli/SKILL.md` |

<!-- gitnexus:end -->
