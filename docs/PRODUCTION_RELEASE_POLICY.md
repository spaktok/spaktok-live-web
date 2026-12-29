# Spaktok production release policy

Effective 2026-11-01. Source of truth for ongoing development: **main**.

## Release contract

1. Changes may be committed directly to main, but a green build by itself never authorizes release.
2. Vercel Git auto-deploy for main is disabled in `vercel.json`. Do not re-enable it to work around a failed test.
3. Before each production release, record the exact main commit SHA and require:
   - Full application tests, TypeScript/Next production build and Cloudflare Worker contract tests.
   - Security checks for auth, authorization, cross-account data access, private R2, rate limits and media ownership.
   - A real authenticated end-to-end smoke run against a non-production environment.
   - Database migration compatibility, rollback path, and sensitive data/privacy review.
   - For payments and coins: idempotency, replay rejection, authoritative ledger, reconciliation and refund tests.
   - For live and camera: verified device-level reconnect, permission, latency and abuse-handling tests.
4. Only release the exact tested commit with deliberate operator action. Verify the domain after release and retain a known-good rollback deployment.
5. If a required check is failed, unavailable, or has no logs, the release is **blocked**, not waived.
6. Do not store credentials, private user media, owner IDs or signing keys in GitHub.
7. Backend migrations and new Cloudflare Workers are separate releases with their own reversible rollout; a web build passing does not approve them.

## Current blockers (do not silently override)

- GitHub Actions jobs currently fail before starting: "The job was not started because your account is locked due to a billing issue." (verified 2026-12-29 via check-run annotations on runs 52489909583/52489909626; every run since 2026-12-18 shows the same). The account billing lock must be cleared by the owner; until then the CI gate is unavailable, not green, and releases stay blocked per rule 5. Local equivalents of every gate pass (555 vitest tests, Cloudflare-only gate, Worker contract tests, GPU-evidence tests, production build).
- PR #34 (`qa/photographic-bca925c`, "Unify photographic admission across studio and AI") is CONFLICTING and diverged (1 ahead / 8 behind). Verified 2026-12-29: its substantive changes already landed on main via PR #33 (photographic policy is stricter on main — 8 `spk-*` photo looks vs 4 on the PR branch). The PR must be closed as superseded, not merged; merging it would regress the photographic admission policy.
- The separate React Native app and native Android device validation are not covered by the web CI gate.
- Production business flows for LIVE/PK, coin balances and payout approvals require their own integration tests.
- Vercel deployment policies require a paid Vercel tier in the currently connected project; the repository-based deployment disable is the active safeguard.

## Documented Cloudflare infrastructure (2026-12-29)

Every deployable Worker in `cloudflare/workers/` now has exactly one
committed Wrangler config in the repo root. Coverage and binding hygiene
are enforced by `cloudflare/workers/spaktok-wrangler-bindings.test.mjs`
(part of `test:studio:worker`) and by the Wrangler-coverage section of
`scripts/assert-cloudflare-only.mjs` (`test:cloudflare-only`):

| Worker | Wrangler config | Bindings |
|---|---|---|
| `spaktok` (root app) | `wrangler.jsonc` | none yet (Next.js app) |
| `spaktok-crown-v2-filter` | `wrangler.crown-v2-filter.toml` | R2 `STUDIO_ASSETS` |
| `spaktok-crown-01-upload` | `wrangler.crown-01-upload.toml` | D1 + R2 |
| `spaktok-crown-private-preview` | `wrangler.crown-private-preview.toml` | D1 `VAST_DB` + R2 `STUDIO_ASSETS` |
| `spaktok-crown-v2-source-locked-builder` | `wrangler.crown-v2-source-locked-builder.toml` | D1 `CROWN_DB` + R2 `CROWN_ASSETS` |
| `spaktok-dinov3-bridge` | `wrangler.dinov3-bridge.toml` | D1 `VAST_DB` (+ secret `HF_DINOV3_READ_TOKEN`) |
| `spaktok-vast-operator` | `wrangler.vast-operator.toml` | D1 `VAST_DB` + R2 `VAST_ASSETS` |
| `spaktok-word-rodin` | `wrangler.word-rodin.toml` | D1 `WORD_DB` + R2 `WORD_ASSETS` + Queue `spaktok-word-rodin-jobs` (paid jobs OFF) |
| `spaktok-director-ai` | `wrangler.director-ai.toml` | D1 `DIRECTOR_BUDGET_D1` + AI binding |
| `spaktok-private-crown-qa` | `wrangler.crown-qa.toml` | D1 `VAST_DB` + R2 `VAST_ASSETS` |
| `spaktok-private-face-assets` | `wrangler.face-assets.toml` | R2 `FACE_DRAFTS` |
| `spaktok-private-studio-asset` | `wrangler.studio-asset.toml` | R2 `STUDIO_ASSETS` (read-only pilot) |
| `spaktok-private-studio-assets` (module) | `wrangler.studio-assets.toml` | R2 `STUDIO_DRAFTS` |
| `spaktok-private-studio-assets` (classic, deployed) | `wrangler.studio-assets-classic.toml` | R2 `STUDIO_DRAFTS` |

Rules: one D1 (`spaktok-primary`), one private R2 bucket
(`spaktok-private-drafts`), secrets only as Worker secrets (never in
committed config), migrations applied before dependent Worker deploys.
Live account inventory still requires the Manus Cloudflare connector
scopes `workers-scripts.read`, `d1.read`, `workers-r2.read`,
`stream.read`, `zone.read`.

## Release evidence template

- Commit:
- GitHub Actions runs and conclusions:
- Unit/contract test summary:
- Production build output:
- Integration + real device test record:
- Security audit:
- Cloudflare D1/R2/Workers change list and rollback:
- Vercel preview/staging URL:
- Approved deployment and timestamp:
- Post-release health and rollback verification:
