/**
 * Tests for the fetcher parser (Cheerio HTML → ScheduleEntry[]).
 *
 * Uses the recorded fixtures in __fixtures__/fetcher/:
 *  - schedule-single-day.html  → 3 entries (all Marcos Lopez), legacy div markup
 *  - schedule-empty.html       → 0 entries (no error)
 *  - schedule-malformed.html   → 0 entries (selector mismatch, no error)
 *  - schedule-real-v2.html     → REAL capture of the current <table> markup (2026-10-06)
 *  - schedule-real-v1.html     → REAL capture of the legacy div markup (2026-09-03)
 *
 * The two real-world fixtures pin BOTH sides of the selector union: the parser
 * must keep working if the upstream plugin redesigns the markup again, and if it
 * ever rolls back to the legacy div shape.
 *
 * Also verifies the identity hash (SHA-256 of tutor+student+language+date)
 * and the optional tutor filter behaviour.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parseSchedule, computeHash } from "./parser.js";

const FIXTURES = join(process.cwd(), "__fixtures__", "fetcher");

/** Real response HTML using the CURRENT markup (table.fh-sched__table). */
const V2_HTML = readFileSync(join(FIXTURES, "schedule-real-v2.html"), "utf8");
/** Date recorded in the current-markup fixture (input.fh-sched__picker value). */
const V2_DATE = "2026-10-06";

/** Real response HTML using the LEGACY markup (div.fh-table-row.fh-item). */
const V1_HTML = readFileSync(join(FIXTURES, "schedule-real-v1.html"), "utf8");
/** Date recorded in the legacy-markup fixture (.fh-date-picker value). */
const V1_DATE = "2026-09-03";

// ── helpers ──────────────────────────────────────────────────────────────────

describe("computeHash", () => {
  it("is deterministic for identical inputs", () => {
    const a = computeHash("Juan Pérez", "English", "2026-09-03");
    const b = computeHash("Juan Pérez", "English", "2026-09-03");
    expect(a).toBe(b);
  });

  it("differs when student, language, or date changes", () => {
    const base = computeHash("Juan", "English", "2026-09-03");
    expect(computeHash("Ana", "English", "2026-09-03")).not.toBe(base);
    expect(computeHash("Juan", "Spanish", "2026-09-03")).not.toBe(base);
    expect(computeHash("Juan", "English", "2026-09-04")).not.toBe(base);
  });

  it("produces a 64-char hex SHA-256 string", () => {
    expect(computeHash("x", "y", "z")).toMatch(/^[0-9a-f]{64}$/);
  });
});

// ── parseSchedule ────────────────────────────────────────────────────────────

