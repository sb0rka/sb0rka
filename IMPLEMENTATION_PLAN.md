# Console TanStack Query Integration — Implementation Plan

> **Branch** `frontend-queries-improvements` · **Scope** `apps/console` · **Reviewed against** TanStack Query 5.101.1
>
> **Next** Complete human runtime verification for Step 4. Step 2 is next in the implementation order.
>
> **Delivery order** 1 ✅ → **4a–4d implemented and statically reviewed** → 2 → 3 → 5 → 6 → 7

---

## 1. Objective & Target Requirements

Bring the entire `apps/console` frontend into full compliance with the TanStack Query v5 architecture, security invariants, and caching rules established in `apps/console/ARCHITECTURE.md`, `.cursor/rules/console.mdc`, and `.cursor/rules/security.mdc` (initiated in commits `9b653b1` and `74b2e9a`).

### Core Rules Every Query & Mutation Must Follow

1. **Feature Module Split (`src/features/<feature>/`)**
   - `api.ts` owns typed HTTP functions using `apiRequest` / `apiRequestText` from `src/lib/api-client.ts`. Validate external payloads and keep direct browser-to-LLM transport in the API layer.
   - `queries.ts` owns readonly key factories and shared `queryOptions()` / `infiniteQueryOptions()` definitions.
   - `hooks.ts` composes queries and applies authentication, feature flags and consumer-specific conditions.
   - `mutations.ts` owns cache-safe writes and synchronization. Dedicated local hooks handle credentials under Rule 7 and may synchronize only safe metadata.
   - Components render data and handle user actions. Keep keys and request orchestration out of presentation code. Preserve the verification dialog’s synchronous guard and the local reveal lifecycle in quick-start.

2. **Query Key Factories**
   - Owned by the feature in `queries.ts`, structured hierarchically from root to leaf (`all` → `detail(id)` → `members(id)`), returned as `readonly` tuples (`as const`).
   - Include every parameter that affects the response using **IDs and version numbers** — **never secret plaintext values**.
   - Sort array parameters (e.g., `resourceIds`) before placing them into keys so key identity is deterministic.

3. **Shared `queryOptions()` Factories & Type Inference**
   - Define each query once via `queryOptions({...})` or `infiniteQueryOptions({...})` and reuse it across `useQuery`, `useQueries`, and imperative `queryClient.fetchQuery` calls.
   - Let TypeScript infer data types from `api.ts` return types instead of manual `useQuery<ResponseType>(...)` annotations.
   - Canonical reference: `apps/console/src/features/projects/queries.ts` (`projectKeys`, `projectMembersOptions`).

4. **Shared Freshness & Retry Policies (`src/lib/query-policy.ts`)**
   - Single `QueryClient` in `src/lib/query-client.ts` backed by `src/lib/query-policy.ts`.
   - Use named presets (`defaultQueryPolicy`, `liveQueryPolicy`, `membershipQueryPolicy`, `staticQueryPolicy`, `ephemeralQueryPolicy`) instead of ad-hoc `refetchOnWindowFocus: "always"` / `refetchOnMount: "always"` overrides.
   - `mutations.retry: 0` applies globally. `retryQuery` retries at most once, strictly on `HTTP 5xx` (`ApiError.status >= 500`) or WHATWG `fetch()` network `TypeError`.

5. **`AbortSignal` Propagation**
   - Destructure `{ signal }` in every `queryFn` and pass `signal?: AbortSignal` through `api.ts` into `apiRequest` / `apiRequestText` so cancellation or removal of the last observer can abort transport and post-401 retries without cancelling shared token refresh. Propagate aborts through composed reads without converting them to empty data or failed health checks.

6. **Read Purity, Mutation Sync & Invalidation Precision**
   - A `queryFn` may read server state only. Keep writes, reveals, storage changes and cache synchronization outside it. The only allowed POST reads are the fixed Data Explorer health check (`SELECT 1;`) and schema introspection over `POST /query`. User-entered SQL remains an explicit action.
   - Use feature key factories everywhere. For a single list or record, match cancellation and invalidation with `exact: true`. Use a prefix only for an intentional subtree operation. Await targeted `cancelQueries` before optimistic or manual writes, including rollback. Check session ownership again after awaiting.
   - **Before deletion** identify every observer, including layouts, navigation and list-derived child queries. Use a feature-owned delete `mutationKey` with the entity type and ID, or select the ID from variables where it is chosen at submit time. Expose pending IDs via `useMutationState` as in `useProjectsWithPendingMemberChanges`. Gate every affected read and cancel in-flight requests.
   - **On success** keep the ID excluded until navigation or close has committed and surviving lists no longer include the deleted ID. Use a short-lived guard owned above the affected views if pending status ends sooner. A mutation notification alone does not mean observers have rendered their disabled state. Await cancellation and remove entries when observers are disabled or unmounted. Refresh surviving lists exactly. Release the guard after reconciliation or session change. Never use cached `success` records as a persistent disabled flag.
   - **On failure** keep detail data, roll back optimistic changes, restore observers and resume interrupted reads. Never evict in a shared `onSettled`.

7. **Session Isolation & Secret Hygiene**
   - `apiRequest` and `apiRequestText` check the session before returning. Avoid repeating that check for an immediate result. Capture `getAuthGeneration()` before multi-step work and check it before publishing deferred writes after further awaits, callbacks or direct external calls. Check user, project, resource and version identity independently. Login establishes a new generation, so verify the resulting session before publishing its user.
   - **No plaintext credentials in either `QueryCache` or `MutationCache`, even while active.** Cover keys, variables, results, errors, metadata, optimistic context and retained callbacks. This includes passwords, full connection URIs, revealed secret values, API keys and the revealed `LLM_BASE_URL`. Never log them.
   - Use local state or refs and direct typed API calls for sensitive operations. Abort obsolete reads, ignore late results and clear local values on hide, identity or version change, session change, disable and unmount. Keep one-off copy values local to the action. Only safe metadata may enter `QueryClient`.
   - `gcTime: 0` schedules cleanup after observers detach. Mutation `reset()` detaches an observer. Neither prevents storage. Reserve `ephemeralQueryPolicy` for cache-safe short-lived reads.

---

## 2. Audit Findings Reference (`TQ-01` – `TQ-09`)

- **`TQ-01` (High · Security)**: Plaintext credentials stored in `QueryClient`:
  - `useDatabaseUri` (`src/features/projects/hooks.ts:288-300`, eagerly enabled in `src/features/projects/database-detail-page.tsx:262-266`) caches full PostgreSQL URIs (with username & password) for 5m.
  - `aiConfigQuery` in both `src/features/projects/data-explorer-page.tsx:133-162` and `src/features/projects/mobile-data-explorer-page.tsx:215-244` reveals `LLM_BASE_URL` and `LLM_API_KEY` inside `useQuery` with `staleTime: 30m` under two separate keys that omit `current_version_no` (keeping plaintext in cache and serving rotated keys for 30m).
  - Both model discovery keys include the revealed base URL. Mutation state can retain passwords (`useLogin`, `useSignup`, `useChangePassword`), `secret_value` (`useCreateSecret`, `useUpdateSecretValue`) and plaintext reveal responses (`useRevealSecretValue`, `useRevealSecretVersionValue`).
  - Dead `useSecretValue` (`src/features/projects/hooks.ts:753-766`) caches `RevealSecretValueResponse` and calls `invalidateQueries` inside `queryFn`.
- **`TQ-02` (High · Performance/Polling)**:
  - `useDatabaseStatusToasts` (`src/features/projects/hooks.ts:201-214`) and `DatabasesTab` (`src/features/projects/components/databases-tab.tsx:66-79`) set `if (!row) return 3000` in `refetchInterval`, causing an **infinite 3-second polling loop** whenever `getDatabase` errors (`data === undefined`).
  - `DatabasesTab` duplicates `databaseDetailsQueries` inline without `databasesEnabled && isAuthenticated`, and `useDatabaseStatusToasts` puts the unstable `useQueries` array into `useEffect` deps (`hooks.ts:240`).
  - `DatabasesTab` runs its hooks above `TabsContent`. Both `AppLayout` and `MobileRootNav` subscribe independently to projects, databases and secrets. An inactive panel can still have active observers.
  - `ProjectDetailPage` (`src/features/projects/project-detail-page.tsx:47-55, 95`) eagerly fires `useProject`, `useDatabases` (5s poll during transitions), `useSecrets`, `useResources`, `useProjectMetricsTimeseries` (`5 * N` requests), and `useDatabaseStatusToasts` (`N` 3s polls) regardless of active tab.
- **`TQ-03` (High · Architecture)**:
  - `useAccountEntry` (`src/features/quick-start/use-account-entry.ts:20-52`) executes `POST /account/initialize`, `localStorage` mutations, `invalidateQueries`, and `setQueryData` inside a `useQuery`'s `queryFn`, and `verified()` mutates cache without checking `getAuthGeneration()`.
- **`TQ-04` (Medium · Resilience)**:
  - Most reads drop `AbortSignal`. Use `projectMembersOptions` as the reference for forwarding cancellation through the API layer.
- **`TQ-05` (Medium · Cache Invalidation)**:
  - `useDeleteOrganization` (`src/features/organizations/hooks.ts:85-105`) invalidates `organizationKeys.detail(id)` after `DELETE`, risking a `404` GET while the detail page remains mounted.
  - `useDeactivateProject` (`src/features/projects/hooks.ts:596`) invalidates prefix `["projects"]` instead of removing `["projects", projectId]` and invalidating `exact: true` on the list.
  - `useCreateSecret` (`src/features/projects/hooks.ts:647`) omits `exact: true` on `secretsKey`, invalidating all `N` cached secret detail & `models` queries.
  - `useDeleteSecret` (`src/features/projects/hooks.ts:746-747`) uses `exact: true` on the list without calling `removeQueries` on the deleted secret's detail/models keys.
  - `useCreateDatabase` (`hooks.ts:248-251`) omits invalidating `secrets` (DB creation provisions a password secret), `dataExplorer`, and `subscription` project quotas/usage; `useDeactivateResource` (`hooks.ts:455-462`) omits `dataExplorer` and `observability`; `useAcceptOrganizationInvitation` (`organizations/hooks.ts:124-126`) omits `projectKeys.all`.
- **`TQ-06` (Medium · Waterfalls & Fragmented Cache)**:
  - `getResourceMetricTimeseries(..., "db_size_rate")` is fetched under 3 incompatible cache keys (`useProjectMetricsTimeseries`, `useProjectMetricTimeseries`, `DatabasesTab`); `resourceIds` in keys are unsorted; `catch { return null }` (`hooks.ts:959, 1011`, `databases-tab.tsx:98`) caches 5xx failures as empty 0-point series for 5m with `isError === false`.
  - `useDataExplorerSchema` (`hooks.ts:368-391`) and `useDataExplorerDatabaseHealth` (`hooks.ts:401-432`) re-fetch `listDatabases` inside `queryFn`, and `useDataExplorerSchema` introspects database schemas sequentially in a `for ... of` loop.
- **`TQ-07` (Medium · Module Structure & Dead Code)**:
  - Query definitions and mutations are scattered across features. `activeModelsQuery` lives in `projects/api.ts`. Gateway and user keys are repeated inline. `useProjectTableCount` and `useProjectLlmKeys` have no callers.
- **`TQ-08` (Low · Retry & v5 Status Semantics)**:
  - `retryQuery` previously retried client validation/parse `Error`s (fixed in Step 1).
  - `ProjectDetailPage` (`project-detail-page.tsx:184-198`) checks `isLoading` then `!project` without `isError`, rendering `"Project not found"` on `500` errors or disabled states.
  - `useProjectsQuotaOverview` (`subscription/hooks.ts:217`) checks `isPending` instead of `isLoading` on queries that can be `enabled: false`.
  - `useOrganizationInvitations` (`organizations/hooks.ts:60`) and `useCurrentOrganizationInvitation` (`line 70`) omit `enabled: Boolean(id)` and `isAuthenticated`.

### TQ-09 — SQL retention and session isolation (separate security workstream)

Step 4 covers deliberate credential handling. Arbitrary SQL, result rows and chat can also contain credentials. Their retention is an unresolved risk outside Step 4. Do not claim that completing Step 4 removes all sensitive user content from the console.

| Location under `src/features/projects/` | Current exposure |
| --- | --- |
| `mobile-data-explorer-storage.ts` | SQL, results, messages and drafts persist in `localStorage` under project and database IDs without a user ID. |
| `sql-explorer-history-storage.ts` | IndexedDB history and bookmarks also use project and database IDs. |
| `hooks.ts` (`useRunDatabaseQuery`) | `MutationCache` can retain submitted SQL and returned rows. Clearing the client on logout does not clear browser storage. |

Define retention and user isolation separately for each store. Decide what survives logout, how to handle unowned legacy entries and how to preserve intentional bookmarks. Address session switches, late writes and access by a second account on the same device. Evaluate keeping arbitrary SQL and results outside mutation state while preserving Step 5 health and schema synchronization. No storage migration, deletion or retention policy change is authorized by this plan.

---

## 3. Current Progress & Modified Files

### Completed
- **[x] Step 1 — Core Query Policy & Retry Semantics** (committed in `1f5ef3d` and reviewed):
  - `apps/console/src/lib/query-policy.ts`:
    - Switched `ApiError` import from `./api-client` to `./api-error` (eliminating module-load `localStorage` / `window` side effects from `auth-store`).
    - Defined `defaultQueryPolicy`, `liveQueryPolicy` (`staleTime: 0, refetchOnWindowFocus: true`), `membershipQueryPolicy` (aliased to `liveQueryPolicy`), `staticQueryPolicy` (`staleTime: Infinity, refetchOnWindowFocus: false`), and `ephemeralQueryPolicy` (`staleTime: 0, gcTime: 0, retry: false`) with `as const`.
    - Tightened `retryQuery` to retry at most once only on `ApiError` (`status >= 500`) or `TypeError` (`name !== "AbortError"`).
  - `apps/console/ARCHITECTURE.md`:
    - Updated the `query-policy.ts` bullet (line 86) to match the exported presets and retry rules.

