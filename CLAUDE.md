# Puddling annotator

Web tool for Will (iNat willkuhn) and colleagues to annotate iNaturalist observations of insect puddling
in Great Smoky Mountains NP (iNat place 72645), for a publication. Transparency and repeatability matter:
every step is scripted or recorded.

## Parts
- `pipeline/` (Python, stdlib only): `intake` (iNat → `snapshots/<id>/`), `upload` (snapshot → Supabase),
  `export` (Supabase → `exports/`), `annotators` (add people by email). Shared: `inat.py` (throttled GETs), `snapshot.py`, `supa.py`.
- `web/`: static page on GitHub Pages, no build step. `app.js` (views), `store.js` (Supabase store and a
  browser-only demo store with the same rules), `inat.js` (live iNat lookups), `form.json` (the form).
- `supabase/schema.sql`: tables, triggers and access rules. Must stay safe to re-run.
- `protocol/codebook.md`: field definitions; `config/intake.json`: place, taggers, fields, sweep.
- Docs: `README.md` is for potential annotators (recruited from iNat); `docs/getting-started.md` walks
  through annotating; `docs/under-the-hood.md` holds setup, pipeline and storage details.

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
- Form 0.3 (2026-11-28): some fields fill themselves in (form.json "auto" says how; app.js `AUTO_RULES`
  does it). Ones the annotator sets by hand are listed in `answers.set_by_annotator` and keep their value.
  Unidentified species rows have `free_text: true` and no taxon ID.
- Form 0.5 (2026-11-29): Puddling? is first on the form, filled in as Maybe from `23279=maybe`. Maybe
  observations get only the verdict ("Save as Maybe and next") and need no check (page-side only: the
  list leaves them out of To check; their status stays `annotated`). Confidence, Photos showing puddling and
  Setting were dropped; old answers keep those values in the database, but they aren't shown or exported.
  Associated observations' photos still show in the viewer.
- Left out (2026-12-06): observations whose taggers set 23279 only to no or can't be determined stay in
  the snapshot (`left_out` column) but not in the annotation list. Rule `leave_out` in `config/intake.json`;
  upload doesn't load them, and ones loaded earlier get `in_latest` = false (out of To annotate, "left out"
  badge). No schema change: `in_latest` now means "in the latest snapshot's annotation list".
- Scheduled intake (2026-12-06): `.github/workflows/export.yml` runs intake, upload and export twice a week.
  It loads and commits a snapshot only when `observations.csv` changed, and uploads with `--max-gone 25`.
- Sign-in (2026-11-28): email plus a one-time code (Supabase OTP). The email carries only the code, no
  link (2026-11-29): an annotator's university mail scanner opened the link before delivery, which used up
  the code.
  Will adds annotators by email with `pipeline/annotators.py`; signups stay off. Email-only access without
  a code was rejected (anyone knowing an address could act as that person). Sign-in through iNaturalist
  was put off: it needs iNat app-owner approval and a server function, and iNat tokens carry write access.

## Rules
- The pipeline and page never write to iNaturalist: unauthenticated GETs only, about 1 request/second overall.
  The one exception is `scripts/add_to_project.py` (adds field-23279 observations to the Puddling behavior
  project, 318803), which Will runs by hand with his own API token, kept in memory only.
- Never commit the Supabase secret key or `.env`. The publishable key in `web/config.js` is fine.
- The repo is meant to be public (prepared 2026-11-29). Commit only a snapshot's `manifest.json` and
  `observations.csv`; `observations.jsonl` holds observers' descriptions and comments and stays local
  (git-ignored). Photos are never committed (link to iNat's copies); screenshots in `docs/` show only
  Will's own photos.
- Exports in git are the dataset only: notes and edit history need `export --internal` and are git-ignored.
  `logs/` is git-ignored too.
- Don't add observers' real names to snapshots; logins are enough. Photo attribution strings stay (credit).
- Commits use Will's GitHub noreply address (repo-local `user.email`), not a personal one.
- Test fixtures are made up, not copied from real observations.
- Who annotated/checked comes from the database trigger, never from the page. Keep `DemoStore` in step
  with the trigger in `schema.sql`.
- Changing the form: bump `version` in `web/form.json` and log it in the codebook.
- Exports must stay deterministic (sorted, no run timestamp) so unchanged data makes no commit.
