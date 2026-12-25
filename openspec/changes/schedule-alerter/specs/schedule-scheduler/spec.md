# Schedule Scheduler Specification

## Purpose

Drive the polling loop with configurable frequency, enforce quiet hours in Bali timezone, manage JSON cache persistence, and handle configuration.

## Requirements

### Requirement: Poll every 30 minutes

The system SHALL execute a full poll cycle (fetch → diff → notify) every 30 minutes. The interval SHALL be configurable via `config.yaml` field `pollInterval` (string, cron expression, default `*/30 * * * *`).

#### Scenario: Default poll interval

- GIVEN no custom `pollInterval` in config
- WHEN the scheduler starts
- THEN the system executes a poll cycle at minute 0 and minute 30 of every hour

#### Scenario: Custom poll interval

- GIVEN `config.yaml` sets `pollInterval: "0 */2 * * *"` (every 2 hours)
- WHEN the scheduler starts
- THEN the system executes a poll cycle every 2 hours

### Requirement: Quiet hours enforcement

The system SHALL suppress WhatsApp alerts during quiet hours. Default quiet window: 22:00–06:00 Bali time (UTC+8). Quiet hours SHALL be configurable via `config.yaml` fields `quietHours.start` and `quietHours.end`.

When a change is detected during quiet hours, the system SHALL queue the alert and deliver it when the quiet window ends.

#### Scenario: Change detected during quiet hours

- GIVEN the current Bali time is 23:30
- AND quiet hours are 22:00–06:00
- WHEN a schedule change is detected
- THEN no WhatsApp message is sent
- AND the change is added to the quiet-hours queue
- AND when 06:00 arrives, queued alerts are delivered

#### Scenario: Change detected outside quiet hours

- GIVEN the current Bali time is 14:00
- WHEN a schedule change is detected
- THEN the WhatsApp alert is sent immediately

#### Scenario: Multiple queued changes batched at wake

- GIVEN 3 changes were queued during quiet hours (22:00–06:00)
- WHEN 06:00 arrives
- THEN exactly 1 WhatsApp message is sent summarizing all 3 changes

### Requirement: Persistence — JSON cache

The system SHALL maintain a JSON cache file at `~/.schedule-cache/last-schedule.json`. The cache SHALL contain the full schedule records array and an ISO-8601 timestamp of the last successful fetch.

#### Scenario: First run (no cache)

- GIVEN no `last-schedule.json` exists
- WHEN the first poll cycle runs
- THEN the system fetches and caches the full schedule
- AND no changes are reported (everything is "new" but suppressed on first run)
- AND the cache file is created

#### Scenario: Subsequent run with changes

- GIVEN `last-schedule.json` exists with 20 records
- WHEN the fetch returns 22 records (2 new)
- THEN the diff detects 2 additions
- AND the cache is updated with the new 22 records

#### Scenario: Cache corruption

- GIVEN `last-schedule.json` contains invalid JSON
- WHEN the system reads the cache
- THEN the system treats it as an empty cache (first-run behavior)
- AND logs a warning about corrupt cache

### Requirement: Configuration file

The system SHALL read configuration from `config.yaml` with these fields:

| Field | Type | Default | Description |
|-------|------|---------|-------------|
| `teacherId` | string | (required) | Teacher ID for schedule endpoint |
| `dateRange` | integer | `7` | Days ahead to fetch |
| `pollInterval` | string | `*/30 * * * *` | Cron expression |
| `quietHours.start` | string | `22:00` | Bali time |
| `quietHours.end` | string | `06:00` | Bali time |
| `whatsappApiKey` | string | (required) | CallMeBot API key |
| `fallbackChannel` | string | `none` | `email`, `telegram`, or `none` |
| `email` / `telegram` | object | (conditional) | Fallback channel config |

#### Scenario: Missing required config

- GIVEN `config.yaml` is missing `teacherId`
- WHEN the system starts
- THEN the system logs an error with the missing field name
- AND exits with code 1

#### Scenario: Config with sensible defaults

- GIVEN `config.yaml` only specifies `teacherId` and `whatsappApiKey`
- WHEN the system starts
- THEN all other fields use their documented defaults

### Requirement: Timezone handling

The system SHALL treat all dates and quiet hours in Bali timezone (UTC+8, `Asia/Makassar`). If the upstream API returns dates in UTC, the system SHALL convert to Bali time before comparing against quiet hours.

#### Scenario: UTC midnight crosses quiet boundary

- GIVEN the API returns data at 2026-09-02T16:00:00Z (00:00 Bali time on Sep 3)
- WHEN quiet hours check runs
- THEN the system evaluates quiet hours in Bali time (00:00 = within quiet window)
- AND suppresses the alert