describe("parseSchedule", () => {
  it("parses 3 entries from the single-day fixture for tutor 'Marcos Lopez'", () => {
    const html = readFileSync(
      join(FIXTURES, "schedule-single-day.html"),
      "utf8",
    );
    const entries = parseSchedule(html, "2026-09-03", ["Marcos Lopez"]);
    expect(entries).toHaveLength(3);
    expect(entries[0]).toMatchObject({
      date: "2026-09-03",
      time: "09:00 – 10:00",
      tutor: "Marcos Lopez",
      student: "Juan Pérez",
      language: "English",
      level: "",
      status: "Selesai",
    });
    expect(entries[1].student).toBe("María García");
    expect(entries[1].language).toBe("Spanish");
    expect(entries[2].student).toBe("Lucía Fernández");
    expect(entries[2].status).toBe("Ditunda");
  });

  it("computes a stable hash for each parsed entry (tutor+student+language+date)", () => {
    const html = readFileSync(
      join(FIXTURES, "schedule-single-day.html"),
      "utf8",
    );
    const entries = parseSchedule(html, "2026-09-03", ["Marcos Lopez"]);
    const expected = computeHash(
      "Marcos Lopez",
      "Juan Pérez",
      "English",
      "2026-09-03",
    );
    expect(entries[0].hash).toBe(expected);
  });

  it("returns an empty array for the empty fixture (no error)", () => {
    const html = readFileSync(
      join(FIXTURES, "schedule-empty.html"),
      "utf8",
    );
    expect(() => parseSchedule(html, "2026-09-03")).not.toThrow();
    expect(parseSchedule(html, "2026-09-03")).toEqual([]);
  });

  it("returns an empty array for malformed HTML without throwing", () => {
    const html = readFileSync(
      join(FIXTURES, "schedule-malformed.html"),
      "utf8",
    );
    expect(() => parseSchedule(html, "2026-09-03")).not.toThrow();
    expect(parseSchedule(html, "2026-09-03")).toEqual([]);
  });

  it("returns an empty array for an empty string", () => {
    expect(parseSchedule("", "2026-09-03")).toEqual([]);
  });

  it("applies the given date to every entry", () => {
    const html = readFileSync(
      join(FIXTURES, "schedule-single-day.html"),
      "utf8",
    );
    const entries = parseSchedule(html, "2026-09-05", ["Marcos Lopez"]);
    expect(entries.every((e) => e.date === "2026-09-05")).toBe(true);
  });

  it("skips a row that has no student name", () => {
    const html = `
      <div class="fh-table-wrap" id="fh-schedule-list">
        <div class="fh-table-row fh-item" data-status="confirmed" role="row">
          <div class="fh-cell-waktu" role="cell">
            <span class="fh-cell-time">09:00 – 10:00</span>
          </div>
          <div class="fh-cell-siswa" role="cell"></div>
          <div class="fh-cell-tutor" role="cell">
            <a href="https://ngobrolyuk.com/tutor/marcos-lopez/" class="fh-tutor-pill" title="Marcos Lopez">
              <span class="fh-tutor-pill-name">Marcos Lopez</span>
            </a>
          </div>
          <div class="fh-cell-bahasa-wrap" role="cell">
            <span class="fh-lang-badge fh-lang-english">English</span>
          </div>
          <div class="fh-cell-status-wrap" role="cell">
            <span class="fh-status-badge fh-badge-confirmed">Selesai</span>
          </div>
        </div>
        <div class="fh-table-row fh-item" data-status="confirmed" role="row">
          <div class="fh-cell-waktu" role="cell">
            <span class="fh-cell-time">10:00 – 11:00</span>
          </div>
          <div class="fh-cell-siswa" role="cell">Ana Torres</div>
          <div class="fh-cell-tutor" role="cell">
            <a href="https://ngobrolyuk.com/tutor/marcos-lopez/" class="fh-tutor-pill" title="Marcos Lopez">
              <span class="fh-tutor-pill-name">Marcos Lopez</span>
            </a>
          </div>
          <div class="fh-cell-bahasa-wrap" role="cell">
            <span class="fh-lang-badge fh-lang-english">English</span>
          </div>
          <div class="fh-cell-status-wrap" role="cell">
            <span class="fh-status-badge fh-badge-confirmed">Selesai</span>
          </div>
        </div>
      </div>
    `;
    const entries = parseSchedule(html, "2026-09-03", ["Marcos Lopez"]);
    expect(entries).toHaveLength(1);
    expect(entries[0].student).toBe("Ana Torres");
  });
});

// ── tutor filter behaviour ───────────────────────────────────────────────────

/** Two rows from two different tutors — used to exercise the tutor filter. */
const TWO_TUTORS_HTML = `
  <div class="fh-table-wrap" id="fh-schedule-list">
    <div class="fh-table-row fh-item" data-status="confirmed" role="row">
      <div class="fh-cell-waktu" role="cell">
        <span class="fh-cell-time">09:00 – 10:00</span>
      </div>
      <div class="fh-cell-siswa" role="cell">Juan Pérez</div>
      <div class="fh-cell-tutor" role="cell">
        <a href="https://ngobrolyuk.com/tutor/marcos-lopez/" class="fh-tutor-pill" title="Marcos Lopez">
          <span class="fh-tutor-pill-name">Marcos Lopez</span>
        </a>
      </div>
      <div class="fh-cell-bahasa-wrap" role="cell">
        <span class="fh-lang-badge fh-lang-english">English</span>
      </div>
      <div class="fh-cell-status-wrap" role="cell">
        <span class="fh-status-badge fh-badge-confirmed">Selesai</span>
      </div>
    </div>
    <div class="fh-table-row fh-item" data-status="confirmed" role="row">
      <div class="fh-cell-waktu" role="cell">
        <span class="fh-cell-time">11:00 – 12:00</span>
      </div>
      <div class="fh-cell-siswa" role="cell">Ana Torres</div>
      <div class="fh-cell-tutor" role="cell">
        <a href="https://ngobrolyuk.com/tutor/salma-rizky/" class="fh-tutor-pill" title="Salma Rizky">
          <span class="fh-tutor-pill-name">Salma Rizky</span>
        </a>
      </div>
      <div class="fh-cell-bahasa-wrap" role="cell">
        <span class="fh-lang-badge fh-lang-mandarin">Mandarin</span>
      </div>
      <div class="fh-cell-status-wrap" role="cell">
        <span class="fh-status-badge fh-badge-confirmed">Selesai</span>
      </div>
    </div>
  </div>
`;

