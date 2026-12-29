# Spaktok screen-truth and readiness audit — 2026-12-29

Phase 1b of the roadmap: every user-facing screen classified against a
real backend, plus a full-repo readiness sweep (types, tests, security).
Verified by source inspection in `spaktok/spaktok-live-web` at commit
`bbb080f` + the stacked Phase 1a/1b changes, and by re-running every gate
on the Phase 1b tree (2026-12-29): `npm run typecheck` exit 0, 559/559
Vitest tests (114 files), 36/36 Studio Worker tests,
`test:cloudflare-only`, 9 GPU-evidence tests, production build exit 0.

## Screen truth classification

| Screen | Backend | Verdict |
|---|---|---|
| Feed / video playback (`video-feed`, `video-card`) | `/api/feed` cursor pagination, comments `/api/comments` | **Working** |
| Discover / search | `/api/native/discover` (D1) | **Working** |
| Profile / settings | `/api/native/profile` GET+PATCH, session-gated | **Working** |
| Auth (signup/login/recovery) | `/api/native/auth`, rate-limited, invite-gated | **Working** |
| Chat (text/voice/view-once) | `/api/native/chat` via `lib/messaging.ts` polling adapter | **Working** (polling, not realtime; no E2EE claim) |
| Calls (`call-overlay`) | none — explicitly disabled, no permission prompts | **Honest placeholder** (signaling/TURN pending, Phase 4) |
| Stories | `/api/native/stories` GET (public read, expiring rows) | **Working read path**; lifecycle in Phase 1 |
| Notifications | `/api/native/notifications` | **Working** |
| Rankings | `/api/rankings` (published clips only, honestly labelled) | **Working** |
| Shop / marketplace | none — "COMING SOON", fake listings removed | **Honest placeholder** |
| AI filter grade | `/api/ai/filter` (paid vision model) | **Working, now guarded** (see Security) |
| Live grid / live studio | WHIP/WHEP code present, Stream not provisioned (403) | **Preview** (Phase 3 gate) |
| PK arena | `/api/live/pk` rules + server state | **Working rules layer**; gifts gated on ledger (Phase 5) |
| Studio / Forge / Word / Avatar | Workers + private R2, signed tickets, paid paths OFF | **Working private pipeline** |
| Admin reports / video review | `/api/admin/*`, moderator-session gated | **Working** |
| Account export | `/api/account/export`, self-only + rate-limited | **Working partial** (labelled partial in code; full GDPR Art.15 is Phase 7) |

No screen renders fake data as real: the shop and calls surfaces say so
explicitly, and the two remaining `placeholder.svg` fallbacks are image
`src` defaults only (no fake entities).

## Security findings fixed in Phase 1b

1. **`POST /api/ai/filter` was an open paid-model proxy** — no auth, no
   origin check, no rate limit; anyone could burn the owner's Gemini
   quota. Fixed with the repo-standard guard trio (same-origin check,
   `getNativeUser()` session, per-user `rateLimit('ai-filter:'+id, 30)`)
   plus `runtime='nodejs'`/`force-dynamic`. Covered by
   `app/api/ai/filter/route.test.ts` (4 tests: cross-origin 403,
   anonymous 401, rate-limited 429, happy path 200 — model never called
   on rejection).
2. **TypeScript was not clean** — 14 errors, all in test files (literal
   `false` manifest field forged in a test, widened GLB component-type
   array, possibly-undefined Three.js morph attributes, top-level await
   under ES6 target). Fixed at the root: proper guards/casts in tests,
   `target/module: ES2022/ESNext`, and a new `npm run typecheck` script.
   `tsc --noEmit` now exits 0.

## Audited clean (no change needed)

- **API auth surface (42 routes, re-verified route by route):** 33 routes
  resolve a session (`getNativeUser()`/`resolveSession()` or moderator
  checks; admin routes additionally require the configured moderator ID)
  or reject retired/gated traffic fail-closed. The 9 routes without a
  session check are each public-by-design or fail-closed, verified
  individually:
  - Health probes (status only, `no-store`): `/api/auth/health`,
    `/api/reality/face-drafts/health` (signed internal probe; exposes no
    credentials).
  - Public reads of published content only: `/api/rankings` (published
    clips, honest labels in the payload), `/api/native/stories` GET
    (unexpired rows, LIMIT 60), `/api/feed` GET `forYou` (optional
    session; `following` and every mutation require auth + origin).
  - Retired, fail-closed 410: `/api/cloudflare/conversations`,
    `/api/cloudflare/messages`, legacy GPU proxy
    `/api/spaktok-forge/gpu` POST (GET returns a disabled status).
  - Stripe: the webhook verifies signatures (503 when unconfigured, 400
    on invalid signature). Checkout is **not** session-gated by design
    (guest checkout): it validates origin via `resolveCheckoutOrigin`,
    product existence, and quantity 1-10. Residual observation, recorded
    honestly rather than claimed as authenticated: checkout-session
    creation carries no per-user rate limit, but it only creates unpaid
    Stripe sessions, so the abuse impact is bounded.
- **Workers:** no secret material in sources (only public halves of
  Ed25519 keys, by design); Wrangler coverage enforced since Phase 1a.
- **Tests:** 559 Vitest tests across 114 files, plus 36 Studio Worker
  node tests. No TODO/FIXME markers in app/components/lib production
  sources; no empty click handlers.
- **Lint:** `eslint` is declared in the `lint` script but the package is
  not in dependencies and no ESLint config exists in the repo root, so
  `npm run lint` cannot run. CI (`platform-main-quality.yml`) has never
  invoked lint, and the repo carries two lockfiles (pnpm `--frozen-lockfile`
  in the platform workflow, bun in others), so adding ESLint properly
  means regenerating both lockfiles, committing a flat config, wiring CI,
  and triaging first-run findings — a separate deliberate change, not a
  drive-by. A throwaway trial with the `@typescript-eslint` recommended
  ruleset over `app`/`components`/`lib` (2026-12-29, run outside the repo)
  measured the first-run surface: 46 findings (45 errors, 1 warning) in
  27 files, dominated by `no-unused-vars` (32), `exhaustive-deps` (6),
  `no-unused-expressions` (3), `no-explicit-any` (2) — triageable, but a
  27-file cleanup plus dual-lockfile regeneration is its own PR. Until
  then `npm run typecheck` is the static gate, and Phase
  1b adds it as a CI step next to the test suite. Recorded as debt.

## Readiness verdict

Code-level readiness for the web platform: **green** — types clean,
full test suite green, production build green, paid/abuse surfaces
guarded or disabled, honesty labels in place. Remaining gates are
operational/owner-side, not code defects:

1. GitHub billing lock → Actions cannot run (re-run #35/#36 checks after).
2. Cloudflare connector scopes for live inventory (5 read scopes).
3. Owner decisions: legal operator data (DDG §5), mobile stack,
   EU sensitive-data host, Stream/music/GPU budgets.
4. Phase 3 (Stream provisioning) and Phase 4 (call signaling/TURN)
   infrastructure spend.