### Step 4 implementation and verification

| Unit | Implementation | Static review | Human runtime verification |
| --- | --- | --- | --- |
| 4a — Secrets, quick-start and clipboard | Complete | Complete | Outstanding |
| 4b — Database credentials | Complete | Complete | Outstanding |
| 4c — Data Explorer model discovery | Complete | Complete | Outstanding |
| 4d — Authentication and password changes | Complete | Complete | Outstanding |

The Step 4 review fixes reject ambiguous AI secret names before revealing credentials and refresh metadata on manual retry. Credential consumers clear local values on metadata 401, 403 or 404 responses. Access is restored by a successful fetch. Active secret details use the live freshness policy. Accepted logins finish synchronizing the current user independently of the form, and callbacks and redirects still belong to the originating route.

Targeted ESLint reports zero errors and four existing warnings. TypeScript reports the existing `AlphaToastProps.detailsLabel` dependency mismatch in `app-layout.tsx:66` as its only error. The whitespace check passed.

### Pending in delivery order

Keep each step independently reviewable. Record human runtime verification in the relevant PR using the checklist below.

- **[ ] Step 2** — Leaf & Identity Features: `system`, `integrations`, `user`, `auth`
- **[ ] Step 3** — `organizations` & `subscription` (`queries.ts` + `mutations.ts` + `AbortSignal` + invalidations)
- **[ ] Step 5** — `projects` Core Refactor (`api.ts` `AbortSignal` + `queries.ts` + `mutations.ts`)
- **[ ] Step 6** — `projects` Fan-Out, Polling, Tab Scoping & Component Cleanup
- **[ ] Step 7** — `quick-start` Orchestration, Reveal Cleanup & Final Verification

---

## 4. Key Architectural Decisions & Reasoning

1. **Security first**
   - Step 4 depends only on Step 1. Resolve credential exposure before standardizing auth and project hooks. Introduce the few shared metadata keys needed for safe writes in Step 4, then extend those factories in Steps 2 and 5.
2. **Per-database Data Explorer reads**
   - Choose one schema key and one health key per database. Migrate readers and `useRunDatabaseQuery` together in Step 5. Step 6 consumes that contract on desktop and mobile. This keeps a single database update independent of list ordering or membership.
3. **Freshness follows the observer**
   - Use `liveQueryPolicy` for telemetry, the secrets list and the open secret. Keep `defaultQueryPolicy` for classification reads in `useProjectSecretCategories`. Share the same detail key and fetcher so a window focus does not refresh every classified secret.
4. **Per-Resource `queryOptions()` + `useQueries({ combine })` for Observability**
   - Caching metrics by canonical `["projects", projectId, "observability", "timeseries", resourceId, metric]` allows `OverviewTab` (`useProjectMetricsTimeseries`), `MetricDetailPage` (`useProjectMetricTimeseries`), and `DatabasesTab` (`db_size_rate`) to share one cache instead of firing 3x duplicate requests. Removing `catch { return null }` lets real `5xx` errors retry once and surface via `isError` instead of caching empty data for 5 minutes.
5. **Re-export Compatibility in `hooks.ts`**
   - When splitting `mutations.ts` out of `hooks.ts` (Steps 2, 3, 5), re-exporting mutation hooks from `hooks.ts` (or updating imports cleanly within the feature and across callers) prevents unnecessary churn across dozens of unchanged consumer components while keeping implementation responsibilities strictly separated per `ARCHITECTURE.md`.

---

## 5. Cross-Feature Dependency Map

- **`src/lib/query-policy.ts`** → imported by `src/lib/query-client.ts` and every feature's `queries.ts`.
- **`system` (`src/features/system/`)** → consumed by `App.tsx`, `projects/hooks.ts` (`databasesEnabled`), `quick-start/use-account-entry.ts`, `quick-start/quick-start-page.tsx`.
- **`user` & `auth` (`src/features/user/`, `src/features/auth/`)**:
  - `userKeys.current` (`["user"]`) is shared by `user/hooks.ts`, `user/mutations.ts`, local login and signup hooks, and `auth/auth-provider.tsx` (`setQueryData` + `QueryCache.subscribe`).
  - `EmailVerificationDialog` (`auth/email-verification-dialog.tsx`) is used by `quick-start/account-entry-route.tsx` and `organizations/use-organization-write.tsx`.
  - `verificationKeys.email(userId)` is read by `quick-start/use-account-entry.ts` and should be invalidated when `user` email changes in `useUpdateProfile`.
- **`subscription` (`src/features/subscription/`)**:
  - `subscriptionKeys` is needed by `subscription/*`, `projects/mutations.ts` (invalidating project usage/quotas on DB create/delete), `projects/components/create-llm-key-dialog.tsx` (`useAccountBalance`), and `quick-start/use-account-entry.ts` (`accountPlan` + `useInitializeAccount`).
- **`organizations` (`src/features/organizations/`)**:
  - `organization-members.tsx` and `grant-project-access-dialog.tsx` import `useProjects` / `useProjectRosters` from `projects`.
  - Invitation acceptance and membership or role changes refresh project access via `projectKeys.all`.
- **`projects` (`src/features/projects/`)**:
  - Exports `projectKeys`, `llmKeys` (`models`, `gateway`), `projectsListOptions`, `activeModelsOptions`, `gatewayOptions`, `secretModelsOptions`, and local reveal helpers consumed by `quick-start`.
- **`quick-start` (`src/features/quick-start/`)**:
  - Top-level consumer depending on `system`, `auth`, `subscription`, and `projects` (zero downstream dependents outside `App.tsx`).

---

## 6. Detailed 7-Step Plan & Acceptance Criteria

### Step 1 — Core Query Policy & Retry Semantics ✅ COMPLETED
- **Prerequisites**: None.
- **Affects**: Steps 4, 2, 3, 5, 6 and 7.
- **Files Changed**: `apps/console/src/lib/query-policy.ts`, `apps/console/ARCHITECTURE.md`.
- **Minor Carry-Over Notes for Step 2**:
  - Optional nit: `ephemeralQueryPolicy` can include `refetchOnWindowFocus: false` explicitly if desired for standalone `QueryClient` instances.
  - Change the validation error in `src/features/system/info.ts:27` to `new Error("Invalid platform info")` in Step 2 so schema mismatches are not retried as upstream `502`s.

---

### Step 4 — Isolate credentials and reveal operations

**Prerequisite** Step 1. Complete 4a–4d before Step 2. The credential exception is documented in `.cursor/rules/console.mdc` and `apps/console/ARCHITECTURE.md`. Keep typed feature API functions and the existing platform HTTP client. Preserve ordinary TanStack reads and safe metadata writes.

#### 4a — Secrets, quick-start and clipboard handling

Work in `src/features/projects/{api,hooks,queries}.ts`, project components, `project-detail-page.tsx`, `quick-start/quick-start-result.tsx` and a shared clipboard helper under `src/lib/`.

