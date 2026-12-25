# Exploration: Schedule Alerter — Personal Teacher Schedule Scraper + WhatsApp Alert

**Change**: `schedule-alerter`
**Date**: 2026-09-01
**Phase**: explore
**Status**: complete (v2 — deep comparison added 2026-09-02)

---

## Current State

**Greenfield project** — empty folder with only `openspec/` scaffolding (config.yaml, empty specs, empty changes). No code, no package.json, no dependencies installed. The user is Marcos Lopez, a Spanish tutor at "Ngobrol Yuk" (ngobrolyuk.com), an Indonesian language school.

**External data source**: The school publishes class schedules on a public WordPress + Elementor site. The schedule table is loaded via AJAX, NOT present in static HTML. There is NO public API — only an undocumented `admin-ajax.php` endpoint that currently works without authentication.

---

## Verified Findings (Endpoint Probing Results)

### Endpoint

```
POST https://ngobrolyuk.com/wp-admin/admin-ajax.php
Content-Type: application/x-www-form-urlencoded
Body: action=fh_get_realtime_schedule&date=YYYY-MM-DD
```

- **Auth**: None required (no nonce, no cookie). This may change if WordPress security tightens.
- **Date param**: Single date only. Range format (`2026-09-01,2026-09-02`) is silently ignored (returns today's data). One request per day required for 7-day window.
- **Response**: Full HTML fragment (~130-290KB per day). Status 200 on all tested dates.
- **Class counts**: Sep 01: 162 (today), Sep 02: 156, Sep 03: 170, Sep 08: 72. Weekend/past dates likely have fewer.

### Response Structure (Verified)

```html
<div class="fh-table-row fh-item" data-status="next|ongoing|done|postponed|reschedule" role="row">
  <div class="fh-cell-waktu" role="cell">
    <span class="fh-cell-time">HH:MM - HH:MM</span>
    <span class="fh-cell-meta">
      <span class="fh-cell-date">Day, DD Mon</span>
      <span class="fh-cell-dur">Xh Ym</span>
    </span>
  </div>
  <div class="fh-cell-siswa" role="cell">StudentName</div>
  <div class="fh-cell-tutor" role="cell">
    <a href="...tutor/marcos-lopez/" class="fh-tutor-pill" title="TutorName">
      <span class="fh-tutor-pill-name">TutorName</span>
    </a>
  </div>
  <div class="fh-cell-bahasa-wrap" role="cell">
    <span class="fh-lang-badge fh-lang-spanish">Spanish</span>
  </div>
  <div class="fh-cell-status-wrap" role="cell">
    <span class="fh-status-badge fh-badge-next">Selanjutnya</span>
  </div>
</div>
```

### CSS Selectors (Confirmed)

| Data | Selector | Example |
|------|----------|---------|
| Row wrapper | `div.fh-table-row.fh-item` | 162 rows for Sep 01 |
| Time range | `.fh-cell-time` | "12:00 - 13:00" |
| Date | `.fh-cell-date` | "Sel, 01 Sep" |
| Student | `.fh-cell-siswa` | "Mikha" or "A1.1 SPANISH AGUSTUS GROUP A" |
| Tutor name | `.fh-tutor-pill-name` | "Marcos Lopez" |
| Language | `.fh-lang-badge` | "Spanish" |
| Raw status | `[data-status]` attribute | `next`, `ongoing`, `done`, `postponed`, `reschedule` |
| Duration | `.fh-cell-dur` | "1j", "1j 30m" |

### Status Values Observed

| `data-status` | Badge Label | When Seen | Frequency |
|---------------|-------------|-----------|-----------|
| `done` | Selesai | Today (past classes) | 97/162 on Sep 01 |
| `ongoing` | Berlangsung | Today (current class) | 5/162 on Sep 01 |
| `next` | Selanjutnya | Today (upcoming) + all future dates | 148/156 on Sep 02, 72/72 on Sep 08 |
| `postponed` | Ditunda | Any date (cancelled/rescheduled) | 60/162 on Sep 01, 8/156 on Sep 02 |
| `reschedule` | Dijadwalkan Ulang | Not observed in 3-day probe | 0 in tested dates |

### Marcos Lopez's Classes Verified

**Sep 01 (4 classes)**:
1. 12:00–13:00 Mikha — done
2. 13:00–14:00 Cicilia Alam — postponed
3. 14:00–15:00 Geby Lyn — done
4. 18:00–19:00 Prita Dita Priambodo — done

**Sep 02 (6 classes)**:
1. 10:00–11:00 Geby Lyn — next
2. 11:00–12:00 Cicilia Alam — next
3. 12:00–13:00 Evelyn Singgih — next
4. 13:00–14:00 Ni Luh Ade melawati — next
5. 14:00–15:00 Danu (Priya Danu Putranto Priambodo) — next
6. 19:30–21:00 A1.1 SPANISH AGUSTUS GROUP A — next (group class, 1.5h)

### Confirmed Absences

- **NO class/meeting links** inside rows (no Zoom, Google Meet, or any session URLs). Only tutor profile links exist.
- **NO proficiency level field** — levels (A1, A2, etc.) appear only as prefixes in group class names within the student name field (e.g., "A1.1 SPANISH AGUSTUS GROUP A"). Individual tutoring sessions have no level data at all.
- **NO separate professor field** — must be extracted from `fh-tutor-pill-name` for filtering.
- **NO batch/range date support** — must make 7 separate HTTP requests for a 7-day window.

---

## Deep Comparison Analysis

### 1. Scraping Strategy

| Approach | How It Works | Pros | Cons | Effort |
|----------|-------------|------|------|--------|
| **Direct API + Cheerio** (recommended) | HTTP POST to admin-ajax.php, parse HTML response with cheerio | Zero browser overhead (~50MB vs 400MB+), fast (<1s per request), works on any host, no JS rendering needed, 8 requests = ~2MB total | HTML selectors break if Elementor/theme updates, undocumented endpoint may change | Low |
| **Playwright/Puppeteer** | Launch headless Chromium, navigate to schedule page, wait for AJAX render, extract DOM | Mirrors real browser exactly, auto-handles JS changes | 400-500MB RAM per session, slow cold start (5-10s), overkill for a known AJAX endpoint, harder to deploy on constrained hosts | Medium |
| **Browser extension approach** | Marcos runs a browser extension that scrapes and sends alerts | Zero server cost, works with any site changes | Requires Marcos to keep browser open, unreliable, no automated scheduling | Low (but fragile) |

**Verdict**: Direct API + Cheerio is the clear winner. The endpoint is verified public, returns parseable HTML, and doesn't need JS execution. Playwright adds 10x resource overhead for zero benefit here.

---

### 2. Scheduling Strategy

| Approach | How It Works | Pros | Cons | Effort |
|----------|-------------|------|------|--------|
| **node-cron (in-process)** | `node-cron` package runs cron expressions inside a long-running Node.js process | Simplest setup, timezone support built-in, ~3M weekly npm downloads, zero external dependencies | Requires a persistent host (VPS/Docker), dies if process crashes, no built-in retry/history | Low |
| **GitHub Actions schedule** | `.github/workflows/` YAML with `on: schedule: cron:`, calls an HTTP endpoint | Free (public repos), no server needed, built-in execution history and logs | UTC-only (no timezone), 5-min minimum interval, can delay 5-15min under load, auto-disables after 60 days inactivity, requires an HTTP endpoint to call | Low |
| **Vercel Cron** | `vercel.json` cron triggers API routes | Integrated with Next.js, HMAC auth built-in, dashboard visibility | Hobby: 1x/day only, Pro: 1x/hour minimum ($20/mo), 10-60s timeout, no timezone config, requires Next.js or similar framework | Medium |
| **system cron (crontab)** | OS-level crontab runs `node src/index.js` | Zero dependencies, rock-solid, works everywhere, no framework needed | UTC-only (manual timezone conversion), no built-in logging, manual setup per machine | Low |
| **PM2 cron restart** | PM2 process manager with `--cron-restart "0 5 * * *"` | Keeps process alive, auto-restart on crash, cron built-in | Adds PM2 dependency, more ops overhead than needed for a personal tool | Low |

**Recommended**: **node-cron** for development simplicity. Deploy as a long-running process on a cheap VPS ($3-5/mo) or even a local machine with PM2 for crash recovery. For the MVP, `node-cron` with a 6-field cron expression (with seconds) is more than sufficient.

**Hybrid option**: Use GitHub Actions as a "poor man's cron" — schedule a workflow that runs `node src/index.js` directly (not HTTP endpoint). This avoids needing a persistent host entirely, at the cost of 5-15min scheduling jitter.

---

### 3. WhatsApp Delivery

| Option | How It Works | Pros | Cons | Cost | Effort |
|--------|-------------|------|------|------|--------|
| **CallMeBot** (recommended) | HTTP GET to `api.callmebot.com/whatsapp.php` with phone + apikey + text | Free, zero setup beyond API key activation, single HTTP call, well-documented | Text only (no images/buttons), rate-limited (5-10s between messages), third-party with no SLA, "bot full" errors possible, personal use only | Free | Low |
| **callmebot-notifier npm** (recommended wrapper) | `callmebot-notifier` package wraps CallMeBot with retry, fallback, severity routing, templates | Built-in retry/fallback/multi-channel, `fromEnv()` for quick setup, GitHub Action available, covers WhatsApp + Telegram + email as fallback | Same CallMeBot limitations underneath, new package (2026) | Free | Low |
| **Twilio WhatsApp API** | Official BSP, REST API, template-based messaging | Fully ToS-compliant, no ban risk, SLA, delivery receipts | $0.005/message + Meta template fees, requires Business Verification (days-weeks), template approval required for outbound, overkill for personal alerts | ~$5-15/mo for daily alerts | High |
| **WhatsApp Business Cloud API** (direct) | Meta's Graph API, `POST graph.facebook.com/v18.0/{phone_id}/messages` | Official, free sandbox, no ban risk | Requires WABA + Business Verification + phone number migration (can't use same number for personal WA), template approval, 24h customer service window restriction | Free sandbox, then per-template pricing | High |
| **Baileys** | Unofficial WebSocket client, no browser needed | Free, lightweight (~50MB RAM), full message flexibility | **Violates WhatsApp ToS**, number can be permanently banned, requires persistent session management (QR scan), no SLA, community-maintained (forks) | Free (but number at risk) | Medium |
| **whatsapp-web.js** | Unofficial Puppeteer-driven WhatsApp Web automation | Free, simpler API than Baileys | **Violates WhatsApp ToS**, 400-500MB RAM per session, Chromium dependency, same ban risk, harder to deploy | Free (but number at risk) | Medium |
| **Whapi.Cloud** | Hosted WhatsApp API, fixed monthly pricing | Full API (messages, media, groups), no per-message fees, free sandbox | $29/mo minimum, overkill for personal alerts, third-party with no SLA | $29/mo | Medium |

