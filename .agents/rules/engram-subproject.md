# Engram Subproject Context

Este workspace corresponde al proyecto independiente **ngobrolyuk-schedule-alerter** en Engram (configurado en `.engram/config.json`).

## Reglas para agentes
- Usa `project: "ngobrolyuk-schedule-alerter"` en todas las llamadas a Engram (`mem_context`, `mem_search`, `mem_save`, `mem_session_summary`).
- Lee `sdd-init/ngobrol-yuk-scraper` y `sdd/*` con `mem_get_observation` cuando necesites estado SDD.

## Al clonar este repo en otro PC (restaurar memoria)
Si `mem_context(project: "ngobrolyuk-schedule-alerter")` devuelve vacío o el proyecto no existe aún en el Engram local:
1. Importa la memoria versionada en este repo:
   ```powershell
   engram import ".engram/engram-memory.json"
   ```
2. Verifica que `.engram/config.json` siga en `{"project_name": "ngobrolyuk-schedule-alerter"}` (sin BOM UTF-8).
3. Comprueba con `engram context ngobrolyuk-schedule-alerter` y retoma desde el último `session_summary`.

## Al terminar trabajo importante
- Guarda un `mem_session_summary` en `project: "ngobrolyuk-schedule-alerter"`.
- Para llevar los cambios de memoria a otro PC, actualiza el export antes de commitear:
  ```powershell
  engram export ".engram/engram-memory.json" --project ngobrolyuk-schedule-alerter
  ```
