# plants.json: where it comes from and what the flags mean

`plants.json` is copied unchanged from the reviewed plant data package `melbourne_native_plants`
(2026-10-03, 86 plants, 14 fields per plant, validated against `plants.schema.json`).
It is not generated from a script in this repo: it is maintained as data.
To update the table, take a new reviewed `plants.json` from the data owner, keep `spaces` as an array and the
two flags as booleans, and re-run the tests (`tests/test_plants_acceptance.py` loads the real table).

The full evidence (`plant_evidence.json`, `safety_policy.json`, `Melbourne_Native_Plants_Reviewed.xlsx`,
`README.txt`, `integration_notes.txt`) stays with the data package, not in this repo.

## What the filter fields mean (preliminary screens, not approvals)

| Field | Meaning |
|---|---|
| `spaces` | `bed`: reviewed groundcovers, herbs, shrubs and climbers up to about 5 m; large trees are left out. `plot`: documented height at most 2 m and spread at most 1.5 m, no climbers. `pots`: explicit species-level evidence of container growing. |
| `under_powerlines_ok` | Non-climbing, documented maximum mature height including flower stems of 3 m or less (AusNet guidance). Not a certification for any powerline location. |
| `near_services_ok` | Only 4 plants (Carex appressa, Lomandra longifolia, Poa labillardierei, Themeda triandra): a utility provider's list names them as lower-risk near **water or sewer pipes**. No evidence for gas or electrical services, and no claim about root depth. `false` means "not enough evidence to include", not "harmful". |

## What the backend and interface must do about it

- The system prompt in `prompt.py` uses the safety wording from the data package, not the "Every candidate is acceptable" wording.
- The interface shows two fixed notices (texts in `FRONTEND_STATUS.md`) when the user ticks the checkboxes. The model does not decide that.
- The API has no field for service type or asset-owner confirmation. Before launch either add that flow or label results as candidates awaiting confirmation.
- For `space = "pots"` both checkboxes are ignored, as in the original contract.

## Known limits

- Source URLs were not re-checked live in the latest rebuild (`source_access_report.json` in the data package says so).
- The recommendation set includes true grasses and sedges on purpose.
- Candidate counts per filter combination are in `FRONTEND_STATUS.md`; the smallest is 4.
