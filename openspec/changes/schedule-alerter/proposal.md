# Proposal: Schedule Alerter

## Intent

Marcos (Spanish tutor at Ngobrol Yuk) manually checks the school website 2-3 times/day for schedule changes. Missed changes cause unhappy students and last-minute scrambles. This change creates an automated scraper + WhatsApp alert system that polls the school's WordPress AJAX endpoint, detects actual schedule diffs, and sends WhatsApp notifications — saving ~10 min/day and eliminating missed class changes.

## Scope

### In Scope
- HTTP scraper targeting `admin-ajax.php` endpoint (verified, no auth required)
- HTML parser (Cheerio) extracting class sessions into structured records
- JSON file cache for last-known schedule state
- Diff engine: detects added, removed, and modified classes (SHA-256 identity per student+language+date)
- WhatsApp alerts via CallMeBot HTTP API (text-only, free tier)
- node-cron scheduling with configurable timezone support
- Quiet hours window (configurable, no alerts during off-hours)
- Deduplication: max 1 alert per change event per poll cycle
- `.env`-based configuration (8 vars)

### Out of Scope
- Multi-teacher support (single teacher only)
- Web dashboard or UI
- Historical analytics or reporting
- Mobile app
- SMS or email fallback channels (file log only)
- WhatsApp Business API or Twilio (cost vs. simplicity tradeoff — deferred)

## Capabilities

### New Capabilities
- `schedule-fetcher`: HTTP POST to WordPress AJAX endpoint, returns parsed class session records for a date range
- `schedule-differ`: Compares fetched schedule against cached state, produces change set with change_type per record
- `whatsapp-notifier`: Sends formatted alert messages via CallMeBot API with retry logic
- `schedule-scheduler`: node-cron-driven polling loop with timezone support and quiet hours

### Modified Capabilities
None — greenfield project.

## Approach

**Scraping**: Direct HTTP POST (axios) to `admin-ajax.php` with `action=fh_get_realtime_schedule&date=YYYY-MM-DD`, one request per day. Parse HTML response with Cheerio. No headless browser needed.

**Diff**: SHA-256 hash of `(student_name, language, class_date)` as identity. Compare current fetch against `data/schedule_cache.json`. Produce `change_type: added | removed | modified` per record.

**Delivery**: CallMeBot HTTP GET API — free, personal use, no ban risk. Retry 2x on failure, fallback to file logging.

**Scheduling**: `node-cron` in-process. Configurable interval (default `*/10 6-22 * * *`), timezone from env var, quiet hours suppression.

## Affected Areas

| Area | Impact | Description |
|------|--------|-------------|
| `src/index.js` | New | Entry point, orchestrates fetch → diff → notify |
| `src/fetcher.js` | New | HTTP calls to WordPress AJAX endpoint |
| `src/parser.js` | New | Cheerio-based HTML extraction |
| `src/comparator.js` | New | Diff engine with SHA-256 identity |
| `src/notifier.js` | New | CallMeBot WhatsApp delivery |
| `src/scheduler.js` | New | node-cron scheduling + quiet hours |
| `src/logger.js` | New | Structured console/file logging |
| `data/schedule_cache.json` | New | Last-known schedule state (gitignored) |
| `.env` | New | Configuration (gitignored) |

## Risks

| Risk | Likelihood | Mitigation |
|------|------------|------------|
| WordPress endpoint requires auth in the future | Medium | Detect 401/403, send WhatsApp alert to Marcos |
| HTML structure changes (Elementor update) | Medium | Graceful parser failure + alert; selector config via env |
| CallMeBot service outage | Low-Med | Retry 2x, fallback to file log, alert on persistent failure |
| Timezone mismatch (server vs Argentina) | Low | Confirm timezone in setup; use `America/Argentina/Buenos_Aires` default |
| Multiple changes per poll cycle | Low | Batch into single WhatsApp message |

## Rollback Plan

1. Stop the cron process (or kill node)
2. Delete `data/schedule_cache.json` — next run rebuilds from scratch
3. Revert code via git
4. No data migration needed — no database, no stateful external systems

## Dependencies

- Node.js v24.16.0+
- npm packages: axios, cheerio, node-cron, dotenv, callmebot-notifier
- WhatsApp number with CallMeBot API key (free registration required)
- Network access to `ngobrolyuk.com` and `api.callmebot.com`

## Success Criteria

- [ ] Scraper fetches and parses 7 days of schedule data from the WordPress endpoint
- [ ] Diff engine correctly identifies added, removed, and modified classes
- [ ] WhatsApp message received with accurate change details
- [ ] Quiet hours respected (no alerts between configured times)
- [ ] Deduplication works: same change does not trigger multiple alerts
- [ ] Process runs continuously without manual restart for 24+ hours
- [ ] Graceful degradation: file-log fallback when WhatsApp fails

## Proposal Question Round

These questions aim to uncover business rules before spec phase:

1. **Quiet hours**: What hours should suppress alerts? Default `22:00-06:00` Argentina time? Or different?
2. **Alert frequency**: Every 10 minutes during active hours, or would a less frequent check (every 30 min, hourly) be sufficient?
3. **Change detail level**: Should alerts show the full diff (old → new for modified classes), or just "X changed"?
4. **Multiple date range**: 7 days or 14 days ahead? Does it matter for your planning horizon?
5. **Fallback behavior**: If WhatsApp fails for 3+ consecutive cycles, what should happen? Log only, or try another channel?