describe("tutor filter", () => {
  it("returns ALL rows when no tutors filter is given", () => {
    const entries = parseSchedule(TWO_TUTORS_HTML, "2026-09-03");
    expect(entries).toHaveLength(2);
    expect(entries.every((e) => e.date === "2026-09-03")).toBe(true);
  });

  it("filters to the requested tutor only", () => {
    const marcos = parseSchedule(
      TWO_TUTORS_HTML,
      "2026-09-03",
      ["Marcos Lopez"],
    );
    expect(marcos).toHaveLength(1);
    expect(marcos[0].student).toBe("Juan Pérez");
    expect(marcos[0].tutor).toBe("Marcos Lopez");

    const salma = parseSchedule(
      TWO_TUTORS_HTML,
      "2026-09-03",
      ["Salma Rizky"],
    );
    expect(salma).toHaveLength(1);
    expect(salma[0].student).toBe("Ana Torres");
  });

  it("trims whitespace around the requested tutor names", () => {
    const entries = parseSchedule(
      TWO_TUTORS_HTML,
      "2026-09-03",
      ["  Marcos Lopez "],
    );
    expect(entries).toHaveLength(1);
    expect(entries[0].tutor).toBe("Marcos Lopez");
  });

  it("returns [] when the requested tutor is not present", () => {
    const entries = parseSchedule(
      TWO_TUTORS_HTML,
      "2026-09-03",
      ["Other Teacher"],
    );
    expect(entries).toHaveLength(0);
  });
});

// ── real-world captures: current (v2) markup ──────────────────────────────────

describe("parseSchedule — current table markup (schedule-real-v2)", () => {
  it("parses every row of the current <table> markup", () => {
    const entries = parseSchedule(V2_HTML, V2_DATE);
    // 10 rows recorded in the fixture (see its header comment).
    expect(entries).toHaveLength(10);
    expect(entries.every((e) => e.date === V2_DATE)).toBe(true);
    // Every field is filled except the one row upstream shipped with no language.
    expect(entries.every((e) => e.time && e.tutor !== undefined)).toBe(true);
  });

  it("reads the time range from <strong>, not the duration <span>", () => {
    const entries = parseSchedule(V2_HTML, V2_DATE);
    // The time cell also holds a duration span ("1 jam", "1 jam 30 mnt").
    expect(entries.some((e) => /\bjam\b/.test(e.time))).toBe(false);
    expect(entries.map((e) => e.time)).toContain("08:30–09:30");
  });

  it("maps every upstream status label to the parsed status", () => {
    const entries = parseSchedule(V2_HTML, V2_DATE);
    const statuses = new Set(entries.map((e) => e.status));
    expect(statuses).toEqual(
      new Set(["Ditunda", "Selesai", "Berlangsung", "Akan datang"]),
    );
  });

  it("falls back to input.fh-sched__picker when no date is given", () => {
    const entries = parseSchedule(V2_HTML);
    expect(entries.length).toBeGreaterThanOrEqual(1);
    expect(entries.every((e) => e.date === V2_DATE)).toBe(true);
  });

  it("keeps rows whose language cell is empty upstream", () => {
    const entries = parseSchedule(V2_HTML, V2_DATE);
    const noLanguage = entries.filter((e) => e.language === "");
    expect(noLanguage).toHaveLength(1);
    expect(noLanguage[0].student).toBe("A2.1 SPANISH OKTOBER");
  });
});

// ── real-world captures: legacy (v1) markup, defensive union ─────────────────

describe("parseSchedule — legacy div markup (schedule-real-v1)", () => {
  it("still parses the legacy div markup after the redesign", () => {
    const entries = parseSchedule(V1_HTML, V1_DATE);
    // 160 rows recorded in the fixture (see its header).
    expect(entries.length).toBeGreaterThanOrEqual(1);
    expect(entries).toHaveLength(160);
    expect(entries.every((e) => e.date === V1_DATE)).toBe(true);
  });

  it("finds a Marcos Lopez class in the legacy markup with name, date and status", () => {
    const entries = parseSchedule(V1_HTML, V1_DATE, ["Marcos Lopez"]);
    expect(entries.length).toBeGreaterThanOrEqual(1);
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      date: V1_DATE,
      time: "18:00 – 19:00",
      tutor: "Marcos Lopez",
      student: "Cicilia Alam",
      language: "Spanish",
      status: "Selanjutnya",
    });
  });

  it("falls back to .fh-date-picker when no date is given", () => {
    const entries = parseSchedule(V1_HTML);
    expect(entries.length).toBeGreaterThanOrEqual(1);
    expect(entries.every((e) => e.date === V1_DATE)).toBe(true);
  });
});

