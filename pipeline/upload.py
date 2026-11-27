"""Load a snapshot into the Supabase database the annotation page reads.

    python -m pipeline.upload snapshots/2026-11-27T1530Z

Adds new observations and refreshes the iNat record of ones already there. Observations the
snapshot no longer finds stay in the database (with any annotations) but are marked in_latest = false.
Annotations are never touched.
"""

import argparse
import sys

from .snapshot import read_snapshot
from .supa import Supabase


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("snapshot", help="snapshot directory")
    parser.add_argument("--force", action="store_true", help="upload even if a newer snapshot is already loaded")
    args = parser.parse_args(argv)
    log = lambda msg: print(msg, file=sys.stderr, flush=True)

    manifest, rows = read_snapshot(args.snapshot)
    sid = manifest["snapshot_id"]
    db = Supabase()

    loaded = [s["id"] for s in db.select_all("snapshots", select="id")]
    newer = [s for s in loaded if s > sid]
    if newer and not args.force:
        sys.exit(f"Snapshot {max(newer)} is newer than {sid} and already loaded. Use --force to load anyway.")

    db.upsert(
        "snapshots",
        [{"id": sid, "retrieved_at": manifest["retrieved_at"], "manifest": manifest}],
        on_conflict="id",
    )

    existing = {o["id"]: o["first_snapshot"] for o in db.select_all("observations", select="id,first_snapshot")}
    payload = []
    for row in rows:
        taxon = row.get("taxon") or {}
        payload.append(
            {
                "id": row["id"],
                "sources": row["sources"],
                "record": row,
                "observed_on": row.get("observed_on"),
                "taxon_name": taxon.get("name"),
                "user_login": row["user"]["login"],
                "first_snapshot": existing.get(row["id"], sid),
                "last_snapshot": sid,
                "in_latest": True,
            }
        )
    db.upsert("observations", payload, on_conflict="id")

    gone = sorted(set(existing) - {r["id"] for r in rows})
    for i in range(0, len(gone), 200):
        ids = ",".join(map(str, gone[i : i + 200]))
        db.update("observations", {"in_latest": False}, id=f"in.({ids})")

    added = sum(1 for r in rows if r["id"] not in existing)
    log(f"Snapshot {sid}: {added} added, {len(rows) - added} refreshed, {len(gone)} no longer found")


if __name__ == "__main__":
    main()
