# Engram Subproject Context

Este workspace corresponde al proyecto independiente **ngobrolyuk-schedule-alerter** en Engram.

Al iniciar o retomar contexto:
- Usa `project: "ngobrolyuk-schedule-alerter"` en todas las llamadas a Engram (`mem_context`, `mem_search`, `mem_save`, `mem_session_summary`).
- Lee `sdd-init/ngobrolyuk-schedule-alerter` y `sdd/ngobrolyuk-schedule-alerter/*` con `mem_get_observation` cuando necesites estado SDD.