// ── tutor filter across both tutor-cell variants of the current markup ───────

/**
 * Three rows of the current markup: the same tutor rendered once as a linked
 * pill and once as a plain `<span class="fh-tutor-name">` (the variant used
 * when a class has no tutor profile), plus one row from another tutor.
 */
const V2_TWO_TUTORS_HTML = `
  <table class="fh-sched__table">
    <tbody>
      <tr class="fh-sched__row is-next" data-status="next">
        <td class="fh-sched__time"><strong>08:30–09:30</strong><span>1 jam</span></td>
        <td class="fh-sched__who">Ni Luh Ade melawati</td>
        <td class="fh-sched__tutor"><span class="fh-tutor-name">Marcos Lopez</span></td>
        <td class="fh-sched__lang"><span class="fh-lang fh-lang-spanish">Spanyol</span></td>
        <td class="fh-sched__status"><span class="fh-state fh-state--postponed">Ditunda</span></td>
      </tr>
      <tr class="fh-sched__row is-next" data-status="next">
        <td class="fh-sched__time"><strong>15:00–16:00</strong><span>1 jam</span></td>
        <td class="fh-sched__who">Geby Lyn</td>
        <td class="fh-sched__tutor">
          <a href="https://ngobrolyuk.com/tutor/marcos-lopez/" class="fh-tutor-pill" title="Marcos Lopez">
            <span class="fh-tutor-pill-name">Marcos Lopez</span>
            <span class="fh-tutor-pill-langs"><span class="fh-lang-dot"></span></span>
          </a>
        </td>
        <td class="fh-sched__lang"><span class="fh-lang fh-lang-spanish">Spanyol</span></td>
        <td class="fh-sched__status"><span class="fh-state fh-state--next">Akan datang</span></td>
      </tr>
      <tr class="fh-sched__row is-next" data-status="next">
        <td class="fh-sched__time"><strong>09:00–10:00</strong><span>1 jam</span></td>
        <td class="fh-sched__who">Ana Torres</td>
        <td class="fh-sched__tutor">
          <a href="https://ngobrolyuk.com/tutor/salma-rizky/" class="fh-tutor-pill" title="Salma Rizky">
            <span class="fh-tutor-pill-name">Salma Rizky</span>
            <span class="fh-tutor-pill-langs"><span class="fh-lang-dot"></span></span>
          </a>
        </td>
        <td class="fh-sched__lang"><span class="fh-lang fh-lang-mandarin">Mandarin</span></td>
        <td class="fh-sched__status"><span class="fh-state fh-state--next">Akan datang</span></td>
      </tr>
    </tbody>
  </table>
`;

describe("tutor filter on the current markup", () => {
  it("matches BOTH tutor-cell variants of the requested tutor", () => {
    const entries = parseSchedule(V2_TWO_TUTORS_HTML, "2026-10-06", [
      "Marcos Lopez",
    ]);
    expect(entries).toHaveLength(2);
    expect(entries.every((e) => e.tutor === "Marcos Lopez")).toBe(true);
    // The plain .fh-tutor-name row must survive the pill-only regression.
    expect(entries.map((e) => e.student)).toContain("Ni Luh Ade melawati");
    expect(entries.map((e) => e.student)).toContain("Geby Lyn");
  });

  it("returns ALL rows when no tutors filter is given", () => {
    expect(parseSchedule(V2_TWO_TUTORS_HTML, "2026-10-06")).toHaveLength(3);
  });

  it("excludes the other tutor's row", () => {
    const entries = parseSchedule(V2_TWO_TUTORS_HTML, "2026-10-06", [
      "Salma Rizky",
    ]);
    expect(entries).toHaveLength(1);
    expect(entries[0].student).toBe("Ana Torres");
  });

  it("drops rows whose tutor cell is empty upstream when filtering", () => {
    const entries = parseSchedule(
      `
      <table class="fh-sched__table"><tbody>
        <tr class="fh-sched__row is-next" data-status="next">
          <td class="fh-sched__time"><strong>19:25–20:55</strong><span>1 jam 30 mnt</span></td>
          <td class="fh-sched__who">A1.1 SPANISH OKTOBER GROUP B</td>
          <td class="fh-sched__tutor"><span class="fh-tutor-name"></span></td>
          <td class="fh-sched__lang"><span class="fh-lang fh-lang-spanish">Spanyol</span></td>
          <td class="fh-sched__status"><span class="fh-state fh-state--next">Akan datang</span></td>
        </tr>
      </tbody></table>
      `,
      "2026-10-06",
      ["Marcos Lopez"],
    );
    expect(entries).toHaveLength(0);
  });
});