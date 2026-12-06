"""Load a snapshot into the Supabase database the annotation page reads.

    python -m pipeline.upload snapshots/2026-11-27T1530Z
    python -m pipeline.upload snapshots/2026-11-27T1530Z --max-gone 25

Adds new observations and refreshes the iNat record of ones already there. Observations the snapshot
marks left_out (tagged not puddling) are not loaded; if one was loaded before, it stays in the
database, refreshed, but marked in_latest = false. So are observations the snapshot no longer finds.
Either way they leave the To annotate list and keep any annotations. Annotations are never touched.

--max-gone N stops before changing anything if more than N observations would leave the list, so a
bad response from iNaturalist can't empty it.
"""

import argparse
import sys

from .snapshot import read_snapshot
from .supa import Supabase


class TooManyGone(Exception):
    pass


def observation_row(row, sid, first_snapshot, in_latest):
    taxon = row.get("taxon") or {}
    return {
        "id": row["id"],
        "sources": row["sources"],
        "record": row,
        "observed_on": row.get("observed_on"),
        "taxon_name": taxon.get("name"),
        "user_login": row["user"]["login"],
        "first_snapshot": first_snapshot,
        "last_snapshot": sid,
        "in_latest": in_latest,
    }


def upload(db, manifest, rows, force=False, max_gone=None):
    """Load one snapshot. Returns counts; raises TooManyGone (having changed nothing) past max_gone."""
    sid = manifest["snapshot_id"]
    loaded = [s["id"] for s in db.select_all("snapshots", select="id")]
    newer = [s for s in loaded if s > sid]
    if newer and not force:
        sys.exit(f"Snapshot {max(newer)} is newer than {sid} and already loaded. Use --force to load anyway.")

    existing = {o["id"]: o for o in db.select_all("observations", select="id,first_snapshot,in_latest")}
    listed = [r for r in rows if not r.get("left_out")]
    left_out = [r for r in rows if r.get("left_out")]
    left_loaded = [r for r in left_out if r["id"] in existing]
    not_found = sorted(set(existing) - {r["id"] for r in rows})
    listed_ids = {r["id"] for r in listed}
    leaving = [oid for oid, o in existing.items() if o["in_latest"] and oid not in listed_ids]
    counts = {
        "added": sum(1 for r in listed if r["id"] not in existing),
        "refreshed": sum(1 for r in listed if r["id"] in existing),
        "left_out_not_loaded": len(left_out) - len(left_loaded),
        "left_out_already_loaded": len(left_loaded),
        "not_found": len(not_found),
        "leaving_list": len(leaving),
    }
    if max_gone is not None and len(leaving) > max_gone:
        raise TooManyGone(
            f"{len(leaving)} observations would leave the annotation list ({len(not_found)} no longer found, "
            f"{len(left_loaded)} left out), more than --max-gone {max_gone}. Nothing was changed."
        )

    db.upsert(
        "snapshots",
        [{"id": sid, "retrieved_at": manifest["retrieved_at"], "manifest": manifest}],
        on_conflict="id",
    )
    first = lambda oid: (existing.get(oid) or {}).get("first_snapshot", sid)
    payload = [observation_row(r, sid, first(r["id"]), True) for r in listed]
    payload += [observation_row(r, sid, first(r["id"]), False) for r in left_loaded]
    db.upsert("observations", payload, on_conflict="id")
    for i in range(0, len(not_found), 200):
        ids = ",".join(map(str, not_found[i : i + 200]))
        db.update("observations", {"in_latest": False}, id=f"in.({ids})")
    return counts


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("snapshot", help="snapshot directory")
    parser.add_argument("--force", action="store_true", help="upload even if a newer snapshot is already loaded")
    parser.add_argument(
        "--max-gone", type=int, metavar="N",
        help="stop without changing anything if more than N observations would leave the annotation list",
    )
    args = parser.parse_args(argv)

    manifest, rows = read_snapshot(args.snapshot)
    try:
        c = upload(Supabase(), manifest, rows, force=args.force, max_gone=args.max_gone)
    except TooManyGone as err:
        sys.exit(str(err))
    print(
        f"Snapshot {manifest['snapshot_id']}: {c['added']} added, {c['refreshed']} refreshed, "
        f"{c['left_out_not_loaded']} left out, {c['left_out_already_loaded']} already loaded and now left out, "
        f"{c['not_found']} no longer found",
        file=sys.stderr,
    )


if __name__ == "__main__":
    main()
