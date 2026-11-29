# Puddling annotator

A shared web page for annotating iNaturalist observations of insect puddling–butterflies, bees and other
insects taking up salts and minerals from wet ground, dung, sweat and the like–in Great Smoky Mountains
National Park (GSMNP). We're building a dataset of what puddles, how many, and on what, from observations
people have already posted to iNaturalist.

- **New annotator?** Start with the [getting started guide](docs/getting-started.md).
- **The page:** <https://willkuhn.github.io/inat-puddling-annotator/>. Annotating needs a sign-in; add
  `?demo` to the address to try it without one.
- **What each question means:** the [codebook](protocol/codebook.md).

Every step (choosing the sample, annotating, exporting) is scripted or recorded, so the methods can be
described and repeated. The page reads observations from a dated snapshot of iNaturalist and saves
annotations to a small database. It never writes to iNaturalist.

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
   the exact queries and counts in `manifest.json`. Tags added by anyone else are left out. The full
   records (`observations.jsonl`) stay on your computer; the manifest and `observations.csv` are committed.
2. **Upload** (`python -m pipeline.upload snapshots/<id>`) loads the snapshot into the database.
   Observations a later snapshot no longer finds are kept, marked "gone".
3. **Annotate** on the page. One shared annotation per observation. Anyone can edit; a second person
   marks it checked; any later edit undoes the check. Notes and a full edit history are kept for each
   observation. The rules are enforced by the database, not just the page.
4. **Export** (`python -m pipeline.export`) writes tidy CSV files for analysis. A GitHub Action runs
   it twice a week and commits `exports/latest/` when something changed. The annotators' notes and edit
   history aren't part of it: `--internal` writes those too, for keeping locally.

The form's fields are defined in `web/form.json` and explained in `protocol/codebook.md`.

## One-time setup

### 1. Supabase (the database)
1. Create a free account and a new project at [supabase.com](https://supabase.com).
2. **SQL Editor:** paste all of `supabase/schema.sql` and run it.
3. **Authentication → Sign In / Providers:** keep Email on, and turn off "Allow new users to sign up".
   **Authentication → Emails → Magic Link:** replace the template so the email holds only the code, with
   no link. Subject "Your puddling annotator sign-in code", body:
   ```html
   <p>Your sign-in code for the puddling annotator: <strong>{{ .Token }}</strong></p>
   <p>Type it on the page where you asked for it. If you asked more than once, use the newest email.</p>
   ```
   Leave `{{ .ConfirmationURL }}` out. University mail systems open links in incoming mail to scan them,
   and that signs in with the link, which uses up the code too: by the time the email arrives, both say
   "expired". A code on its own can't be used up that way.
4. **Authentication → URL Configuration:** set the Site URL to the page's address
   (`https://willkuhn.github.io/inat-puddling-annotator/`), and add it plus `http://localhost:8797/`
   under Redirect URLs.
5. Add each annotator by email, once step 6's `.env` is in place. No email is sent; they just open the
   page, enter that address, and type the code it emails them:
   ```
   python -m pipeline.annotators add their@email "Display Name" --inat their_inat_login
   python -m pipeline.annotators list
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
1. Fork this repo, or push a copy to your own GitHub account.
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
observations at about one request per second. Commit the new snapshot's `manifest.json` and
`observations.csv`; its `observations.jsonl` is git-ignored because it holds observers' own
descriptions and comments.

The comment sweep matches any comment by a tagger that mentions "puddl", not only the "Puddling
behavior" tag comments, so a few conversational comments get in too. Check the sources column.

## Routine use

- **Annotate:** open the page, sign in with the code emailed to you, pick from the list. The
  [getting started guide](docs/getting-started.md) walks through it.
  Keys: Ctrl+S save, Ctrl+Enter save and go to the next, `[` and `]` previous and next.
- **After more tagging on iNat:** rerun intake and upload, and commit the snapshot.
- **The Puddling behavior project on iNat:** `python3 -m scripts.add_to_project --dry-run` counts the
  observations with the "Puddling behavior?" field that aren't in the
  [project](https://www.inaturalist.org/projects/puddling-behavior) yet. Without `--dry-run` it adds them,
  using your iNat API token (it asks for it, and asks you to type "yes" first). This is the only step that
  writes to iNaturalist. Each result is logged in `logs/`.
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

## Using it for another project

Most of the project-specific settings are in a few files:

- `config/intake.json`: the place, the taggers whose tags count, the observation fields, and the comment
  sweep.
- `web/config.js`: your Supabase project, and the place and field for demo mode.
- `web/form.json` and `protocol/codebook.md`: the questions and what they mean.
- `web/app.js`: a few rules tied to this study, e.g. the Maybe prompt keys on the `23279=maybe` source
  (`sweptMaybe`), and the Lepidoptera taxon is set in `form.json`.

## What is stored where

| What | Where | In git? |
|---|---|---|
| Code, form, codebook, database schema, guide | this repo | yes |
| Snapshot manifests and tables (IDs, logins, taxa, dates, tags, licenses) | `snapshots/` | yes |
| Full snapshot records (adds descriptions, comments, photo links) | `snapshots/*/observations.jsonl`, Supabase | no |
| Annotations | Supabase | exported to `exports/` |
| Notes and edit history | Supabase | no (`export --internal` writes them locally) |
| Write logs from `scripts/` | `logs/` | no |
| Supabase secret key | `.env`, GitHub secrets | never |

**What's public.** This repo and the page are public. The database behind the page can be read only by
signed-in annotators: the annotations become public through the exports in `exports/`, and the notes
and edit history stay private. The publishable key in `web/config.js` is meant to be public; the
database's access rules do the protecting.
The committed snapshot tables hold only what iNaturalist shows anyone (logins, taxa, dates, public
coordinates, tags and licenses); observers' own descriptions and comments stay out of git. Obscured
locations stay obscured, since the intake never signs in.

**Photos.** Photos are shown from iNaturalist's own servers. Many are "all rights reserved", so don't copy
them into the repo or a publication without the observer's permission. The screenshots in `docs/` show
only the maintainer's own photos.

## License

- **Code:** MIT (see [LICENSE](LICENSE)).
- **Guide, codebook and other documentation** (`docs/`, `protocol/`, this README):
  [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
- **Annotations** in `exports/`: CC BY 4.0. The iNaturalist observations and photos they describe keep
  their observers' own licenses (listed in the snapshot tables); many are "all rights reserved".

## Acknowledgments

Thanks to the iNaturalist observers whose photos make this possible, and to iNaturalist for its open API.
