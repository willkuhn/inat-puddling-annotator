"""Turn raw iNaturalist observations into the sample: who tagged what, trimmed records, CSV rows."""

import csv
import json
import re
from pathlib import Path


def field_tags(obs, field_id, tagger_ids):
    """Field values on obs for field_id that one of the taggers added."""
    tags = []
    for ofv in obs.get("ofvs") or []:
        if ofv.get("field_id") != field_id:
            continue
        user = ofv.get("user") or {}
        user_id = ofv.get("user_id") or user.get("id")
        if user_id not in tagger_ids:
            continue
        tags.append(
            {
                "source": "field",
                "field_id": field_id,
                "value": ofv.get("value"),
                "by": tagger_ids[user_id],
            }
        )
    return tags


def comment_tags(obs, tagger_ids, pattern):
    """Visible comments on obs by a tagger whose text matches pattern (case-insensitive)."""
    rx = re.compile(pattern, re.IGNORECASE)
    tags = []
    for comment in obs.get("comments") or []:
        if comment.get("hidden"):
            continue
        user_id = (comment.get("user") or {}).get("id")
        if user_id in tagger_ids and rx.search(comment.get("body") or ""):
            tags.append(
                {
                    "source": "comment",
                    "comment_id": comment.get("id"),
                    "by": tagger_ids[user_id],
                    "at": comment.get("created_at"),
                    "body": comment.get("body"),
                }
            )
    return tags


def left_out(tags, rule):
    """Why an observation stays out of the annotation list, or None.

    rule is config/intake.json's "leave_out", e.g. {"field": 23279, "values": ["no", "can't be determined"]}.
    An observation is left out when every value the taggers gave that field is one of those values,
    whatever its other tags. It stays in the snapshot either way.
    """
    if not rule:
        return None
    values = {t["value"] for t in tags if t["source"] == "field" and t["field_id"] == rule["field"]}
    leave = {v.casefold() for v in rule["values"]}
    if values and all((v or "").casefold() in leave for v in values):
        return ";".join(sorted(f"{rule['field']}={v}" for v in values))
    return None


def tag_key(tag):
    if tag["source"] == "comment":
        return ("comment", tag.get("comment_id"))
    if tag["source"] == "field":
        return ("field", tag["field_id"], tag["value"], tag["by"])
    return (tag["source"], tag.get("by"), tag.get("reason"))


def source_label(tag):
    if tag["source"] == "field":
        return f"{tag['field_id']}={tag['value']}"
    return tag["source"]


def trim(obs):
    """The parts of an iNat observation the annotators and the analysis need."""
    taxon = obs.get("taxon") or None
    coords = (obs.get("geojson") or {}).get("coordinates") or [None, None]
    return {
        "id": obs["id"],
        "uri": obs.get("uri") or f"https://www.inaturalist.org/observations/{obs['id']}",
        "observed_on": obs.get("observed_on"),
        "time_observed_at": obs.get("time_observed_at"),
        "created_at": obs.get("created_at"),
        "updated_at": obs.get("updated_at"),
        "user": {"id": (obs.get("user") or {}).get("id"), "login": (obs.get("user") or {}).get("login")},
        "taxon": None
        if taxon is None
        else {
            "id": taxon.get("id"),
            "name": taxon.get("name"),
            "rank": taxon.get("rank"),
            "preferred_common_name": taxon.get("preferred_common_name"),
            "iconic_taxon_name": taxon.get("iconic_taxon_name"),
            "ancestor_ids": taxon.get("ancestor_ids"),
        },
        "community_taxon_id": obs.get("community_taxon_id"),
        "quality_grade": obs.get("quality_grade"),
        "latitude": coords[1],
        "longitude": coords[0],
        "positional_accuracy": obs.get("positional_accuracy"),
        "public_positional_accuracy": obs.get("public_positional_accuracy"),
        "obscured": obs.get("obscured"),
        "geoprivacy": obs.get("geoprivacy"),
        "taxon_geoprivacy": obs.get("taxon_geoprivacy"),
        "place_guess": obs.get("place_guess"),
        "description": obs.get("description"),
        "license_code": obs.get("license_code"),
        "photos": [
            {
                "id": p.get("id"),
                "url": p.get("url"),
                "license_code": p.get("license_code"),
                "attribution": p.get("attribution"),
                "original_dimensions": p.get("original_dimensions"),
            }
            for p in obs.get("photos") or []
            if not p.get("hidden")
        ],
        "ofvs": [
            {
                "field_id": o.get("field_id"),
                "name": o.get("name"),
                "value": o.get("value"),
                "user_login": (o.get("user") or {}).get("login"),
            }
            for o in obs.get("ofvs") or []
        ],
        "comments": [
            {
                "id": c.get("id"),
                "user_login": (c.get("user") or {}).get("login"),
                "created_at": c.get("created_at"),
                "body": c.get("body"),
            }
            for c in obs.get("comments") or []
            if not c.get("hidden")
        ],
    }


