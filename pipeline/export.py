"""Export the annotations from the database into tidy files for analysis and archiving.

    python -m pipeline.export                       # writes exports/latest/
    python -m pipeline.export --out exports/2027-03-01
    python -m pipeline.export --internal --out exports/internal   # also notes and edit history

Output is deterministic (sorted, no export timestamp), so re-running with no new edits changes nothing.
Files:
  annotations.csv    one row per observation in the sample, annotated or not
  species.csv        one row per taxon (or unidentified label) listed in a puddle
  associations.csv   one row per associated observation
  manifest.json      counts, form version, snapshots, data as of
With --internal, also:
  history.jsonl      every saved change, with who and when
  notes.csv          the discussion notes
These two are the annotators' working record, not part of the dataset. The repo is public, so they're
git-ignored; keep them local.
"""

import argparse
import csv
import json
import subprocess
import sys
from pathlib import Path

from .supa import Supabase

ROOT = Path(__file__).resolve().parent.parent
FORM = ROOT / "web" / "form.json"

OBS_COLUMNS = [
    "observation_id", "uri", "observed_on", "time_observed_at", "user_login", "taxon_id", "taxon_name",
    "taxon_rank", "quality_grade", "latitude", "longitude", "positional_accuracy", "obscured", "place_guess",
    "sources", "in_latest_snapshot", "first_snapshot", "last_snapshot",
]
META_COLUMNS = [
    "status", "covered_by", "needs_discussion", "annotated_by", "annotated_at", "checked_by", "checked_at", "revision",
    "form_version", "note_count",
]


def flatten_answer(field, value):
    """One CSV cell for an answer. Multi-value answers are joined with '; '."""
    if value is None or value == "" or value == []:
        return ""
    kind = field["type"]
    if kind == "multi":
        return "; ".join(value)
    if kind == "boolean":
        return "true" if value else "false"
    if kind == "taxa":
        return "; ".join(f"{t['name']} ({t['count']})" if t.get("count") else t["name"] for t in value)
    if kind == "observations":
        return "; ".join(str(v) for v in value)
    return value


def covered_by(annotations):
    """For each observation, the observations whose annotation lists it as associated."""
    out = {}
    for a in annotations:
        for other in (a.get("answers") or {}).get("associated_observations") or []:
            if other != a["observation_id"]:
                out.setdefault(other, []).append(a["observation_id"])
    return {k: sorted(v) for k, v in out.items()}


def annotation_rows(form, observations, annotations, notes, names):
    by_obs = {a["observation_id"]: a for a in annotations}
    covers = covered_by(annotations)
    note_counts = {}
    for n in notes:
        note_counts[n["observation_id"]] = note_counts.get(n["observation_id"], 0) + 1
    for o in sorted(observations, key=lambda o: o["id"]):
        rec = o["record"]
        taxon = rec.get("taxon") or {}
        a = by_obs.get(o["id"])
        answers = (a or {}).get("answers") or {}
        row = {
            "observation_id": o["id"],
            "uri": rec.get("uri"),
            "observed_on": rec.get("observed_on"),
            "time_observed_at": rec.get("time_observed_at"),
            "user_login": (rec.get("user") or {}).get("login"),
            "taxon_id": taxon.get("id"),
            "taxon_name": taxon.get("name"),
            "taxon_rank": taxon.get("rank"),
            "quality_grade": rec.get("quality_grade"),
            "latitude": rec.get("latitude"),
            "longitude": rec.get("longitude"),
            "positional_accuracy": rec.get("positional_accuracy"),
            "obscured": rec.get("obscured"),
            "place_guess": rec.get("place_guess"),
            "sources": "; ".join(o.get("sources") or []),
            "in_latest_snapshot": o.get("in_latest"),
            "first_snapshot": o.get("first_snapshot"),
            "last_snapshot": o.get("last_snapshot"),
            "status": (a or {}).get("status") or ("covered" if o["id"] in covers else "not_started"),
            "covered_by": "; ".join(map(str, covers.get(o["id"], []))),
            "needs_discussion": (a or {}).get("needs_discussion"),
            "annotated_by": names.get((a or {}).get("annotated_by"), ""),
            "annotated_at": (a or {}).get("annotated_at"),
            "checked_by": names.get((a or {}).get("checked_by"), ""),
            "checked_at": (a or {}).get("checked_at"),
            "revision": (a or {}).get("revision"),
            "form_version": (a or {}).get("form_version"),
            "note_count": note_counts.get(o["id"], 0),
        }
        for field in form["fields"]:
            row[field["key"]] = flatten_answer(field, answers.get(field["key"]))
        # Fields the form fills in (form.json "auto") that the annotator set by hand instead.
        row["set_by_annotator"] = "; ".join(answers.get("set_by_annotator") or [])
        yield row


