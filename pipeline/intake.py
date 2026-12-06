"""Collect the hand-tagged puddling observations from iNaturalist into a dated snapshot.

    python -m pipeline.intake                  # full run, including the comment sweep
    python -m pipeline.intake --no-comment-sweep

Reads only public data with unauthenticated GETs, about one request per second. Writes
snapshots/<snapshot id>/ with observations.jsonl, observations.csv and manifest.json. Commit the CSV and
manifest; observations.jsonl (full records, with observers' descriptions and comments) is git-ignored.
Observations matching config "leave_out" (tagged not puddling) stay in the snapshot, marked left_out,
and the upload leaves them out of the annotation list. Prints the snapshot directory on stdout.
"""

import argparse
import csv
import datetime as dt
import json
import subprocess
import sys
from pathlib import Path

from .inat import API_V2, INat, query_url
from .snapshot import Sample, comment_tags, field_tags, write_snapshot

ROOT = Path(__file__).resolve().parent.parent
SWEEP_FIELDS = "(id:!t,comments:(id:!t,body:!t,hidden:!t,created_at:!t,user:(id:!t,login:!t)))"


def git_state():
    try:
        commit = subprocess.run(
            ["git", "rev-parse", "HEAD"], cwd=ROOT, capture_output=True, text=True, check=True
        ).stdout.strip()
        dirty = bool(
            subprocess.run(
                ["git", "status", "--porcelain", "--", "pipeline", "config"],
                cwd=ROOT, capture_output=True, text=True, check=True,
            ).stdout.strip()
        )
        return {"commit": commit, "uncommitted_changes": dirty}
    except (OSError, subprocess.CalledProcessError):
        return {"commit": None, "uncommitted_changes": None}


def read_manual_additions(path):
    path = ROOT / path
    if not path.exists():
        return []
    with open(path, newline="", encoding="utf-8") as fh:
        rows = []
        for row in csv.DictReader(fh):
            raw = (row.get("observation_id") or "").strip().rstrip("/").split("/")[-1]
            if raw:
                rows.append({**row, "observation_id": int(raw)})
        return rows


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--config", default="config/intake.json")
    parser.add_argument("--out", default="snapshots")
    parser.add_argument("--no-comment-sweep", action="store_true", help="skip the slow comment sweep")
    args = parser.parse_args(argv)

    config = json.loads((ROOT / args.config).read_text(encoding="utf-8"))
    started = dt.datetime.now(dt.timezone.utc)
    snapshot_id = started.strftime("%Y-%m-%dT%H%MZ")
    out_dir = ROOT / args.out / snapshot_id
    log = lambda msg: print(msg, file=sys.stderr, flush=True)
    client = INat(config["user_agent"], log=log)
    place = {"place_id": config["place_id"]}

    tagger_ids = {client.user_id(login): login for login in config["taggers"]}
    log(f"Taggers: {', '.join(f'{v} ({k})' for k, v in tagger_ids.items())}")

    pattern = (config.get("comment_sweep") or {}).get("pattern")
    sample = Sample(leave_out=config.get("leave_out"))
    fields_report = []
    for field_id in config["fields"]:
        field = client.observation_field(field_id)
        params = {**place, f"field:{field['name']}": ""}
        kept = 0
        for obs in client.observations(params):
            tags = field_tags(obs, field_id, tagger_ids)
            if tags:
                kept += 1
                extra = comment_tags(obs, tagger_ids, pattern) if pattern else []
                sample.add(obs, tags + extra)
        fields_report.append(
            {
                "id": field_id,
                "name": field["name"],
                "datatype": field.get("datatype"),
                "allowed_values": field.get("allowed_values"),
                "query": query_url(params),
                "results_total": client.last_total,
                "tagged_by_taggers": kept,
            }
        )
        log(f"Field {field_id} {field['name']!r}: {client.last_total} observations, {kept} tagged by taggers")

    sweep_report = None
    sweep = config.get("comment_sweep")
    if sweep and not args.no_comment_sweep:
        # The sweep asks the v2 API for comments only (about 17 KB a page instead of several MB),
        # then fetches full records for the matches.
        params = {**place, "taxon_id": sweep["taxon_id"], "fields": SWEEP_FIELDS}
        log(f"Comment sweep over {sweep['taxon_name']} (this takes a while)")
        scanned = 0
        hits = {}
        for obs in client.observations(params, progress_every=25, base=API_V2):
            scanned += 1
            tags = comment_tags(obs, tagger_ids, sweep["pattern"])
            if tags:
                hits[obs["id"]] = tags
        results_total = client.last_total
        full = {o["id"]: o for o in client.observations_by_id(list(hits))}
        for oid, tags in hits.items():
            if oid in full:
                sample.add(full[oid], tags)
        matched = len(hits)
        sweep_report = {
            **sweep,
            "query": query_url(params, base=API_V2),
            "results_total": results_total,
            "scanned": scanned,
            "matched": matched,
            "matched_but_not_refetched": sorted(set(hits) - set(full)),
        }
        log(f"Comment sweep: {scanned} scanned, {matched} with a tagger's matching comment")

    manual = read_manual_additions(config.get("manual_additions", "config/manual_additions.csv"))
    manual_report = {"listed": len(manual), "not_found": []}
    if manual:
        found = {o["id"]: o for o in client.observations_by_id([m["observation_id"] for m in manual])}
        for m in manual:
            obs = found.get(m["observation_id"])
            if obs is None:
                manual_report["not_found"].append(m["observation_id"])
                continue
            tag = {"source": "manual", "by": m.get("added_by") or None, "reason": m.get("reason") or None}
            sample.add(obs, [tag])
        log(f"Manual additions: {len(manual)} listed, {len(manual_report['not_found'])} not found")

    manifest = {
        "snapshot_id": snapshot_id,
        "retrieved_at": started.isoformat(timespec="seconds"),
        "finished_at": dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"),
        "script": {"name": "pipeline.intake", **git_state()},
        "config": config,
        "taggers": [{"login": v, "user_id": k} for k, v in tagger_ids.items()],
        "fields": fields_report,
        "comment_sweep": sweep_report,
        "manual_additions": manual_report,
        "counts": {
            "observations": len(sample),
            "left_out": sample.count_left_out(),
            "by_source": sample.counts_by_source(),
        },
        "api_requests": client.requests,
    }
    write_snapshot(out_dir, sample, manifest, config["fields"])
    log(
        f"Wrote {len(sample)} observations to {out_dir.relative_to(ROOT)}, "
        f"{sample.count_left_out()} of them left out of the annotation list"
    )
    print(out_dir)


if __name__ == "__main__":
    main()
