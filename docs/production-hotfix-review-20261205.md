# Production hotfix review — 2026-12-05

Compared `b2e6709` (`sync-production-hotfixes-20261205`) with `46db0b3` (`main`).
The hotfix branch was one commit ahead and changed only `src/services/realApi.js`.

Both fixes are accepted:

- Token-related messages on server errors, rate limits or unrelated HTTP statuses no longer trigger session refresh/logout. HTTP 401 still triggers authentication handling; HTTP 403 does so only when it identifies a token failure. Permission-denied responses remain permission errors.
- Failed refresh requests clear the session only for HTTP 401/403. Network failures, server outages and throttling preserve local authentication state and reject the operation for the caller to handle. This does not grant backend access: server-side JWT, MFA and session-version checks still apply. A missing refresh route is marked unsupported; a subsequent authentication failure then follows the existing logout path.

The current backend's refresh route deliberately returns 401 (`REFRESH_NOT_SUPPORTED`), which continues to require a new login. The change does not create refresh-token support or extend token lifetimes.

Tests execute the real auth helpers and response interceptor with mocked transport and local storage. They cover transient refresh failures, definitive refresh rejection, unrelated errors, successful refresh/retry, requests without refresh tokens and public login rejection. Existing operation-identity and OAuth tests are retained. TypeScript checking and a production-mode Vite build run in a separate worktree without application `.env` files. The build creates local assets only; it does not deploy them.