- Remove unused `useSecretValue` and its resource/secret/value invalidation. Move secret creation, rotation and current/version reveals to dedicated local hooks. Pass `signal` through `revealSecretValue` and `revealSecretVersion`. Preserve pending, error and confirmation behavior without automatically retrying writes. Introduce the Step 5 project metadata keys needed for safe list and classification updates.
- Apply Rule 7 to `SecretDetails`, `SecretVersionTable`, `LlmSecretDetails`, `LlmKeyDetails`, `CreateLlmKeyDialog`, `LlmKeyTestPanel` and `QuickStartResult`. Scope plaintext to one reveal, copy or test. Clear `cachedSecretRef` on completion including clipboard failure, on hide, close, project/key/version change and unmount. A late result must never restore a cleared value or overwrite a newer operation.
- Keep `useSecretReveal` local and preserve automatic display on initial PUSH. Each effect setup owns its cancellation and completion guard. Cleanup invalidates that attempt. A subsequent setup may restart an aborted read, including during StrictMode replay. Avoid a permanent “already started” flag. Only the current attempt may change visibility, data or errors.
- Move `LlmKeyTestPanel` sends into a local action hook. Resolve the key for one call, abort obsolete requests and keep credentials out of retained callbacks and errors.
- **Clipboard contract**. If the value is available, call `navigator.clipboard.writeText` directly in the click handler. For a hidden value, initiate `navigator.clipboard.write` during the same gesture with a `ClipboardItem` whose `text/plain` value is a promise for a `Blob`. Resolve it only for the current session and identity. Share one reveal within the action and release temporary references on all outcomes. Apply this to both quick-start copy callbacks and secret and key copy actions.
- Where deferred clipboard writes are unavailable or rejected, offer explicit reveal followed by a fresh copy gesture. If clipboard access is denied, allow manual selection of the intentionally revealed value. Never silently reveal on a failed copy. Add any new strings in both languages.

#### 4b — Database connection details

- In `projects/api.ts`, forward `signal?: AbortSignal` from `getDatabaseUri` to `apiRequestText` for `POST /projects/{projectId}/resources/{resourceId}/dbi/uri/direct/reveal`. Replace cached `useDatabaseUri` with a local hook using `AbortController` and Rule 7.
- `DatabaseResponse` lacks connection fields. In `database-detail-page.tsx`, parse the initial response when `credentialsEnabled` becomes true. Keep host, port, database and username locally while eligible. Preserve username masking. Discard the password and full URI while hidden.
- Reuse an already visible value or an in-flight reveal for the same identity. For hidden password or URI copy, use the Step 4a clipboard helper. A new POST may be needed after clearing plaintext. Clear all parsed fields on disable, resource or session change and unmount.

#### 4c — Data Explorer model discovery

- Replace both `aiConfigQuery` and `aiModelsQuery` blocks in `data-explorer-page.tsx` and `mobile-data-explorer-page.tsx` with one local `useDataExplorerAiConfig` implementation. Resolve `LLM_BASE_URL` and `LLM_API_KEY` together. Track project, session and both secrets’ `public_id` and `current_version_no`. Cancel obsolete requests and clear credentials and models on identity change, missing secrets, failed credential resolution or unmount.
- Keep models, loading, refresh and error state local. Share concurrent work for the same identity within the mounted hook. No model discovery query key or manual cache write. Remounting can reload models, replacing the former 15-minute cross-mount cache. The platform catalog and secret bindings remain ordinary TanStack reads.
- In `listAvailableOpenAiModels` preserve URL-provided model lists and gateway normalization. Forward `signal` through direct fetch. Propagate cancellation and report sanitized HTTP, network and malformed-response failures. Reserve empty success for valid empty results. Provide explicit retry and refresh on both layouts. Preserve streaming chat.

#### 4d — Authentication and password changes

- Update `auth/{api,hooks}.ts`, login and registration pages, `user/{api,hooks,queries}.ts` and `user/profile-page.tsx`. Move login, signup including automatic login and password changes out of mutation state. Preserve form state, error handling, duplicate-submit protection, redirects and existing auth coordination. Do not automatically retry credential writes.
- Introduce `userKeys.current` (`["user"] as const`) for safe user metadata. Honor the resulting login session and ignore stale callbacks. Keep passwords out of both caches on success and failure.

**Acceptance criteria and human review**

Trace request inputs, responses, errors and callbacks during each unit’s static review. For human verification, inspect `getQueryCache()` and `getMutationCache()` while operations are pending and after success, failure, hide and unmount. Never log or export plaintext. Record the following checks with each unit and review outstanding results at the end of Step 4.

| Unit | Status | Runtime scenarios |
| --- | --- | --- |
| 4a | Outstanding | Create and rotate secrets, switch between cached secrets with matching version numbers, copy hidden and visible values in Safari, deny clipboard access, and change versions or unmount mid-copy. Replay automatic reveal under StrictMode and verify quick-start navigation. Rotate or hide an LLM test key mid-request and verify gateway errors are sanitized. Rotate a key in another tab and return focus. Verify the active detail refreshes and classification reads do not refetch on focus. Revoke access or delete the secret while a current or historical value is visible. Verify access loss clears plaintext and pending operations, a subsequent transient failure keeps actions disabled, and successful metadata recovery requires a fresh reveal. |
| 4b | Outstanding | Check masked username and connection fields, retry a failed initial reveal, and verify the password can be hidden after a failed URI reveal. Exercise both copy paths and clipboard fallback, then switch databases mid-request. |
| 4c | Outstanding | Rotate either secret on desktop and mobile, including rotation during discovery. Verify duplicate case-insensitive names trigger zero reveals or gateway requests and resolving the duplicate allows retry. Revoke metadata access during streaming and confirm cancellation and credential cleanup. Verify a transient failure alone preserves eligibility. Distinguish valid empty results, malformed results, failed discovery, cancellation and manual retry. Verify repeated refresh and remount behavior. |
| 4d | Outstanding | Exercise login, automatic login after signup, password change and failed submissions. Navigate away during login or automatic login and verify an accepted session synchronizes without stale redirects. Replace the session during profile retrieval and verify the old user never reaches the current-user cache. |

---

### Step 2 — Leaf & Identity Features: `system`, `integrations`, `user`, `auth`
- **Prerequisites** Steps 1 and 4.
- **Affects**: Step 3 (`organizations` `useOrganizationWrite` uses `EmailVerificationDialog`), Step 7 (`quick-start` uses `platformInfoOptions` and `emailVerificationOptions`).
- **Target Files**:
  - `apps/console/src/features/system/info.ts` (or `system/queries.ts` + `system/info.ts`)
  - `apps/console/src/features/integrations/api.ts`, `queries.ts` (new), `hooks.ts`
  - `apps/console/src/features/user/api.ts`, `queries.ts` (extend Step 4), `hooks.ts`, `mutations.ts` (new)
  - `apps/console/src/features/quick-start/{use-account-entry.ts,account-entry-route.tsx}`, `apps/console/src/features/organizations/use-organization-write.tsx`
  - `apps/console/src/features/auth/api.ts`, `consent-api.ts`, `queries.ts` (new), `hooks.ts`, `consent-hooks.ts`, `mutations.ts` (new), `auth-provider.tsx`, `email-verification-dialog.tsx`