class Sample:
    """Observations collected so far, with every tag that put each one in the sample."""

    def __init__(self, leave_out=None):
        self.records = {}
        self.tags = {}
        self.leave_out = leave_out

    def add(self, obs, tags):
        if not tags:
            return
        oid = obs["id"]
        self.records[oid] = trim(obs)
        known = self.tags.setdefault(oid, [])
        for tag in tags:
            # The same comment can arrive from two API versions with differently formatted times.
            if tag_key(tag) not in {tag_key(t) for t in known}:
                known.append(tag)

    def __contains__(self, oid):
        return oid in self.records

    def __len__(self):
        return len(self.records)

    def rows(self):
        for oid in sorted(self.records):
            tags = self.tags[oid]
            yield {
                **self.records[oid],
                "tags": tags,
                "sources": sorted({source_label(t) for t in tags}),
                "left_out": left_out(tags, self.leave_out),
            }

    def count_left_out(self):
        return sum(1 for row in self.rows() if row["left_out"])

    def counts_by_source(self):
        counts = {}
        for row in self.rows():
            for label in row["sources"]:
                counts[label] = counts.get(label, 0) + 1
        return dict(sorted(counts.items()))


CSV_COLUMNS = [
    "id", "uri", "observed_on", "time_observed_at", "user_login", "taxon_id", "taxon_name",
    "taxon_rank", "common_name", "quality_grade", "latitude", "longitude", "positional_accuracy",
    "obscured", "place_guess", "n_photos", "photo_licenses", "sources", "left_out",
]


def csv_row(row, field_ids):
    taxon = row.get("taxon") or {}
    out = {
        "id": row["id"],
        "uri": row["uri"],
        "observed_on": row.get("observed_on"),
        "time_observed_at": row.get("time_observed_at"),
        "user_login": row["user"]["login"],
        "taxon_id": taxon.get("id"),
        "taxon_name": taxon.get("name"),
        "taxon_rank": taxon.get("rank"),
        "common_name": taxon.get("preferred_common_name"),
        "quality_grade": row.get("quality_grade"),
        "latitude": row.get("latitude"),
        "longitude": row.get("longitude"),
        "positional_accuracy": row.get("positional_accuracy"),
        "obscured": row.get("obscured"),
        "place_guess": row.get("place_guess"),
        "n_photos": len(row["photos"]),
        "photo_licenses": ";".join(p["license_code"] or "all-rights-reserved" for p in row["photos"]),
        "sources": ";".join(row["sources"]),
        "left_out": row.get("left_out") or "",
    }
    for fid in field_ids:
        values = [o["value"] for o in row["ofvs"] if o["field_id"] == fid and o["value"] is not None]
        out[f"field_{fid}"] = " | ".join(values)
    return out


def write_snapshot(directory, sample, manifest, field_ids):
    directory = Path(directory)
    directory.mkdir(parents=True, exist_ok=False)
    with open(directory / "observations.jsonl", "w", encoding="utf-8") as fh:
        for row in sample.rows():
            fh.write(json.dumps(row, ensure_ascii=False, sort_keys=True) + "\n")
    with open(directory / "observations.csv", "w", newline="", encoding="utf-8") as fh:
        writer = csv.DictWriter(fh, fieldnames=CSV_COLUMNS + [f"field_{f}" for f in field_ids])
        writer.writeheader()
        for row in sample.rows():
            writer.writerow(csv_row(row, field_ids))
    with open(directory / "manifest.json", "w", encoding="utf-8") as fh:
        json.dump(manifest, fh, indent=2, ensure_ascii=False)
        fh.write("\n")


def read_snapshot(directory):
    directory = Path(directory)
    manifest = json.loads((directory / "manifest.json").read_text(encoding="utf-8"))
    with open(directory / "observations.jsonl", encoding="utf-8") as fh:
        rows = [json.loads(line) for line in fh if line.strip()]
    return manifest, rows
