/**
 * Fetcher parser — Cheerio HTML → ScheduleEntry[].
 *
 * Extracts class entries from the raw HTML returned by the WP AJAX
 * endpoint. Empty or selector-mismatched HTML is treated as "no entries"
 * for the date: the function returns [] and logs a warning, never throws.
 *
 * Every selector is a union of the CURRENT upstream markup and the legacy
 * markup (see ENTRY_SELECTOR). The upstream plugin was redesigned from a
 * div-based table to a real `<table>` in October 2026; keeping both shapes
 * means a rollback of the site does not silently empty the schedule again.
 *
 * When `tutors` is provided (non-empty), only rows whose tutor matches one
 * of the given names are returned; when omitted, ALL rows are returned.
 * Identity `hash` is SHA-256 of `tutor + student + language + date`.
 */
import { createHash } from "node:crypto";
import { load } from "cheerio";
import type { ScheduleEntry } from "./types.js";

/**
 * Selector for a single schedule row/entry in the response HTML.
 *
 * The upstream WP plugin was redesigned (2026-10) from a div-based "fake table"
 * (`.fh-table-row.fh-item` + `.fh-cell-*`) to a real `<table>` (`tr.fh-sched__row`
 * + `.fh-sched__*`). Both markups are kept in the union so an upstream rollback
 * (or a partially deployed template) does not silently break parsing again: a
 * row that matches either selector is picked up exactly once.
 */
const ENTRY_SELECTOR = ".fh-table-row.fh-item, tr.fh-sched__row";

/**
 * Field selectors, current markup first and legacy markup as fallback.
 * Comma-joined lists: a row is always either v2 or v1 markup, never a mix, and
 * extraction takes `.first()`, so a union can never concatenate two cells.
 *
 * - `time` uses the `<strong>`; the sibling `<span>` inside the v2 time cell is
 *   the duration ("1 jam"), which is not part of the time range.
 * - `tutor` needs BOTH variants: `.fh-tutor-pill-name` (linked tutor pill) and
 *   `.fh-tutor-name` (plain span). ~10% of v2 rows have no pill, so a pill-only
 *   selector would silently drop real classes.
 */
const FIELD_SELECTOR = {
  time: ".fh-sched__time strong, .fh-cell-waktu .fh-cell-time",
  student: ".fh-sched__who, .fh-cell-siswa",
  tutor: ".fh-sched__tutor .fh-tutor-pill-name, .fh-sched__tutor .fh-tutor-name, .fh-cell-tutor .fh-tutor-pill-name",
  language: ".fh-sched__lang .fh-lang, .fh-cell-bahasa-wrap .fh-lang-badge",
  level: "",
  status: ".fh-sched__status .fh-state, .fh-cell-status-wrap .fh-status-badge",
} as const;

/**
 * Selectors for the page's date input: current markup first, legacy fallback.
 * Only used when the caller does not pass an explicit date.
 */
const DATE_PICKER_SELECTOR = "input.fh-sched__picker, .fh-date-picker";

/** Empty result reused when no entries can be extracted. */
function noEntries(): ScheduleEntry[] {
  return [];
}

/**
 * Compute the SHA-256 identity hash for a class entry.
 * Deterministic given the same (tutor, student, language, date).
 */
export function computeHash(tutor: string, student: string, language: string, date: string): string {
  const payload = [tutor, student, language, date].join("");
  return createHash("sha256").update(payload, "utf8").digest("hex");
}

/**
 * Parse raw schedule HTML into structured ScheduleEntry[] records.
 *
 * - No matching rows → returns [] (logs a warning; never throws).
 * - Empty / malformed HTML → returns [].
 * - When `tutors` is provided (non-empty) → only rows whose tutor exactly
 *   matches one of the given names (compared after trimming).
 * - When `tutors` is omitted or empty → ALL rows are returned (no tutor filter).
 *
 * The `date` parameter is applied to every entry (YYYY-MM-DD); if omitted
 * the entry carries an empty date string.
 * Date is also extracted from the page's date picker (YYYY-MM-DD).
 */
export function parseSchedule(
  html: string,
  date = "",
  tutors?: string[],
): ScheduleEntry[] {
  const $ = load(html);
  const rows = $(ENTRY_SELECTOR).toArray();

  // Normalize the tutor filter: trimmed, deduplicated, or null when not requested.
  const tutorFilter =
    tutors && tutors.length > 0
      ? new Set(
          tutors
            .map((t) => t.trim())
            .filter((t) => t.length > 0),
        )
      : null;

  // Extract date from the page's date picker if not provided
  let effectiveDate = date;
  if (!effectiveDate) {
    const pickerVal = $(DATE_PICKER_SELECTOR).val();
    if (pickerVal) {
      effectiveDate = pickerVal as string;
    }
  }

  if (rows.length === 0) {
    if (html.trim().length > 0) {
      console.warn(
        "[fetcher] No schedule entries found for date " +
          (effectiveDate || "unknown") +
          " (selector mismatch or empty response).",
      );
    }
    return noEntries();
  }

  const entries: ScheduleEntry[] = [];

  for (const row of rows) {
    const $row = $(row);
    // `.first()` per field: a union selector never matches more than one node in
    // practice, and taking the first keeps the text from ever being concatenated
    // across two cells if upstream ever renders both variants in one row.
    const time = ($row.find(FIELD_SELECTOR.time).first().text() ?? "").trim();
    const student = ($row.find(FIELD_SELECTOR.student).first().text() ?? "").trim();
    const tutor = ($row.find(FIELD_SELECTOR.tutor).first().text() ?? "").trim();
    const language = ($row.find(FIELD_SELECTOR.language).first().text() ?? "").trim();
    const status = ($row.find(FIELD_SELECTOR.status).first().text() ?? "").trim();

    // When a tutor filter is active, skip rows that do not match.
    if (tutorFilter && !tutorFilter.has(tutor)) {
      continue;
    }

    if (!student) {
      // A row with no student is not a usable schedule entry.
      continue;
    }

    // Level is not directly in HTML; infer from language or leave empty
    const level = "";

    const hash = computeHash(tutor, student, language, effectiveDate);
    entries.push({
      date: effectiveDate,
      time,
      tutor,
      student,
      level,
      language,
      status,
      hash,
    });
  }

  if (entries.length === 0 && rows.length > 0 && tutorFilter) {
    console.info(
      `[fetcher] Found ${rows.length} total classes, but none for the requested tutors on ${effectiveDate}`,
    );
  }

  return entries;
}