- **Tasks**:
  1. **`system`**:
     - Accept `signal?: AbortSignal` in `getPlatformInfo(signal)` and pass to `apiRequest`.
     - Throw `new Error("Invalid platform info")` instead of `new ApiError(502, ...)` on payload validation failure.
     - Define `platformKeys = { info: ["platform", "info"] as const }` and `platformInfoOptions()` using `queryOptions({ ...staticQueryPolicy, queryKey: platformKeys.info, queryFn: ({ signal }) => getPlatformInfo(signal) })`; wire `usePlatformInfo()` to it.
  2. **`integrations`**:
     - Accept `signal?: AbortSignal` in `getIntegrations(signal)`.
     - Create `integrations/queries.ts` with `integrationKeys = { byUser: (userId: string) => ["integrations", userId] as const }` and `integrationsOptions(userId)` (`staleTime: 60 * 1000, refetchOnWindowFocus: true, enabled: Boolean(userId)`).
     - Simplify `integrations/hooks.ts` to call `useQuery(integrationsOptions(user?.id ?? ""))`.
  3. **`user`**:
     - Accept `signal?: AbortSignal` in `getUser(signal)`.
     - Extend `user/queries.ts` with `currentUserOptions()` (`queryOptions({ queryKey: userKeys.current, queryFn: ({ signal }) => getUser(signal) })`).
     - Move `useUpdateProfile` and `useDeactivateAccount` into `user/mutations.ts`. Keep `useChangePassword` local as established in Step 4.
     - Align optimistic updates with the PATCH body. Omit empty username and email, skip blank phone values and only cache a numeric phone if `Number.isFinite` after conversion. Preserve the old value when conversion fails. Invalidate `verificationKeys.all` on settlement of an email change.
  4. **`auth`**:
     - Accept `signal?: AbortSignal` in `verifyEmailCheck(signal)` and `getDelegationConsent(requestId, signal)`.
     - Create `auth/queries.ts` with:
       - `consentKeys = { detail: (requestId: string, userId: string) => ["delegation-consent", requestId, userId] as const }` + `delegationConsentOptions(requestId, userId)` using `...ephemeralQueryPolicy` and `enabled: Boolean(requestId && userId)`.
       - `verificationKeys = { all: ["email-verified"] as const, email: (userId: string) => [...verificationKeys.all, userId] as const }` + `emailVerificationOptions(userId)` (`retry: false`, `enabled: Boolean(userId)`).
     - Cache a **boolean** in `emailVerificationOptions(userId)` by returning `(await verifyEmailCheck(signal)).verified`. Use the same type for every reader and writer, including the pre-Step 7 account-entry hook. Keep its platform and community gates.
     - Create `auth/mutations.ts` for `useLogout` and `useConsentDecision`. Reuse Step 4 local login and signup hooks. In `auth-provider.tsx` use `userKeys.current` for writes and match the exact key in the cache subscription.
     - Keep `EmailVerificationDialog`’s local flow, synchronous `sendInFlightRef`, cooldown and challenge recovery. After successful confirmation, use one shared session-fenced helper to cancel the exact verification read and set the user’s boolean to `true` before invoking `onVerified`. Update `organizations/use-organization-write.tsx` and `quick-start/use-account-entry.ts` / `account-entry-route.tsx` as needed so neither repeats or bypasses this write.
- **Acceptance criteria**
  - All four features use factory keys and forward `AbortSignal` for reads. No credential flow moves back into mutation state.
  - Verification from either entry point updates the same user-specific boolean. Reopening the dialog preserves cooldown and challenge state. No stale confirmation updates a new session.

---

### Step 3 — `organizations` & `subscription` (`queries.ts` + `mutations.ts` + `AbortSignal`)
- **Prerequisites** Steps 1, 4 and 2.
- **Affects**: Step 5 (`projects/mutations.ts` imports `subscriptionKeys`), Step 6 (`CreateLlmKeyDialog` uses `useAccountBalance`), Step 7 (`useAccountEntry` imports `accountPlanOptions`, `subscriptionKeys`, and `useInitializeAccount`).
- **Target Files**:
  - `apps/console/src/features/organizations/api.ts`, `queries.ts` (new), `hooks.ts`, `mutations.ts` (new), `organization-page.tsx`
  - `apps/console/src/features/subscription/api.ts`, `queries.ts` (new), `hooks.ts`, `mutations.ts` (new), `components/top-up-dialog.tsx`
- **Tasks**:
  1. **`organizations`**:
     - Add `signal?: AbortSignal` to `organizationApi.list`, `get`, `members`, `member`, `invitations`, `currentInvitation` in `organizations/api.ts`.
     - Create `organizations/queries.ts` exporting `organizationKeys` and `queryOptions()` factories spreading `...membershipQueryPolicy` from `@/lib/query-policy` (removing the duplicate local `queryOptions` object in `organizations/hooks.ts`).
     - Define `organizationKeys.all`, `list`, `detail(id)`, `members(id)`, `member(id, userId)`, `invitations(id)` and `currentInvitation(id)`. Use `organizationMemberOptions(id, userId)` in `useOrganizationMemberships`. Combine authentication, required IDs and any caller-supplied `enabled` condition for all reads.
     - Split writes into `organizations/mutations.ts`. Give `useDeleteOrganization` a dedicated success path following Rule 6. Use the shared pending-ID pattern from Rule 6 in `OrganizationPage` and all child observers before removing the detail subtree. Refresh `organizationKeys.list` exactly. A 403 or 409 must leave the detail available.
     - Refresh organization membership data and `projectKeys.all` on successful invitation acceptance and on settlement of role changes or member removal, including self-removal. Access changes can affect multiple project views.
  2. **`subscription`**:
     - Add `signal?: AbortSignal` to GET functions in `subscription/api.ts` (`getAccountPlan`, `listPublicPlans`, `getPlan`, `getProjectPlan`, `getProjectQuotas`, `getProjectQuotaPeaks`, `getProjectUsage`, `getTopUpLimits`, `listPayments`, `getTopUpOrder`, `getAccountBalance`).
     - Create `subscription/queries.ts` exporting `subscriptionKeys` (`all`, `accountPlan`, `plans`, `plan(id)`, `balance`, `topUpLimits`, `topUpOrder(id)`, `payments`, `project(projectId)` subtree with `plan`, `quotas`, `usage`, `quotaPeaks`) and `queryOptions()` factories.
     - Use `infiniteQueryOptions` for `usePayments` with `({ pageParam, signal }) => listPayments(pageParam, signal)`, a typed initial cursor of `undefined`, `next_before` pagination and existing auth and retry settings. Move balance-specific 404-to-`null` normalization into `getAccountBalance`. Keep account-plan 404 distinguishable for Step 7.
     - Split `useStartTopUp` and `useInitializeAccount` into `subscription/mutations.ts`. Put session-checked exact invalidations for `subscriptionKeys.accountPlan` and `projectKeys.all` in the hook-level `useMutation` success handler. Preserve the subscription page’s manual initialization path. Step 7 must also recover from a missed observer notification.
     - Update `TopUpReturn` in `src/features/subscription/components/top-up-dialog.tsx` (lines 152, 155) to use `subscriptionKeys.balance` and `subscriptionKeys.payments`.
     - Update `useProjectsQuotaOverview` (`subscription/hooks.ts:174-230`) to map over `projectPlanOptions`, `projectQuotasOptions`, and `projectUsageOptions`, and compute `loading` from `isLoading` instead of `isPending` so disabled queries do not report permanent loading.
