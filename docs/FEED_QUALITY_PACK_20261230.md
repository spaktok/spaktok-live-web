# Reel feed quality pack — 2026-12-30

## Scope

This engineering slice improves the web reel feed in `spaktok/spaktok-live-web`. It targets perceptible playback readiness, bounded client work, and keyboard accessibility. It does not claim parity with TikTok or production readiness; ranking quality, reliability under real traffic, rights, moderation, and physical-device validation require separate evidence.

## Implemented in this slice

- A pure, tested feed-window policy mounts the active reel, one previous reel, and up to two upcoming reels. This keeps rendered video components bounded while preparing the immediate interaction context.
- Predictive buffering is progressive: after 40% playback, one upcoming reel may warm; after 75%, a second upcoming reel may warm. The existing data-saver / constrained-network policy disables warming.
- The next cursor page is requested when four reels remain, using the same tested threshold helper.
- Keyboard navigation is available when the feed region has focus: Arrow/Page Down and Up navigate; Space toggles the active video; M toggles its audio. Input, textarea, select, button, link and content-editable targets are protected from feed shortcuts. Screen-reader text and `aria-keyshortcuts` describe the controls.
- The windowing, prefetch, keyboard mapping, and editable-target exclusion are covered by unit tests.
- The opt-in `?perf=1` QA panel also summarizes initial-feed and next-page request P75 latency and failed request count. These bounded, in-memory samples contain no IDs or URLs and are not sent to a server.

## Platform parity decision

This repository contains the Next.js/Vercel web client. Android and iPhone clients are separate projects and are not part of this checkout, so this slice does not change or claim native-client parity. The native follow-up should implement the same behavioral contract (active ± one-back/two-forward window; progressive 40%/75% prebuffer thresholds; no prebuffer on data saver/constrained links; cursor-page request with four items remaining) against the shared feed API. Keyboard-only navigation and its screen-reader wording are web-specific; native clients should provide their platform-standard accessibility actions and gestures. Native release remains deferred until the separate Android/iOS repositories are available, the shared API contract is confirmed, and real-device playback/startup/rebuffer tests pass.

## Validation

- `npm run typecheck`
- `npm test`: 118 files / 581 tests passed
- `npm run test:cloudflare-only`
- `npm run test:studio:worker`: 36 tests passed
- `npm run build`

These are local code/build checks only. The QA panel (`?perf=1`) can show timings from a tester's current session, but it is not production telemetry and does not establish a representative startup-time, request-latency, or rebuffer improvement on end-user networks. Device/network testing remains necessary before making performance claims.
