# Schedule Differ Specification

## Purpose

Compare fetched schedule against cached state, producing a change set that identifies added, removed, and modified class sessions.

## Requirements

### Requirement: Generate identity hash per class entry

The system SHALL compute a SHA-256 hash from the concatenation of `student_name + language + class_date` for each class record. This hash serves as the stable identity for deduplication and comparison.

#### Scenario: Same student, same class, same date

- GIVEN two records with identical student_name, language, and class_date
- WHEN hashes are computed
- THEN both records produce the same SHA-256 hash

#### Scenario: Different student or date produces different hash

- GIVEN two records differing only in student_name
- WHEN hashes are computed
- THEN the two records produce different hashes

### Requirement: Detect schedule changes

The system SHALL compare current fetched records against the cached schedule. For each record, the system SHALL classify the change type as `added`, `removed`, or `modified`. Comparison MUST be identity-based (hash), not position-based — reordering MUST NOT trigger changes.

| Change Type | Condition |
|-------------|-----------|
| `added` | Hash exists in current but not in cache |
| `removed` | Hash exists in cache but not in current |
| `modified` | Hash exists in both, but mutable fields differ (time, status, level) |

#### Scenario: New class added

- GIVEN cache contains 5 records
- WHEN the fetch returns 6 records (1 new student+date combination)
- THEN the change set contains 1 entry with `change_type: added`

#### Scenario: Class removed

- GIVEN cache contains 5 records
- WHEN the fetch returns 4 records (1 record from cache is absent)
- THEN the change set contains 1 entry with `change_type: removed`

#### Scenario: Class time or status modified

- GIVEN cache contains a record `{hash: abc, time: "10:00", status: "confirmed"}`
- WHEN the fetch returns a record `{hash: abc, time: "11:00", status: "pending"}`
- THEN the change set contains 1 entry with `change_type: modified`
- AND includes `old_value` and `new_value` for the changed fields

#### Scenario: Reordering does not trigger changes

- GIVEN cache has records in order [A, B, C]
- WHEN the fetch returns [C, A, B] (same records, different order)
- THEN the change set is empty

#### Scenario: No changes

- GIVEN cache and fetch contain identical records
- WHEN comparison runs
- THEN the change set is empty

### Requirement: Deduplication per poll cycle

The system SHALL produce at most one change event per unique hash per poll cycle. If a single record appears in multiple fetched dates, it SHALL be deduplicated by hash.

#### Scenario: Duplicate across dates

- GIVEN the same student has a class on Monday and Wednesday
- WHEN both are fetched in the same cycle
- THEN the system produces separate change events per date (different hashes due to date in input)