- **Acceptance Criteria**:
  - `organizations` and `subscription` follow `api.ts` → `queries.ts` → `hooks.ts` → `mutations.ts` with `AbortSignal` threaded on all GETs.
  - Deleting an organization no longer triggers a `404` GET on `/identity/organizations/:id`.
  - Membership reads require both IDs. Invitations, role changes and removals refresh project access. Payment pagination remains cancellable.
  - `subscriptionKeys` is exported and used everywhere in `subscription` (including `top-up-dialog.tsx`).

---

### Step 5 — `projects` Core Refactor (`api.ts` `AbortSignal` + `queries.ts` + `mutations.ts`)
- **Prerequisites** Steps 1, 4, 2 and 3.
- **Affects**: Step 6 (`projects` tabs/pages/fan-outs), Step 7 (`quick-start`).
- **Target Files**:
  - `apps/console/src/features/projects/api.ts`
  - `apps/console/src/features/projects/telemetry.ts`
  - `apps/console/src/features/projects/queries.ts`
  - `apps/console/src/features/projects/mutations.ts` (new)
  - `apps/console/src/features/projects/hooks.ts`
  - `apps/console/src/features/projects/use-create-llm-key.ts`
  - Project and database pages, delete dialogs, `components/settings-tab.tsx`, `components/databases-tab.tsx`, `components/secrets-tab.tsx`, secret detail views, `components/layout/app-layout.tsx` and `components/layout/mobile-root-nav.tsx` under `src/` where they own affected observers or navigation.
- **Tasks**:
  1. **Thread `signal?: AbortSignal`** through all GET / read functions in `projects/api.ts` and `projects/telemetry.ts`:
     - `listProjects`, `getProject`, `listDatabases`, `getDatabase`, `listSecrets`, `getSecret`, `getSecretModels`, `listResources`, `listResourceTags`, `getResourceMetricTimeseries`, `fetchQueryRunnerSchema`, `runDatabaseQuery` (including both fixed read-only callers), `listActiveModels`, `getGateway`, `listAvailableOpenAiModels`, `getTelemetryReport`.
  2. **Expand `projects/queries.ts`** with complete hierarchical key factories & `queryOptions()` factories:
     - Extend the Step 4 `projectKeys` factories.
       - `all: ["projects"] as const`
       - `detail: (projectId) => [...projectKeys.all, projectId] as const`
       - `members: (projectId) => [...projectKeys.detail(projectId), "members"] as const`
       - `resources: (projectId) => [...projectKeys.detail(projectId), "resources"] as const`
       - `resourceTags: (projectId, resourceId) => [...projectKeys.resources(projectId), resourceId, "tags"] as const`
       - `databases: (projectId) => [...projectKeys.detail(projectId), "databases"] as const`
       - `databaseDetail: (projectId, resourceId) => [...projectKeys.resources(projectId), resourceId, "database"] as const`
       - `secrets: (projectId) => [...projectKeys.detail(projectId), "secrets"] as const`
       - `secretDetail: (projectId, secretId) => [...projectKeys.secrets(projectId), secretId] as const`
       - `secretModels: (projectId, secretId) => [...projectKeys.secretDetail(projectId, secretId), "models"] as const`
       - `dataExplorer: (projectId) => [...projectKeys.detail(projectId), "dataExplorer"] as const`
       - `schema: (projectId, databaseId) => [...projectKeys.dataExplorer(projectId), "schema", databaseId] as const`
       - `databaseHealth: (projectId, databaseId) => [...projectKeys.dataExplorer(projectId), "databaseHealth", databaseId] as const`
       - `observability: (projectId) => [...projectKeys.detail(projectId), "observability"] as const`
       - `resourceTimeseries: (projectId, resourceId) => [...projectKeys.observability(projectId), "timeseries", resourceId] as const`
       - `resourceMetricTimeseries: (projectId, resourceId, metric) => [...projectKeys.resourceTimeseries(projectId, resourceId), metric] as const`
       - `telemetry: (projectId) => [...projectKeys.detail(projectId), "telemetry"] as const` (`resources`, `llm`)
     - `llmKeys`:
       - `all: ["llm"] as const`, `models: ["llm", "models"] as const`, `gateway: ["llm", "gateway"] as const`
     - `queryOptions()` factories:
       - Move `activeModelsQuery` out of `projects/api.ts` into `projects/queries.ts` (`activeModelsOptions()`) and add `gatewayOptions()` (`...staticQueryPolicy, retry: false`).
       - `databaseDetailOptions(projectId, resourceId, pollMs?)` only polls when requested, the query has a row, the latest fetch did not fail and `databaseSyncStatusNeedsPolling(row)` is true.
       - Use `liveQueryPolicy` for `secretListOptions`. Default `secretDetailOptions` to `defaultQueryPolicy` for classification. Apply `liveQueryPolicy` at the open detail observer only.
       - Define `secretModelsOptions`, `resourceTagsOptions`, `resourcesListOptions`, `databasesListOptions`, `projectsListOptions`, `projectDetailOptions`, `schemaOptions` and `databaseHealthOptions`. Require valid IDs, authentication and feature eligibility where applicable.
       - `resourceMetricTimeseriesOptions(projectId, resourceId, metric)` **without** `catch { return null }` so `5xx` errors retry once via `retryQuery` and surface properly.
       - Update `projects/telemetry.ts` to use `...liveQueryPolicy`, `projectKeys.telemetry`, and `AbortSignal`.
  3. **Synchronize project writes**
     - Reuse the Step 3 pending-ID pattern for project, database and secret deletion. Use `AppLayout`, `MobileRootNav` and route-level consumers where they observe the affected entity. Keep the post-success guard tied to navigation and list reconciliation.
     - Move cache-safe mutations into `projects/mutations.ts`. Re-export from `hooks.ts` as needed. Local credential operations from Step 4 use the same metadata synchronization helpers. Apply Rule 6 to all deletes, including project settings, database pages, secret dialogs and layout observers.
     - `useCreateProject` cancels the exact list read before inserting the returned project. Deduplicate by ID and invalidate only the exact list on settlement. Leave unrelated project details, members and resources alone.
     - `useUpdateProject` and `useDeactivateProject` cancel and update the project list with `exact: true`. Roll back only the affected optimistic change on error. Refresh the exact list and, for an update, the exact project detail. On successful deletion remove the project subtree and affected subscription project entries after disabling their observers.
     - `useCreateSecret`, `useUpdateSecretValue`, `useUpdateSecretMetadata` and `useDeleteSecret` refresh the exact secrets list. Update or invalidate only the affected metadata and model bindings as needed. Remove a deleted secret’s entire detail subtree including models. Refresh the exact resources list if changed.
     - `useDisableSecret` closes any reveal of the disabled version and refreshes the exact secret detail. Refresh the exact list if its metadata changed. Preserve the existing duplicate-submit guard. `useSetSecretModels` refreshes only `projectKeys.secretModels(projectId, secretId)` with `exact: true`.
     - `useUpdateDatabase` refreshes the exact database detail, database list and resources list. Preserve other database details and resource tags.
     - `useCreateDatabase` refreshes exact database, resource and secret lists plus `subscriptionKeys.project(projectId)`. The database list drives new Data Explorer reads. `useDeactivateResource` refreshes the same surviving data and removes the deleted database’s detail, tags, schema, health and `resourceTimeseries` subtree. Avoid broad refetches of deleted metrics. Gate list-derived observers until the deleted ID is absent. Cover existing metric observers during the transition to Step 6.
     - In `use-create-llm-key.ts` use `activeModelsOptions()`, exact secrets and resources lists, `projectKeys.secretModels(projectId, id)` and `projectKeys.resourceTags(projectId, id)`. Keep existing session checks.
  4. **Migrate Data Explorer readers and writers together**
     - Compose `useDatabases(projectId)` in `useDataExplorerSchema` and `useDataExplorerDatabaseHealth`. Use parallel `useQueries` over database IDs with the factories above. Join results to current list metadata, preserve order, partial data, retry behavior and the 30-second health interval. Neither query function calls `listDatabases`.
     - In `useRunDatabaseQuery` cancel the exact health read before marking that database healthy on success. Invalidate its exact health key on error and its schema key when `mayAffectExplorerSchema` applies. Update the single-database value shape, including any imperative reads. Retire aggregate array keys and their writers in this step.
  5. **Delete unused paths**. Remove `useProjectLlmKeys`, `useProjectTableCount`, `listTables` and `listTableColumns` after confirming no remaining imports. Preserve the active classification workaround in `useProjectSecretCategories`.
