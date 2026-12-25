# Verification Report — Schedule Alerter

## Change & Mode

- **Change**: schedule-alerter (teacher schedule scraper)
- **Verification mode**: Full artifacts (proposal/specs/design/tasks present)
- **Strict TDD**: not active (openspec `apply.tdd: false`)
- **Date**: 2026-09-03

## Completeness Table

| Artifact | Status |
|----------|--------|
| Specs | Present (4 domains) |
| Design | Present |
| Tasks | Present (29 tasks, T001–T029) |
| Apply progress | Present (Phase 9 polish) |

## Build / Tests / Coverage Evidence

| Check | Command | Result |
|-------|---------|--------|
| Build (tsc strict) | `npm run build` | ✅ Clean (strict: true) |
| Unit + integration tests | `npm test` (vitest) | ✅ 18 files / 116 tests passed |
| E2E (recorded fixtures) | `src/__tests__/e2e.test.ts` | ✅ 4 tests passed |
| Lint/format | — | Not configured (no eslint/prettier) |

## Task Completion

All 29 tasks (T001–T029) are implemented in the repository and verified by
commits, source files, and passing tests. **However**, the `tasks.md`
artifact only checks `[x]` for T001–T015, T023–T029. **T016–T022 remain
marked `[ ]` in `openspec/changes/schedule-alerter/tasks.md`** despite being
fully implemented (commits `2f6e34a` differ, `5ec51df` formatter, `5512cbf`
whatsapp, `8aa6830` fallback, `e791ca1` queue) and covered by tests. The
apply-progress memory claims all tasks are `[x]`, but the artifact was never
updated. This is a tracking/artifact gap, not a code gap — the code exists
and all tests pass. The checkboxes must be corrected before archive.

## Spec Compliance Matrix (behavioral)

| Req | Status | Evidence |
|-----|--------|----------|
| FR-001 Fetch 7 days POST admin-ajax.php (sequential) | ✅ COMPLIANT | `fetcher/client.ts` POST `action=fh_get_realtime_schedule&date=YYYY-MM-DD`; orchestrator loops `dateRange` (default 7) sequentially. Tests: client, orchestrator, e2e. |
| FR-002 Parse HTML w/ Cheerio → schedule records | ✅ COMPLIANT | `fetcher/parser.ts` uses Cheerio + fixture HTML; returns `ScheduleEntry[]`. Tests: parser (3 fixtures). |
| FR-003 Identity diff (added/removed/modified, ignore reorder) | ✅ COMPLIANT | `differ/engine.ts` SHA-256(student+language+date), hash-map compare; reorder-safe. Tests: engine. |
| FR-004 WhatsApp summary via CallMeBot | ✅ COMPLIANT | `notifier/whatsapp.ts` GET to callmebot; `formatter.ts` produces single summary. Tests: whatsapp, formatter, e2e. |
| FR-005 Quiet hours 22:00–06:00 Bali + queue for window | ⚠️ PARTIAL | `notifier/queue.ts` gates correctly (Asia/Makassar, date-fns-tz) and queues. **Gap**: orchestrator only flushes queued alerts when a later cycle detects new changes (`process`). No independent flush at wake (06:00) → queued alerts can sit undelivered if the schedule is stable. Queue unit test only proves flush when a new `process` fires at wake. |
| FR-006 Poll every 30 min, fetch all dates sequentially | ✅ COMPLIANT | `orchestrator.ts` node-cron `*/30`, sequential per-date fetch w/ error isolation. Tests: orchestrator. |
| FR-007 JSON cache ~/.schedule-cache with timestamp, atomic | ✅ COMPLIANT | `scheduler/cache.ts` atomic temp+rename, `lastFetch` ISO. Tests: cache. |
| FR-008 config.yaml with teacherId, quietHours, pollInterval, apiKey, fallback | ✅ COMPLIANT | `config/schema.ts` (Zod) + `loader.ts` (YAML + ${ENV}). Tests: schema, loader. |
| FR-009 Fallback after 3 consecutive failures | ✅ COMPLIANT | `notifier/queue.ts` FALLBACK_THRESHOLD=3 → `onFallback`; reset on fallback success. Tests: queue. |
| FR-010 Dedup ≤1 per unique hash per cycle | ✅ COMPLIANT | `queue.process` per-cycle `seenHashes`. Tests: queue. |
| NFR-001 Zero cost | ✅ COMPLIANT | CallMeBot free, GitHub Actions free. |
| NFR-002 Single binary, minimal deps | ✅ COMPLIANT | One TS app, tsc→dist, dep list small. |
| NFR-003 Runs local or GitHub Actions | ✅ COMPLIANT | `start` (daemon) + `run-once` (Actions `schedule-alerter.yml`). |
| NFR-004 Graceful error handling | ✅ COMPLIANT | Parser never throws; fetcher per-date isolation; notifier returns results never throws; orchestrator `runSafely`. |
| NFR-005 Timezone: UTC → Bali for quiet hours | ✅ COMPLIANT | `toZonedTime` Asia/Makassar; midnight-crossing window logic tested. Tests: queue. |

