# Schedule Fetcher Specification

## Purpose

Fetch teacher schedule data from the Ngobrol Yuk WordPress AJAX endpoint for a configurable date range, returning structured class session records.

## Requirements

### Requirement: Fetch schedule for next 7 days

The system SHALL send one HTTP POST request per day to `/wp-admin/admin-ajax.php` with body `action=fh_get_realtime_schedule&date=YYYY-MM-DD` for each of the next 7 calendar days (today through today+6). Requests SHALL be sequential to respect rate limits.

| Field | Value |
|-------|-------|
| Method | POST |
| Endpoint | `/wp-admin/admin-ajax.php` |
| Content-Type | `application/x-www-form-urlencoded` |
| Date param | `YYYY-MM-DD` in Bali timezone (UTC+8) |

#### Scenario: Successful fetch for a single date

- GIVEN the network is available and the endpoint is healthy
- WHEN the system sends a POST to `admin-ajax.php` with `action=fh_get_realtime_schedule&date=2026-09-03`
- THEN the system receives an HTTP 200 response
- AND the response body contains an HTML table or div structure with class entries

#### Scenario: Fetch all 7 days

- GIVEN the system needs schedule data for the next week
- WHEN the polling cycle begins
- THEN the system sends 7 sequential POST requests, one per date
- AND each request uses the date format `YYYY-MM-DD`
- AND dates start from today and increment by 1

#### Scenario: Network timeout

- GIVEN the endpoint does not respond within 10 seconds
- WHEN the fetch timeout is reached
- THEN the system logs the timeout error with the failing date
- AND continues fetching remaining dates (does not abort the entire cycle)

### Requirement: Parse HTML response into structured records

The system SHALL parse the HTML response using Cheerio and extract class entries into structured records with fields: `date`, `time`, `student_name`, `language`, `level`, `status`, and `raw_id`.

#### Scenario: Parse class entries from HTML

- GIVEN the response contains 3 class entries for 2026-09-03
- WHEN the parser processes the HTML
- THEN 3 structured records are returned
- AND each record contains all required fields populated from the HTML

#### Scenario: Empty response (no classes)

- GIVEN the response HTML contains no class entries for a given date
- WHEN the parser processes the HTML
- THEN the parser returns an empty array for that date
- AND no error is thrown

#### Scenario: HTML structure change (selector mismatch)

- GIVEN the HTML structure does not match expected selectors
- WHEN the parser attempts extraction
- THEN the parser returns an empty array for that date
- AND logs a warning with the selector that failed to match

### Requirement: Configurable date range

The system SHALL support a configurable look-ahead window. Default is 7 days. The range SHALL be specified in `config.yaml` as `dateRange` (integer, days).

#### Scenario: Custom date range

- GIVEN `config.yaml` sets `dateRange: 14`
- WHEN the polling cycle begins
- THEN the system fetches 14 days of schedule data
