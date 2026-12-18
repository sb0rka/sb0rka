# auth

Auth API for the Sb0rka platform: user registration and authentication, JWT issuance, refresh sessions, organizations.

English | [Русский](README.md)

Signs short-lived access tokens (Ed25519) that API, SoM and Relay verify through public JWKS. Signing private keys stay in Auth. Internals — [docs/architecture_en.md](docs/architecture_en.md).

## Run

```bash
go run ./apps/auth/cmd/auth server
```

Build: `go build -o bin/auth ./apps/auth/cmd/auth`. Local stack — `docker-compose.dev.yml` (see the `.claude/skills/local-dev` skill).

## Commands

| Command | Purpose |
| --- | --- |
| `server` | Run the HTTP server |
| `token` | Generate the token-signing private key |
| `version` | Print version |

## Endpoints (main)

| Method and path | Purpose |
| --- | --- |
| `POST /identity/users` | Register a user |
| `POST /auth/login` | Login → `access_token` + refresh cookie |
| `POST /auth/refresh` | Refresh the access token via the refresh cookie |
| `POST /auth/logout` | Log out (revoke the session) |
| `GET /auth/subject` | Current subject from the token |
| `GET /auth/sessions`, `DELETE /auth/sessions[/{id}]` | List/revoke sessions |
| `GET/PATCH/DELETE /identity/users/current` | Current user profile |
| `GET /identity/users/search?user_id=` | Look up a user by id; the response contains only id and username |
| `GET/POST/PATCH /identity/organizations[...]` | Organizations |
| `GET /.well-known/openid-configuration`, `GET /oauth2/jwks` | OIDC discovery/JWKS when the full OIDC configuration is present |
| `GET /oauth2/authorize`, `POST /oauth2/token`, `POST /oauth2/revoke` | OIDC authorization code + PKCE, refresh rotation, and revoke for registered clients |

## Configuration (env)

| Variable | Default | Purpose |
| --- | --- | --- |
| `SERVER_ADDR` / `SERVER_PORT` | `localhost` / `8020` | address and port |
| `DATABASE_URI` | `postgres://…/auth` | DB connection (schema `auth`) |
| `ACCESS_TOKEN_PRIVATE_KEY` / `…_FILE_PATH` | — | Ed25519 signing key, available only to Auth |
| `AUTH_BASE_URL` / `ACCESS_TOKEN_KID` | `http://localhost:8020` / `ed25519-v1` | token claims |
| `ACCESS_SESSION_TTL_SEC` | `604800` | login session TTL; access JWT TTL is fixed at 300s |
| `REFRESH_TOKEN_COOKIE_*` | `__Host-refresh_token`, secure, path `/`, host-only, httpOnly, lax | refresh-cookie settings; the `__Host-` contract is validated at startup |
| `DG_CAPTCHA_ENABLED` | `false` | Require dCAPTCHA for registration |
| `DG_CAPTCHA_PRIVATE_KEY` | — | Server-side private key, required when enabled |
| `DG_CAPTCHA_IS_PASS_ON_ERROR` | `false` | Allow registration with a submitted token during a temporary provider outage |
| `IS_PHONE_REQUIRED` | `false` | require phone on registration |
| `AUTH_BASE_URL` / `OIDC_LOGIN_URL` | — | canonical issuer and community console login URL |
| `SB0RKA_*_CLIENT_SECRET` / `SB0RKA_SOM_ATTESTATION_SECRET` | — | confidential-client secrets; `platform_clients.policy` names the variable in `secret_env`. A client whose variable is unset is not initialized |
| `OIDC_SIGNING_PRIVATE_KEY_FILE_PATH` / `OIDC_SIGNING_KID` | — | path to an RSA PKCS#8 PEM key and its `kid` for RS256 ID tokens |
| `OIDC_PROVIDER_CRYPTO_KEY_FILE_PATH` | — | path to a file containing the 32-byte AES-GCM key for authorization request/code envelopes |
| `OIDC_CODE_HMAC_KEY_FILE_PATH` | — | path to a separate file containing an HMAC key of at least 32 bytes for authorization-code hashes |