def species_rows(annotations):
    for a in sorted(annotations, key=lambda a: a["observation_id"]):
        for t in (a.get("answers") or {}).get("species") or []:
            yield {
                "observation_id": a["observation_id"],
                "taxon_id": t.get("taxon_id"),
                "taxon_name": t.get("name"),
                "taxon_rank": t.get("rank"),
                "common_name": t.get("common_name"),
                "is_lepidoptera": t.get("is_lepidoptera"),
                "count": t.get("count"),
                "free_text": bool(t.get("free_text")),
                "from_observations": "; ".join(map(str, t.get("from_observations") or [])),
            }


def association_rows(annotations):
    for a in sorted(annotations, key=lambda a: a["observation_id"]):
        for other in (a.get("answers") or {}).get("associated_observations") or []:
            yield {"observation_id": a["observation_id"], "associated_observation_id": other}


def named(row, names):
    if not row:
        return row
    out = dict(row)
    for key in ("annotated_by", "checked_by", "updated_by"):
        if out.get(key):
            out[key] = names.get(out[key], out[key])
    return out


def write_csv(path, rows, columns):
    with open(path, "w", newline="", encoding="utf-8") as fh:
        writer = csv.DictWriter(fh, fieldnames=columns, lineterminator="\n")
        writer.writeheader()
        for row in rows:
            writer.writerow(row)


def code_commit():
    """Last commit that changed the export code or the form (not HEAD, which moves with every export)."""
    try:
        out = subprocess.run(
            ["git", "log", "-1", "--format=%H", "--", "pipeline", "web/form.json"],
            cwd=ROOT, capture_output=True, text=True, check=True,
        ).stdout.strip()
        return out or None
    except (OSError, subprocess.CalledProcessError):
        return None


def export(db, out_dir, form, internal=False):
    names = {a["user_id"]: a["display_name"] for a in db.select_all("annotators", order="user_id")}
    observations = db.select_all("observations", select="id,sources,record,first_snapshot,last_snapshot,in_latest")
    annotations = db.select_all("annotations", order="observation_id")
    history = db.select_all("annotation_history")
    notes = db.select_all("notes")
    snapshots = db.select_all("snapshots", select="id,retrieved_at")

    out_dir.mkdir(parents=True, exist_ok=True)
    columns = OBS_COLUMNS + META_COLUMNS + [f["key"] for f in form["fields"]] + ["set_by_annotator"]
    write_csv(out_dir / "annotations.csv", annotation_rows(form, observations, annotations, notes, names), columns)
    write_csv(out_dir / "species.csv", species_rows(annotations),
              ["observation_id", "taxon_id", "taxon_name", "taxon_rank", "common_name", "is_lepidoptera", "count",
               "free_text", "from_observations"])
    write_csv(out_dir / "associations.csv", association_rows(annotations), ["observation_id", "associated_observation_id"])
    if internal:
        write_csv(out_dir / "notes.csv",
                  ({"id": n["id"], "observation_id": n["observation_id"], "author": names.get(n["author"], n["author"]),
                    "created_at": n["created_at"], "body": n["body"]} for n in notes),
                  ["id", "observation_id", "author", "created_at", "body"])
        with open(out_dir / "history.jsonl", "w", encoding="utf-8") as fh:
            for ev in history:
                ev = {**ev, "changed_by": names.get(ev["changed_by"], ev["changed_by"]),
                      "old_row": named(ev["old_row"], names), "new_row": named(ev["new_row"], names)}
                fh.write(json.dumps(ev, ensure_ascii=False, sort_keys=True) + "\n")

    covers = covered_by(annotations)
    unannotated = [o["id"] for o in observations if o["id"] not in {a["observation_id"] for a in annotations}]
    stamps = [a["updated_at"] for a in annotations] + [n["created_at"] for n in notes]
    statuses = {}
    for a in annotations:
        statuses[a["status"]] = statuses.get(a["status"], 0) + 1
    manifest = {
        "data_as_of": max(stamps) if stamps else None,
        "form_version_current": form["version"],
        "form_versions_used": sorted({a["form_version"] for a in annotations}),
        "snapshots": snapshots,
        "counts": {
            "observations": len(observations),
            "observations_in_latest_snapshot": sum(1 for o in observations if o["in_latest"]),
            "not_started": sum(1 for oid in unannotated if oid not in covers),
            "covered": sum(1 for oid in unannotated if oid in covers),
            **dict(sorted(statuses.items())),
            "needs_discussion": sum(1 for a in annotations if a["needs_discussion"]),
            "history_events": len(history),
            "notes": len(notes),
        },
        "annotators": sorted(names.values()),
        "script": {"name": "pipeline.export", "code_commit": code_commit()},
    }
    (out_dir / "manifest.json").write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    return manifest


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--out", default="exports/latest")
    parser.add_argument("--internal", action="store_true",
                        help="also write notes.csv and history.jsonl (git-ignored; keep them local)")
    args = parser.parse_args(argv)
    form = json.loads(FORM.read_text(encoding="utf-8"))
    manifest = export(Supabase(), ROOT / args.out, form, internal=args.internal)
    print(json.dumps(manifest["counts"]), file=sys.stderr)


if __name__ == "__main__":
    main()
