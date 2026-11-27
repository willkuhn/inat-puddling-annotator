# Puddling annotator

Web tool for Will (iNat willkuhn) and colleagues to annotate iNaturalist observations of insect puddling
in Great Smoky Mountains NP (iNat place 72645), for a publication. Transparency and repeatability matter:
every step is scripted or recorded.

## Parts
- `pipeline/` (Python, stdlib only): `intake` (iNat → `snapshots/<id>/`), `upload` (snapshot → Supabase),
  `export` (Supabase → `exports/`). Shared: `inat.py` (throttled GETs), `snapshot.py`, `supa.py`.
- `web/`: static page on GitHub Pages, no build step. `app.js` (views), `store.js` (Supabase store and a
  browser-only demo store with the same rules), `inat.js` (live iNat lookups), `form.json` (the form).
- `supabase/schema.sql`: tables, triggers and access rules. Must stay safe to re-run.
- `protocol/codebook.md`: field definitions; `config/intake.json`: place, taggers, fields, sweep.

## Decisions (2026-11-27)
- Sample = observations the taggers hand-tagged on iNat (fields 23279, 17428, 500; comments matching
  "puddl"; manual additions). Tags by other people are left out. Automatic screening may come later.
- Collaborative: one shared annotation per observation; anyone edits; a different person checks; an edit
  undoes the check. No blind double annotation.
- Storage: Supabase (annotations, notes, history), GitHub (code, snapshots, exports). Not one commit per save.
- Substrate list includes "Shoes/socks" and "Other clothing" (Will's wording).
- Associated observations add their taxa to the species list and "cover" sample observations, which
  leave the To annotate list. Coverage is derived from saved annotations (store.js withCoverage,
  export.covered_by), never stored separately. Skip records nothing.

## Rules
- Never write to iNaturalist. Unauthenticated GETs only, about 1 request/second overall.
- Never commit the Supabase secret key or `.env`. The publishable key in `web/config.js` is fine.
- Snapshots of public iNat records may be committed; photos may not (link to iNat's copies).
- Don't add observers' real names to snapshots; logins are enough. Photo attribution strings stay (credit).
- Test fixtures are made up, not copied from real observations.
- Who annotated/checked comes from the database trigger, never from the page. Keep `DemoStore` in step
  with the trigger in `schema.sql`.
- Changing the form: bump `version` in `web/form.json` and log it in the codebook.
- Exports must stay deterministic (sorted, no run timestamp) so unchanged data makes no commit.