- **Acceptance criteria**
  - Use factory keys in `hooks.ts`, `mutations.ts`, `telemetry.ts` and `use-create-llm-key.ts`. Migrate legacy metric keys with their readers in Step 6. Surviving queries outside the intended scope remain active.
  - No failing detail read polls indefinitely. Classification retains five-minute freshness. Editing a secret does not refetch unrelated detail or model queries.
  - Each Data Explorer update addresses the same per-database key and value type as its reader. Deletion cannot restart a read for a removed ID through a stale list, layout or detail observer.

---

### Step 6 — `projects` Fan-Out, Polling, Tab Scoping & Component Cleanup
- **Prerequisites**: Steps 4 and 5.
- **Affects** Step 7 through shared project hooks.
- **Target files** under `apps/console/src/`
  - `features/projects/hooks.ts`, `project-detail-page.tsx`, `metric-detail-page.tsx`, `data-explorer-page.tsx`, `mobile-data-explorer-page.tsx`.
  - Project components `overview-tab.tsx`, `databases-tab.tsx`, `secrets-tab.tsx`, `models-tab.tsx`, `llm-key-details.tsx`, `llm-secret-details.tsx`, `create-llm-key-dialog.tsx` and `llm-key-test-panel.tsx`.
  - `components/layout/app-layout.tsx`, `components/layout/mobile-root-nav.tsx` and `lib/i18n.ts`.

#### 6.1 Share metrics and surface failures

- Map `useProjectMetricTimeseries`, `useProjectMetricsTimeseries` and database disk usage to `resourceMetricTimeseriesOptions` via `useQueries({ combine })`. Preserve partial series and expose errors. Render retryable failure and partial-data states in `OverviewTab`, `DatabasesTab` and `MetricDetailPage`. Fix the conditional `useMemo` in `metric-detail-page.tsx`.
- Handle disabled and loading states explicitly in `ProjectDetailPage`. Show `projects.notFound` only for a confirmed 404 and offer retry on other failures.

#### 6.2 Limit requests to active consumers

| Consumer | Required behavior |
| --- | --- |
| `ProjectDetailPage` | Enable overview metrics only on overview with databases enabled. Request parent secret rows only on secrets, and resource timestamps only on databases. |
| `DatabasesTab` | Mount the component only when databases are enabled and the tab is active. Its hooks run above `TabsContent`. Gate detail and metric reads on authentication and valid IDs. |
| `AppLayout` and `MobileRootNav` | Request secrets only for an active route that needs a selected secret or model key label. Scope project and database lookups to valid routes and honor the Step 5 deletion gates. |
| Overview, secrets and Data Explorer | Keep each mounted consumer’s own required reads. Keep classification disabled until needed. |
| `useDatabaseStatusToasts` | Compare successive `useDatabases` list snapshots by project and database ID. Keep one list poll every five seconds while any row is transitional. Remove per-database toast queries. Reset on project change, forget removed IDs and emit one toast per observed transition, including on other tabs. |

#### 6.3 Finish component cleanup

- Use shared `useActiveModels`, `useLlmGateway`, `useSecretModels`, `useAccountBalance`, database detail and metric hooks. Keep the Step 4a local action hook for `LlmKeyTestPanel`.
- Confirm both Data Explorer layouts use Step 4 model discovery and Step 5 schema and health composition. Preserve explicit refresh, partial results and per-database error feedback.

**Acceptance criteria**

- No inline `useQuery` or `useQueries` in project components or either Data Explorer page. Members and settings trigger no overview metrics, database detail fan-out, per-database polling or unused secret-list fetches.
- Overview, database and metric detail views share `db_size_rate` for the same database within its freshness window. Errors remain distinguishable from genuinely empty data. List-based toasts continue across tab changes.

---

### Step 7 — Account entry, quick-start and final verification

**Prerequisites** Steps 4, 2, 3, 5 and 6.

**Target files** under `apps/console/` include `src/features/quick-start/{use-account-entry.ts,account-entry-route.tsx,progress.ts,quick-start-result.tsx}`, `src/lib/i18n.ts` and `ARCHITECTURE.md`.

#### 7.1 Preserve the account-entry state transitions

Compose `usePlatformInfo()`, `emailVerificationOptions(userId)`, `accountPlanOptions()`, `useInitializeAccount()` and `projectsListOptions()`. Keep effects, progress writes, initialization and cache synchronization outside `queryFn`. Apply these conditions in order. `ready` stays false until a terminal success below.

| Condition | Action and routing |
| --- | --- |
| User or platform unresolved | Wait. Prevent account and project requests until their prerequisites hold. |
| Non-community edition | Wait for the user-specific verification boolean. Show the dialog on false. Continue only on true. Community skips this check. |
| Account plan exists | Continue directly unless cloud progress is `initializing`. In that case resume project reconciliation without another initialization POST. |
| Account plan returns 404 | Treat this as expected initialization, with `failed` unset. For cloud users with no progress, persist `initializing` before sending the POST. Preserve later stages. |
| Initialization pending | Allow one in-flight initialization per user and session. Guard StrictMode effect replay and repeated 404 renders. A failed attempt waits for explicit retry. |
| Initialization succeeded | Refresh plan state and obtain a fresh project list. An old cached success cannot complete this transition. Only cloud users still in `initializing` need a progress change. |
| Cloud project reconciliation complete | Persist `welcome` for an empty list or clear progress for existing projects. Wait until the progress snapshot reflects the change before setting `ready`. `welcome` redirects to `/quick-start`. Other completed entries render the outlet and preserve resumable stages. |
| Unexpected error | Expose the failed operation through the route’s `failed.refetch()` contract or a shared retry callback. Retry reads at the failed stage. After an uncertain initialization outcome, recheck the plan before repeating the POST. |

