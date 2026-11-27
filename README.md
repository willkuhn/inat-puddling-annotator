# Puddling annotator

A shared web page for annotating iNaturalist observations of insect puddling in Great Smoky Mountains
National Park. Each step can be rerun and is recorded, so the methods can be described and repeated.

The page reads observations from a dated snapshot of iNaturalist and saves annotations to a small
database. It never writes to iNaturalist.

## How it works

```
iNaturalist ──(intake, read-only)──> snapshots/<date>/ ──(upload)──> Supabase database
                                                                        │   ▲
                                                     annotation page ───┘   │  (GitHub Pages)
                                                                            │
                                     exports/latest/ <──(export, twice a week)
```

1. **Intake** (`python -m pipeline.intake`) collects every GSMNP observation that one of the taggers
   marked on iNaturalist: fields 23279, 17428 and 500, plus comments containing "puddl" (for observers
   who block fields), plus any listed in `config/manual_additions.csv`. It saves a dated snapshot with
   the exact queries and counts in `manifest.json`. Tags added by anyone else are left out.
2. **Upload** (`python -m pipeline.upload snapshots/<id>`) loads the snapshot into the database.
   Observations a later snapshot no longer finds are kept, marked "gone".
3. **Annotate** on the page. One shared annotation per observation. Anyone can edit; a second person
   marks it checked; any later edit undoes the check. Notes and a full edit history are kept for each
   observation. The rules are enforced by the database, not just the page.
4. **Export** (`python -m pipeline.export`) writes tidy CSV files for analysis. A GitHub Action runs
   it twice a week and commits `exports/latest/` when something changed.

The form's fields are defined in `web/form.json` and explained in `protocol/codebook.md`.

## One-time setup

### 1. Supabase (the database)
1. Create a free account and a new project at [supabase.com](https://supabase.com).
2. **SQL Editor:** paste all of `supabase/schema.sql` and run it.
3. **Authentication → Sign In / Providers:** keep Email on, and turn off "Allow new users to sign up".
4. **Authentication → URL Configuration:** set the Site URL to the page's address
   (`https://willkuhn.github.io/inat-puddling-annotator/`), and add it plus `http://localhost:8797/`
   under Redirect URLs.
5. **Authentication → Users → Invite user** for each annotator. Then, in the SQL Editor, add each one to
   the annotator list:
   ```sql
   insert into public.annotators (user_id, display_name, inat_login)
   select id, 'Display Name', 'their_inat_login' from auth.users where email = 'their@email';
   ```
6. **Project Settings → API Keys:**
   - Put the Project URL and the **publishable** key in `web/config.js`. These are meant to be public;
     the database's access rules keep everything private to listed annotators.
   - Put the Project URL and the **secret** key in a `.env` file at the repo root (it's git-ignored):
     ```
     SUPABASE_URL=https://xxxx.supabase.co
     SUPABASE_SECRET_KEY=sb_secret_...
     ```

### 2. GitHub
1. Push this folder to a private repo (`willkuhn/inat-puddling-annotator`).
2. **Settings → Pages:** set Source to "GitHub Actions". The page publishes on every push that changes
   `web/`. Its address is public, but it shows nothing without a sign-in.
3. **Settings → Secrets and variables → Actions:** add `SUPABASE_URL` and `SUPABASE_SECRET_KEY`
   for the export job.

### 3. First data
```bash
python -m pipeline.intake
python -m pipeline.upload snapshots/<the id it printed>
```
The intake takes about 11 minutes, mostly the comment sweep through about 60,000 GSMNP insect
observations at about one request per second. Commit the new snapshot folder.

The comment sweep matches any comment by a tagger that mentions "puddl", not only the "Puddling
behavior" tag comments, so a few conversational comments get in too. Check the sources column.

## Routine use

- **Annotate:** open the page, sign in with the emailed link, pick from the list.
  Keys: Ctrl+S save, Ctrl+Enter save and go to the next, `[` and `]` previous and next.
- **After more tagging on iNat:** rerun intake and upload, and commit the snapshot.
- **Changing the form:** edit `web/form.json`, raise its `version`, and add a line to the codebook's
  change log. Annotations keep the version they were saved with.
- **A citable dataset:** `python -m pipeline.export --out exports/<date>`, commit, and make a GitHub
  release; Zenodo can archive releases with a DOI.

## Trying it locally

```bash
python3 -m http.server 8797 --bind 127.0.0.1 --directory web
```
Then open `http://localhost:8797/?demo`. Demo mode loads 30 recent tagged observations live from iNat and
saves only in your browser, with two pretend annotators to switch between.

## Tests

```bash
python3 -m pytest -q tests
```

## What is stored where

| What | Where | In git? |
|---|---|---|
| Code, form, codebook, database schema | this repo | yes |
| Snapshots of iNat records (no photos, only photo links and licenses) | `snapshots/` | yes |
| Annotations, notes, edit history | Supabase | exported to `exports/` |
| Supabase secret key | `.env`, GitHub secrets | never |

Photos are shown from iNaturalist's own servers. Many are "all rights reserved", so don't copy them into
the repo or a publication without the observer's permission.