**Key insight for this use case**: This is a PERSONAL tool sending ~5-10 alerts/day to ONE number (Marcos's own). The constraints are:
- **Volume**: Very low (< 20 messages/day)
- **Destination**: Always the same number (self-alerts)
- **Content**: Plain text only (schedule changes in Spanish)
- **Reliability**: Nice-to-have, not mission-critical (logging catches failures)
- **Ban risk**: Tolerable for a personal number (it's just alerts, not business messaging)

**Verdict**: **CallMeBot via `callmebot-notifier`** is the clear winner for MVP:
- Free, zero infrastructure
- Built-in retry + fallback (can add Telegram or email as fallback channel)
- 5-10s rate limit is fine for non-real-time alerts
- If CallMeBot dies, the script logs to file and continues

The ban risk is irrelevant: CallMeBot is a legitimate third-party service, not an unofficial client. The risk is CallMeBot's service availability, not WhatsApp account bans. For added resilience, `callmebot-notifier` supports multi-channel fallback (e.g., WhatsApp primary, Telegram backup, email tertiary).

---

### 4. Change Detection

The existing analysis in Issues 1-2 and Issue 10 is comprehensive. Key decisions:

**Stable ID**: `SHA-256(student + language + date)` — a class is an event on a specific day with a specific student. Moving to another day = cancel + rebook.

**Detection types**:
| Change Type | Current vs Cache | Alert Trigger |
|-------------|-----------------|---------------|
| `added` | ID in current, not in cache | New class booked |
| `removed` | ID in cache, not in current | Class cancelled |
| `time_changed` | Same ID, different time_start/time_end | Rescheduled |
| `status_changed` | Same ID, different source_status | Only if status → `postponed` or `reschedule` |
| `unchanged` | Identical | No alert |

---

### 5. Persistence Strategy

| Option | How It Works | Pros | Cons | Effort |
|--------|-------------|------|------|--------|
| **JSON file** (recommended) | `data/schedule_cache.json` — map keyed by class ID | Zero dependencies, human-readable for debugging, `fs.readFileSync/writeFileSync` is fine for this scale, gitignore-safe (already in .gitignore) | No atomic writes (crash mid-write = corruption), no concurrent access safety, no query capability | Low |
| **SQLite** (via `better-sqlite3`) | `data/schedule.db` — single-file relational DB | Atomic writes, crash-safe (WAL mode), query capability for reports, single-file like JSON | Adds dependency, overkill for a cache of ~20 entries, requires schema migration if structure changes | Medium |
| **Redis** | In-memory key-value store | Fast, built-in TTL/expiry, atomic operations | Requires running Redis server, overkill for personal tool, data lost on restart (need persistence config) | High |
| **In-memory only** | `let cache = {}` in process memory | Zero I/O, fastest possible | Lost on process restart, no audit trail, can't debug historical runs | Low (but fragile) |

**Verdict**: **JSON file** is perfect for this scale. The cache will contain ~4-6 classes/day × 7 days = ~20-42 entries. A single `writeFileSync` after all changes are computed is atomic enough — if it crashes mid-write, the worst case is losing one run's cache (next run rebuilds from scratch). For production hardening, wrap in `try/catch` with a backup file.

**Atomic write pattern** (recommended):
```js
const tmp = cachePath + '.tmp';
fs.writeFileSync(tmp, JSON.stringify(cache, null, 2));
fs.renameSync(tmp, cachePath); // atomic on most filesystems
```

---

### 6. Configuration

| Option | How It Works | Pros | Cons | Effort |
|--------|-------------|------|------|--------|
| **`.env` + `dotenv`** (recommended) | `WHATSAPP_PHONE`, `WHATSAPP_APIKEY`, `TUTOR_NAME`, `TIMEZONE`, etc. in `.env` | Standard Node.js pattern, zero config framework, already in .gitignore | No validation, no defaults, typos cause runtime errors | Low |
| **`.env` + `zod` validation** | Same as above + Zod schema to validate env vars at startup | Type-safe, catches errors early, documents expected config in code | Adds Zod dependency (though it's tiny) | Low |
| **`config.json`** | Separate config file | Easy to edit manually, no env vars | Not gitignore-friendly (must exclude), no env-specific overrides | Low |
| **`convict` / `nconf`** | Config framework with schema, defaults, env overrides | Full-featured, production-ready | Massive overkill for a personal tool with 5-6 config values | Medium |

**Verdict**: **`.env` + `dotenv`** with optional Zod validation. The config surface is tiny:

```env
WHATSAPP_PHONE=+5491123456789
WHATSAPP_APIKEY=123456
TUTOR_NAME=Marcos Lopez
FETCH_DAYS=7
CHECK_INTERVAL_CRON=*/10 * 6-22 * * *
SUMMARY_CRON=0 5 * * *
USER_TIMEZONE=America/Argentina/Buenos_Aires
LOG_LEVEL=info
```

---

### 7. Error Handling & Retries

| Failure Mode | Detection | Response |
|-------------|-----------|----------|
| HTTP non-200 from ngobrolyuk.com | Status code check | Retry 3x with exponential backoff (1s, 2s, 4s), alert via WhatsApp on persistent failure |
| Empty HTML (no `fh-table-row.fh-item` rows) | Zero matched elements | Warn but treat as valid (school might have no classes that day) |
| HTML structure change (missing selectors) | Cheerio can't find expected elements | Log raw HTML snippet to file, alert via WhatsApp ("Schedule site changed — needs update"), skip that day |
| Network timeout | Axios 10s timeout | Retry 3x, then alert and continue |
| Rate limiting (429) | HTTP 429 status | Back off 30s, retry, alert if persistent |
| Invalid date in response | Response date != requested date | Log warning, use response date |
| Parse error (bad HTML) | Exception during cheerio extraction | Log error, skip that day, continue with other days |
| CallMeBot failure | Non-"Message queued" response | Retry 2x with 5s delay, fallback to file logging, continue |
| Cache corruption (JSON parse error) | `JSON.parse` throws | Delete cache, rebuild from scratch on next run, log warning |
| Process crash mid-write | Checksum or `.tmp` rename pattern | Use atomic write (write to `.tmp`, then `rename`), backup old cache before overwrite |

---

## Recommended Stack

```
ngobrol-yuk-scraper/
├── src/
│   ├── index.js          # Entry point — orchestrates fetch → parse → diff → alert
│   ├── fetcher.js         # HTTP calls to ngobrolyuk.com (axios)
│   ├── parser.js          # Cheerio HTML extraction → ScheduleEntry[]
│   ├── comparator.js      # Diff current vs cache, compute change_types
│   ├── notifier.js        # WhatsApp alerts via callmebot-notifier
│   └── logger.js          # Structured logging (console + file)
├── data/
│   └── schedule_cache.json  # Last-known schedule (gitignored)
├── logs/                    # Execution logs (gitignored)
├── .env                     # Configuration (gitignored)
├── .env.example             # Documented config template
├── package.json
└── README.md
```

### Dependencies (minimal)

| Package | Purpose | Size | Why |
|---------|---------|------|-----|
| `axios` | HTTP client | ~13KB | Retry/timeout built-in, widely used |
| `cheerio` | HTML parsing | ~50KB | jQuery-like API for server-side DOM, battle-tested |
| `node-cron` | Cron scheduling | ~15KB | Standard Node.js cron, timezone support |
| `dotenv` | Env loading | ~2KB | Standard .env support |
| `callmebot-notifier` | WhatsApp alerts | ~20KB | Retry/fallback/multi-channel, wraps CallMeBot |
| `winston` (optional) | Structured logging | ~100KB | Better than console.log for file rotation |

**Total footprint**: ~200KB of dependencies. Extremely lightweight.

---

## Risks and Unknowns

| # | Risk | Severity | Likelihood | Mitigation |
|---|------|----------|------------|------------|
| 1 | **WordPress endpoint requires auth** | High | Medium | Detect non-200, alert immediately, fallback to Playwright scraping |
| 2 | **HTML structure changes** | Medium | Medium | Validate selectors per run, alert on missing elements |
| 3 | **CallMeBot service outage** | Medium | Low-Medium | Retry + file logging, add Telegram/email as fallback channel |
| 4 | **Timezone not confirmed** | Low | Low | Use env var, default to `America/Argentina/Buenos_Aires`, easy to change |
| 5 | **`reschedule` status behavior** | Low | Low | Not observed in 3-day probe; treat same as `postponed` for alerts |
| 6 | **Rate limiting from ngobrolyuk.com** | Low | Very Low | 8 requests/day is negligible; add 1s delay between requests as courtesy |
| 7 | **User's WhatsApp number format** | Low | Low | Argentina format: `+549XXXXXXXXXX` — verify during setup |
| 8 | **Node.js v24 compatibility** | Very Low | Very Low | All chosen deps support Node 18+, should be fine on v24 |

---

## Suggested First-Slice Scope (MVP)

### Slice 1: Fetch + Parse + Log (no alerts)

**Goal**: Prove the scraping pipeline works end-to-end.

**Scope**:
- `src/fetcher.js` — POST to ngobrolyuk.com, return raw HTML
- `src/parser.js` — Cheerio extraction, filter by `TUTOR_NAME`, return `ScheduleEntry[]`
- `src/logger.js` — Console + file logging
- `src/index.js` — Fetch today's schedule, parse, log results
- `.env.example` with all config vars
- Manual run: `node src/index.js` → prints today's Marcos classes

**Verification**: Run manually, check console output matches known schedule (e.g., Sep 02: 6 classes). Compare against endpoint probe data.

### Slice 2: Cache + Compare

**Goal**: Persist schedule and detect changes.

**Scope**:
- `data/schedule_cache.json` — load/save
- `src/comparator.js` — diff current vs cache, produce `change_type` per entry
- `src/index.js` — fetch 7-day window, compare against cache, log changes, write new cache
- Atomic write pattern (`.tmp` + `rename`)
- Cache corruption recovery (delete + rebuild)

**Verification**: Run twice in sequence. Second run should show "unchanged" for all entries. Manually edit cache to simulate a removal — verify detection.

### Slice 3: WhatsApp Alerts

**Goal**: Deliver change notifications via WhatsApp.

**Scope**:
- `src/notifier.js` — `callmebot-notifier` wrapper with retry + fallback
- Message templates in Spanish (added/removed/time_changed/status_changed)
- Rate limiting (5s between messages)
- Fallback to file logging on delivery failure
- Morning summary message (all today's classes)

**Verification**: Manually trigger with a fake change, confirm WhatsApp delivery. Test CallMeBot failure path (wrong apikey → falls back to log).

### Slice 4: Cron Scheduling

**Goal**: Automated daily checks.

**Scope**:
- `node-cron` integration in `src/index.js`
- Two cron schedules: daily summary (05:00 WIB) + change detection (every 2h, 06:00-22:00 WIB)
- PM2 config for process management (optional)
- Graceful shutdown handling

**Verification**: Let it run for 24h, verify both cron triggers fire, verify logs.

---

## Architectural Decisions (Summary)

| Decision | Choice | Rationale |
|----------|--------|-----------|
| Scraping | Direct API + Cheerio | Verified endpoint, no browser needed, 10x less resource usage |
| Scheduling | node-cron (in-process) | Simplest, timezone support, works on any persistent host |
| WhatsApp | CallMeBot via callmebot-notifier | Free, retry/fallback built-in, personal use only |
| Persistence | JSON file with atomic write | Zero dependencies, human-readable, ~20 entries scale |
| Config | .env + dotenv | Standard pattern, 8 config vars total |
| Identity | SHA-256(student + language + date) | Correct semantics: date change = cancel + rebook |
| Status model | source_status (raw) + change_type (computed) | Clean separation of scraped data vs alert logic |
| Language | English keys, Spanish messages | Technical artifacts in English, user-facing in Spanish |
| Timezone | Store WIB, display user-local | Preserve source of truth, convert for readability |
| Error handling | Retry 3x + alert + continue | Resilient: one failure doesn't block other days |

---

## Ready for Proposal

**Yes** — all critical questions answered. The endpoint is verified, selectors confirmed, data structure mapped, approach comparisons completed with concrete recommendations. The recommended stack is minimal (6 deps, ~200KB), the 4-slice MVP is well-scoped, and risks are documented with mitigations. Ready for `sdd-propose`.