- Derive `ready` from the current user’s prerequisites, resolved plan, required project reconciliation and committed progress. In TanStack 5.101.1, StrictMode unsubscribe/resubscribe can detach the mutation observer from a pending attempt. Do not rely on its `isPending`, `isSuccess` or callbacks supplied to a single `mutate` call for completion or retry. Track the in-flight attempt by user and session independently of the observer. Use hook-level callbacks for synchronization and surface failures even after effect replay.
- Apply Rule 7 to deferred storage updates, retries and verification. Reset pending state on session changes. A reload after a lost response must recover from persisted `initializing`.
- Keep verification cache writes centralized in Step 2. Preserve `AccountEntryRoute`’s verification dialog, retry UI and resume button.

#### 7.2 Complete quick-start integration

- Replace inline gateway, catalog and bound-model queries in `QuickStartResult` with `useLlmGateway()`, `useActiveModels()` and `useSecretModels(projectId, secretId)`.
- Keep Step 4’s local reveal and copy paths. Review initial PUSH, back navigation, hide, rotation and unmount. No reveal response enters either cache.

#### 7.3 Verify the implementation and update documentation

- Update `apps/console/ARCHITECTURE.md` to list the actual feature tree, including `integrations`, `organizations`, `quick-start` and `system`, current project tabs, shared factories, credential handling and the fixed read-only POST exceptions.
- Run the static checks in Section 8 for the implementation. Review all query functions for side effects, key ownership, signal propagation, error handling and session checks. Record pre-existing failures separately.

**Acceptance criteria**

- Account entry preserves verification, initialization recovery and correct routing. Expected 404s do not show a failure screen. Genuine errors offer a working retry without an automatic POST loop.
- No state-changing requests, cache writes or progress writes remain in console query functions. No inline keys remain in `QuickStartResult`. Modified code introduces no new TypeScript or ESLint errors or warnings.

**Deferred runtime checklist** for a separately authorized manual review

- Cover community, unverified, existing and new cloud users, with and without projects. Check for premature outlet rendering, incorrect redirects and duplicate initialization under StrictMode.
- Reload while `initializing`, retry after a lost POST response or project-list error, then switch sessions during a pending request. Verify recovery and isolation. Confirm automatic reveal and both copy actions follow Step 4.

---

## 7. Constraints & Things Agreed NOT to Change

1. **Do NOT touch backend services or shared Go contracts** (`apps/api`, `apps/auth`, `packages/contract`, `db/migrations`). Preserve existing frontend workarounds marked `// TODO: BACKEND_TODO` (such as per-secret `getSecret` loading in `useProjectSecretCategories`, `/v1` normalization in `normalizeGatewayBaseUrl`, and `quotaPeaksReady = false` in `subscription`).
2. **Do NOT open a browser, run the Vite dev server, or start mock APIs** (`VITE_USE_MOCK_API=true` / `apps/console/mock/`). Verification is strictly static (types, ESLint, query architecture). List outstanding runtime scenarios in the PR for human review before merge to `main`. Record each as verified or outstanding. These checklists do not authorize agent browser use or change repository merge policy. Static inspection alone cannot prove request counts, cache lifetime, redirect timing or the absence of post-delete 404s.
3. **Do NOT write or run tests** (`vitest`) and **do NOT start Docker** unless the user explicitly asks for it.
4. **Do NOT alter `auth-store.ts`, `auth-coordinator.ts`, or `api-client.ts` core auth mechanics** — cross-tab Web Lock refresh serialization, `Idempotency-Key` replay, and `generation` fencing from commit `74b2e9a` are already settled.
5. **Do NOT move streaming LLM chat (`use-ai-query-chat.ts`) into `useQuery`** — multi-pass SSE streaming (`generate` → `reviewSqlCorrectness` → `reviewSqlOptimality` → `explain`) is stateful conversational streaming, not cacheable server state. Step 4 covers credential and model discovery. Keep direct LLM test sends local with cancellation and credential cleanup.
6. **Do NOT migrate `useSqlExplorerHistory` (`sql-explorer-history-storage.ts`)** — it manages browser-local IndexedDB history/bookmarks rather than remote HTTP state.
7. **i18n & UI rules**: Any new or modified user-facing strings must be added in both `ru` and `en` in `apps/console/src/lib/i18n.ts`. Never use `<Button>`, `<button>`, or `role="button"` for expand/collapse, tabs, segments, or clickable rows (see `.cursor/rules/console.mdc`). Code comments must explain *why*, never restate *what*.

---

## 8. Notes for an Agent Continuing Independently

- **Working directory commands**:
  - Lint specific touched files from `apps/console`:
    `npx eslint src/path/to/file.ts` (running `npx eslint` from repo root fails because ESLint v9 resolves `apps/console/eslint.config.js` relative to cwd).
  - Typecheck `apps/console`:
    `npx tsc -b --noEmit` (run inside `apps/console`).
- **Human runtime checks for Steps 2, 3, 5 and 6** belong in the corresponding PR alongside the Step 4 and Step 7 checklists.
  - Confirm both email verification entry points share state, avoid duplicate sends and preserve cooldown after reopening.
  - Check successful and failed deletes from detail pages and dialogs with desktop and mobile navigation mounted. Check for post-delete reads and verify that failed deletes keep the detail usable.
  - Compare requests on overview, members and settings. Refocus the window with several classified secrets and verify that only the open detail refreshes. Check status toasts while changing tabs.
- **Existing workspace issues and files to preserve**
  1. `apps/console/src/components/layout/app-layout.tsx(66,9)`: `Property 'detailsLabel' does not exist on type 'IntrinsicAttributes & AlphaToastProps'` — caused by the local `@sb0rka/ui` package version in `node_modules` lagging behind a recent `console-dev` merge (`028974b`).
  2. `apps/console/src/features/projects/metric-detail-page.tsx:130` has a pre-existing conditional `useMemo` violation. Resolve it in Step 6.
  3. `apps/console/src/features/subscription/quota-format.ts:188`: pre-existing ESLint `@typescript-eslint/no-unused-vars` on `DISPLAY_CURRENCIES`.
  4. `apps/console/src/lib/api-client.test.ts`: untracked file already present in the working tree — leave it untouched unless instructed otherwise.
- **GitNexus note**: If GitNexus MCP (`user-gitnexus`) is used before modifying pre-existing symbols, pass `repo: "sb0rka"` (two repos are indexed: `ir` and `sb0rka`). Symbols added after the last index build can be verified with `Grep`.
- **Next implementation step** is Step 2. Track the outstanding Step 4 human runtime checks separately in the PR.
