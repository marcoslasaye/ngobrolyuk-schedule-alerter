# Design: Schedule Alerter

## Technical Approach

Single-process Node.js/TypeScript application. Four domain modules (fetcher, differ, notifier, scheduler) communicate through typed port interfaces. A central orchestrator orchestrates each poll cycle: fetch 7 days → diff against cache → alert changes → persist state. Runs either as a local daemon (node-cron) or as a one-shot GitHub Actions workflow.

## Architecture Decisions

| Decision | Alternatives | Tradeoff | Choice | Rationale |
|----------|-------------|----------|--------|-----------|
| **Language** | JS (proposal) | TS adds build step but catches type errors at compile time | TypeScript | Safer diff logic, better IDE support, clearer port interfaces |
| **Config format** | `.env` (proposal) | `.env` is flat, no validation; YAML supports nested structs + Zod schema | `config.yaml` + Zod | Structured config for quietHours, fallback channels; startup validation prevents runtime surprises |
| **Runtime** | GitHub Actions cron | Free, no server, but cold start + 10 min job limit | **Dual: local daemon + Actions `run-once`** | Local for reliability; Actions as zero-infra option |
| **HTTP client** | node-fetch, got | axios is mature, widely used | axios | Already in proposal deps; good timeout/retry support |
| **Diff identity** | Position-based | Reordering triggers false changes | SHA-256 hash (student+language+date) | Spec requires identity-based diff; immune to reordering |
| **Notification** | CallMeBot (proposal) | Free, personal use, no ban risk | CallMeBot + email/Telegram fallback | Matches proposal scope; fallback added per spec |

## Data Flow

```
cli.ts ──→ orchestrator.ts
              │
              ├─→ fetcher/client.ts ──→ WP AJAX endpoint (×7 dates)
              │         │
              │         ▼
              │    fetcher/parser.ts ──→ ScheduleEntry[]
              │
              ├─→ differ/engine.ts ──→ ScheduleDiff { added, removed, modified }
              │         │
              │         ▼
              ├─→ cache.ts ──→ load previous state / save current
              │
              ├─→ notifier/queue.ts ──→ quiet hours check + dedup
              │         │
              │         ▼
              ├─→ notifier/whatsapp.ts ──→ CallMeBot API
              │         │ (on 3 consecutive failures)
              │         ▼
              └─→ notifier/fallback.ts ──→ email / Telegram / file log
```

## Module Structure

```
src/
├── config/
│   ├── schema.ts          # Zod schema for config.yaml
│   └── loader.ts          # Read YAML, validate, export ConfigSchema
├── fetcher/
│   ├── client.ts          # HTTP POST to admin-ajax.php, retry 3× w/ backoff
│   ├── parser.ts          # Cheerio HTML → ScheduleEntry[]
│   └── types.ts           # ScheduleEntry, RawScheduleResponse
├── differ/
│   ├── engine.ts          # SHA-256 identity hash + add/remove/modify diff
│   └── types.ts           # ScheduleDiff, ChangeEvent, ChangeType
├── notifier/
│   ├── whatsapp.ts        # CallMeBot HTTP GET client, retry 2×
│   ├── fallback.ts        # Email (nodemailer) / Telegram (fetch)
│   ├── formatter.ts       # AlertPayload → WhatsApp text string
│   ├── queue.ts           # Quiet hours gate + per-hash dedup
│   └── types.ts           # AlertPayload, ChangeSummary, DeliveryResult
├── scheduler/
│   ├── orchestrator.ts    # Main loop: fetch all dates → diff → alert
│   ├── cache.ts           # JSON file R/W at ~/.schedule-cache/
│   └── types.ts           # CacheSchema, PollResult
├── cli.ts                 # Entry: start | run-once | test-config
└── index.ts               # Re-exports for test harness
```

## Interfaces (Port Contracts)

```typescript
// fetcher/types.ts
interface ScheduleEntry {
  date: string;           // YYYY-MM-DD
  time: string;           // HH:mm
  student: string;
  level: string;          // e.g. "Intermediate"
  language: string;
  status: string;         // confirmed | pending | cancelled
  rawHtml?: string;       // optional, for debugging
  hash: string;           // SHA-256(student + language + date)
}

// Port interfaces
interface FetcherPort {
  fetch(date: string): Promise<ScheduleEntry[]>;
}

interface DifferPort {
  diff(old: ScheduleEntry[], current: ScheduleEntry[]): ScheduleDiff;
}

interface NotifierPort {
  send(alert: AlertPayload): Promise<DeliveryResult>;
}

interface CachePort {
  load(): CacheSchema;
  save(schema: CacheSchema): void;
}

interface ConfigPort {
  load(): ConfigSchema;
}
```

## Key Data Models