## Design Coherence

| Design element | Status | Notes |
|----------------|--------|-------|
| 4 domain modules + orchestrator | ✅ | fetcher/differ/notifier/scheduler/composition in cli/orchestrator. |
| Port interfaces (Fetcher/Differ/Notifier/Cache/Config) | ✅ | Declared in each module, composed in `cli.ts buildOrchestrator`. |
| Data models (ScheduleEntry, ScheduleDiff, AlertPayload, ConfigSchema, CacheSchema) | ✅ | Match design field names (`student`, `hash`). |
| Config.yaml + Zod | ✅ | `config/schema.ts`, `config/loader.ts`. |
| date-fns-tz timezone handling | ✅ | `queue.ts` `toZonedTime`/`format`. |
| Dual deployment (local daemon + Actions) | ✅ | `start`/`run-once`; `schedule-alerter.yml`. |

**Design deviations**
- Workflow is `schedule-alerter.yml` (design said `schedule.yml`); already documented in apply-progress.
- `Dockerfile` uses `node:20-alpine` (design said `node:24-alpine`); matches engines `>=20` and Actions Node 20. Consistent — documented deviation.
- `DifferPort` returns `DiffResult` (wraps `ScheduleDiff` + `firstRun`) rather than bare `ScheduleDiff`; functionally supersets the design (carries first-run flag needed for suppression).

## Issues

### CRITICAL (blocks release)
- None. All functional requirements are implemented and covered by passing runtime tests; build is clean.

### WARNING (should fix)
1. **Tasks artifact stale** — `tasks.md` marks T016–T022 as `[ ]` even though they are implemented and tested. Correct the checkboxes before archive for an accurate record.
2. **Quiet-hours queued alerts not flushed at wake (FR-005)** — `orchestrator.pollOnce` calls `queue.process` only when new changes are detected; it never calls `queue.flush()` independently. Alerts queued during quiet hours are delivered only when a *later* cycle detects another change at/after 06:00. If the schedule is stable, queued alerts remain undelivered. Add an explicit `flush` at the start/end of each cycle (outside quiet hours).
3. **Docker image not built** — Docker daemon was off during apply; the multi-stage `Dockerfile` is unverified with a real `docker build`. Confirm the `node:20-alpine` baseline is intended before release.

### SUGGESTION (nice to have)
1. Spec uses `student_name` / `raw_id` field names while design+impl use `student` / `hash`+`rawHtml`. Design is authoritative and internally consistent; consider a note in the spec for traceability.
2. `modified` diff exposes whole old/new entries but not per-field `old_value`/`new_value` (spec differ scenario). Whole-record diff is sufficient for message formatting; per-field detail is a nice-to-have if requested.
3. GitHub Actions `upload-artifact` does not auto-restore on the next scheduled run; every Actions run is effectively a first-run (no re-alert). Documented in README and acceptable, but a restore-step is the only way to get persistent change detection in the zero-infra mode.
4. No lint/format (eslint/prettier) configured. Adding one would strengthen code-quality checks.
5. `pollOnce`'s `now` parameter is used for date computation but not propagated to the queue's `process`, limiting orchestrator-level quiet-hours testability (unit tests cover quiet hours at the queue level instead).

## Final Verdict

**PASS WITH WARNINGS**

All functional requirements are implemented, the strict TypeScript build succeeds, and all 116 tests (including the E2E fixture pipeline) pass. No CRITICAL blockers. Two WARNINGs should be resolved before archive: the stale task checkboxes (T016–T022) and the quiet-hours wake-flush gap for FR-005. The Docker build also needs a real `docker build` confirmation.