```typescript
interface ScheduleDiff {
  added: ScheduleEntry[];
  removed: ScheduleEntry[];
  modified: { old: ScheduleEntry; new: ScheduleEntry }[];
}

interface AlertPayload {
  changes: ChangeSummary[];
  timestamp: string;       // ISO-8601 UTC
  dateRange: { start: string; end: string };
}

interface ChangeSummary {
  type: 'added' | 'removed' | 'modified';
  class: ScheduleEntry;
  detail: string;          // human-readable summary
}

interface CacheSchema {
  entries: ScheduleEntry[];
  lastPoll: string;        // ISO-8601 UTC
}

interface ConfigSchema {
  teacherId: string;
  dateRange: number;       // default 7
  quietHours: { start: string; end: string; tz: string };
  pollIntervalMs: number;  // default 1800000 (30 min)
  whatsapp: {
    provider: 'callmebot';
    apiKey: string;
    phone: string;
  };
  fallback: {
    type: 'email' | 'telegram' | 'none';
    config: Record<string, string>;
  };
  cachePath: string;       // default ~/.schedule-cache/
}
```

## Error Handling

| Layer | Strategy |
|-------|----------|
| **Fetcher** | 3 retries, exponential backoff (1s → 2s → 4s). Fail date but continue others. 10s timeout per request. |
| **Parser** | 0 entries → warn + return `[]`. Selector mismatch → warn + return `[]`. Never throws. |
| **Differ** | Corrupt/missing cache → treat as first run (all `added`, suppress alert). |
| **Notifier** | WhatsApp failure → queue + retry next cycle. 3 consecutive → trigger fallback. Fallback success resets counter. |
| **Orchestrator** | try/catch per date; log + continue. Never crash the loop. Top-level catch logs + continues next cycle. |

## Timezone Handling

- Server timestamps: stored as ISO-8601 UTC in cache
- Quiet hours check: convert UTC → `Asia/Makassar` (UTC+8) using `date-fns-tz`'s `utcToZonedTime`
- Display in alerts: formatted in Bali time for Marcos's reference
- Config `quietHours.start/end`: interpreted in the configured `tz` (default `Asia/Makassar`)

## Configuration

`config.yaml` at project root or `~/.schedule-alerter/config.yaml`:

```yaml
teacherId: "marcos"
dateRange: 7
pollIntervalMs: 1800000
quietHours:
  start: "22:00"
  end: "06:00"
  tz: "Asia/Makassar"
whatsapp:
  provider: "callmebot"
  apiKey: "${WHATSAPP_API_KEY}"    # env var interpolation
  phone: "${WHATSAPP_PHONE}"
fallback:
  type: "email"
  config:
    smtpHost: "smtp.gmail.com"
    to: "marcos@example.com"
cachePath: "~/.schedule-cache/"
```

Zod validates at startup. Missing required fields → exit code 1 with field name logged.

## Deployment

| Mode | Command | Notes |
|------|---------|-------|
| **Local daemon** | `npm start` | node-cron loop, runs forever |
| **GitHub Actions** | `npm run build && node dist/cli.js run-once` | cron: `*/30 * * * *`, handles cold start |
| **Docker** | `docker build -t schedule-alerter .` | Optional; multi-stage with `node:24-alpine` |

## File Changes

| File | Action | Description |
|------|--------|-------------|
| `package.json` | Create | Project metadata, scripts, dependencies |
| `tsconfig.json` | Create | TypeScript strict config, ES2022 target |
| `config.yaml` | Create | Default config template |
| `src/config/schema.ts` | Create | Zod schema for ConfigSchema |
| `src/config/loader.ts` | Create | YAML read + Zod validate |
| `src/fetcher/types.ts` | Create | ScheduleEntry, RawScheduleResponse |
| `src/fetcher/client.ts` | Create | HTTP POST with retry/backoff |
| `src/fetcher/parser.ts` | Create | Cheerio HTML extraction |
| `src/differ/types.ts` | Create | ScheduleDiff, ChangeEvent |
| `src/differ/engine.ts` | Create | SHA-256 identity + diff logic |
| `src/notifier/types.ts` | Create | AlertPayload, ChangeSummary, DeliveryResult |
| `src/notifier/whatsapp.ts` | Create | CallMeBot API client |
| `src/notifier/fallback.ts` | Create | Email/Telegram fallback |
| `src/notifier/formatter.ts` | Create | Alert text formatting |
| `src/notifier/queue.ts` | Create | Quiet hours gate + dedup |
| `src/scheduler/types.ts` | Create | CacheSchema, PollResult |
| `src/scheduler/orchestrator.ts` | Create | Main poll cycle |
| `src/scheduler/cache.ts` | Create | JSON file persistence |
| `src/cli.ts` | Create | CLI entry point |
| `src/index.ts` | Create | Public exports |
| `.github/workflows/schedule.yml` | Create | GitHub Actions cron (optional) |
| `Dockerfile` | Create | Optional Docker build |

## Testing Strategy

| Layer | What to Test | Approach |
|-------|-------------|----------|
| **Unit** | Parser (HTML fixtures), differ (hash + diff logic), formatter (message shape), config validation | Jest + vitest; fixture HTML files in `__fixtures__/` |
| **Integration** | Fetcher against real endpoint (recorded), notifier with mock API | Record HTTP fixtures with nock; mock CallMeBot responses |
| **E2E** | `run-once` with recorded HTML → verify alert payload shape | End-to-end with nock-recorded fixtures; assert DeliveryResult |

## Migration / Rollout

No migration — greenfield. First run suppresses alerts (all entries treated as `added` but not notified). Subsequent runs detect real changes.

## Open Questions

- None — all resolved in proposal Q&A and spec phase.
