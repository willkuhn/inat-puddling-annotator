"""Tests for the snapshot and export logic, on made-up observations (no real iNat data)."""

import csv
import json
from pathlib import Path

from pipeline.export import annotation_rows, association_rows, export, flatten_answer, species_rows
from pipeline.snapshot import Sample, comment_tags, csv_row, field_tags, left_out, read_snapshot, trim, write_snapshot
from pipeline.upload import TooManyGone, upload

FORM = json.loads((Path(__file__).resolve().parent.parent / "web" / "form.json").read_text())
TAGGERS = {101: "tagger_a", 102: "tagger_b"}


def obs(oid, ofvs=(), comments=(), photos=1):
    return {
        "id": oid,
        "uri": f"https://www.inaturalist.org/observations/{oid}",
        "observed_on": "2025-07-04",
        "user": {"id": 900, "login": "observer_x", "name": "Should Not Be Kept"},
        "taxon": {"id": 47224, "name": "Papilionoidea", "rank": "superfamily", "ancestor_ids": [1, 47157, 47224]},
        "geojson": {"type": "Point", "coordinates": [-83.5, 35.6]},
        "positional_accuracy": 10,
        "ofvs": list(ofvs),
        "comments": list(comments),
        "photos": [{"id": i, "url": f"https://example.org/photos/{i}/square.jpg", "license_code": None} for i in range(photos)],
        "identifications": [{"big": "x" * 100}],
    }


def ofv(field_id, value, user_id):
    return {"field_id": field_id, "value": value, "user_id": user_id, "user": {"id": user_id, "login": f"u{user_id}"}}


def comment(cid, body, user_id, hidden=False):
    return {"id": cid, "body": body, "hidden": hidden, "created_at": "2026-11-01T00:00:00Z",
            "user": {"id": user_id, "login": f"u{user_id}"}}


def test_field_tags_keep_only_taggers():
    o = obs(1, ofvs=[ofv(23279, "yes", 101), ofv(23279, "no", 555), ofv(17428, "Yes", 102)])
    assert field_tags(o, 23279, TAGGERS) == [{"source": "field", "field_id": 23279, "value": "yes", "by": "tagger_a"}]
    assert [t["by"] for t in field_tags(o, 17428, TAGGERS)] == ["tagger_b"]
    assert field_tags(o, 500, TAGGERS) == []


def test_comment_tags_match_pattern_by_taggers_only():
    o = obs(2, comments=[
        comment(1, "Puddling behavior", 101),
        comment(2, "puddling!", 555),
        comment(3, "nice photo", 102),
        comment(4, "PUDDLING", 102, hidden=True),
    ])
    tags = comment_tags(o, TAGGERS, "puddl")
    assert [(t["comment_id"], t["by"]) for t in tags] == [(1, "tagger_a")]


def test_trim_drops_bulk_and_names():
    t = trim(obs(3, photos=2))
    assert "identifications" not in t
    assert t["user"] == {"id": 900, "login": "observer_x"}
    assert (t["latitude"], t["longitude"]) == (35.6, -83.5)
    assert len(t["photos"]) == 2


def test_sample_merges_tags_and_labels_sources():
    s = Sample()
    o = obs(4, ofvs=[ofv(23279, "maybe", 101)], comments=[comment(9, "puddling", 102)])
    s.add(o, field_tags(o, 23279, TAGGERS))
    s.add(o, comment_tags(o, TAGGERS, "puddl"))
    s.add(o, comment_tags(o, TAGGERS, "puddl"))  # the same comment again is not a second tag
    v2 = {**o, "comments": [{**o["comments"][0], "created_at": "2026-10-31T20:00:00-04:00"}]}
    s.add(o, comment_tags(v2, TAGGERS, "puddl"))  # nor is it when the time is formatted differently
    s.add(obs(5), [])  # no tags: not added
    rows = list(s.rows())
    assert [r["id"] for r in rows] == [4]
    assert rows[0]["sources"] == ["23279=maybe", "comment"]
    assert len(rows[0]["tags"]) == 2
    assert s.counts_by_source() == {"23279=maybe": 1, "comment": 1}


def test_snapshot_round_trip(tmp_path):
    s = Sample()
    o = obs(6, ofvs=[ofv(23279, "yes", 101), ofv(500, "mud", 102)])
    s.add(o, field_tags(o, 23279, TAGGERS) + field_tags(o, 500, TAGGERS))
    write_snapshot(tmp_path / "snap", s, {"snapshot_id": "X"}, [23279, 17428, 500])
    manifest, rows = read_snapshot(tmp_path / "snap")
    assert manifest == {"snapshot_id": "X"}
    assert rows[0]["sources"] == ["23279=yes", "500=mud"]
    with open(tmp_path / "snap" / "observations.csv", newline="") as fh:
        row = next(csv.DictReader(fh))
    assert row["field_23279"] == "yes" and row["field_500"] == "mud" and row["field_17428"] == ""
    assert row["photo_licenses"] == "all-rights-reserved"
    assert csv_row(rows[0], [23279])["sources"] == "23279=yes;500=mud"


def field(key):
    return next(f for f in FORM["fields"] if f["key"] == key)


def test_flatten_answers():
    assert flatten_answer(field("substrate"), ["gravel", "mud"]) == "gravel; mud"
    assert flatten_answer(field("individuals_minimum"), True) == "true"
    assert flatten_answer(field("species"), [{"name": "Papilio", "count": 3}, {"name": "Apis mellifera"}]) == "Papilio (3); Apis mellifera"
    assert flatten_answer(field("species"), [{"name": "small brown moth", "count": 2, "free_text": True}]) == "small brown moth (2)"
    assert flatten_answer(field("associated_observations"), [11, 12]) == "11; 12"
    assert flatten_answer(field("remarks"), None) == ""


def test_export_rows():
    observations = [
        {"id": 7, "sources": ["23279=yes"], "record": trim(obs(7)), "first_snapshot": "A", "last_snapshot": "B", "in_latest": True},
        {"id": 8, "sources": ["comment"], "record": trim(obs(8)), "first_snapshot": "A", "last_snapshot": "A", "in_latest": False},
    ]
    annotations = [{
        "observation_id": 7, "status": "checked", "needs_discussion": False, "annotated_by": "u1", "checked_by": "u2",
        "annotated_at": "t1", "checked_at": "t2", "revision": 3, "form_version": "0.1",
        "answers": {
            "puddling": "yes", "substrate": ["gravel"],
            "species": [{"taxon_id": 1, "name": "Papilio glaucus", "rank": "species", "is_lepidoptera": True, "count": 4}],
            "associated_observations": [99],
            "individuals": 9, "set_by_annotator": ["individuals"],
            # Dropped from the form in 0.5: kept in the database, not exported.
            "confidence": "high", "setting": ["road"], "puddling_photos": [1],
        },
    }]
    notes = [{"id": 1, "observation_id": 7, "author": "u1", "created_at": "t", "body": "hm"}]
    names = {"u1": "Annotator One", "u2": "Annotator Two"}
    rows = list(annotation_rows(FORM, observations, annotations, notes, names))
    assert [r["status"] for r in rows] == ["checked", "not_started"]
    assert rows[0]["covered_by"] == "" and rows[1]["covered_by"] == ""
    assert rows[0]["annotated_by"] == "Annotator One" and rows[0]["checked_by"] == "Annotator Two"
    assert rows[0]["species"] == "Papilio glaucus (4)" and rows[0]["note_count"] == 1
    assert rows[1]["in_latest_snapshot"] is False
    assert rows[0]["set_by_annotator"] == "individuals" and rows[1]["set_by_annotator"] == ""
    assert not {"confidence", "setting", "puddling_photos"} & rows[0].keys() and rows[0]["puddling"] == "yes"
    assert list(species_rows(annotations))[0]["count"] == 4
    assert list(association_rows(annotations)) == [{"observation_id": 7, "associated_observation_id": 99}]


def test_associated_observations_in_sample_are_covered():
    observations = [
        {"id": i, "sources": ["23279=yes"], "record": trim(obs(i)), "first_snapshot": "A", "last_snapshot": "A", "in_latest": True}
        for i in (10, 11, 12)
    ]
    annotations = [{
        "observation_id": 10, "status": "annotated", "needs_discussion": False, "annotated_by": "u1",
        "revision": 1, "form_version": "0.2",
        "answers": {
            "associated_observations": [11, 999],
            "species": [{"taxon_id": 5, "name": "Papilio", "rank": "genus", "is_lepidoptera": True,
                         "count": None, "from_observations": [11, 999]},
                        {"taxon_id": None, "name": "tiny fly", "rank": None, "is_lepidoptera": None,
                         "count": 3, "free_text": True}],
        },
    }]
    rows = {r["observation_id"]: r for r in annotation_rows(FORM, observations, annotations, [], {})}
    assert rows[11]["status"] == "covered" and rows[11]["covered_by"] == "10"
    assert rows[12]["status"] == "not_started"
    species = list(species_rows(annotations))
    assert species[0]["from_observations"] == "11; 999" and species[0]["free_text"] is False
    assert (species[1]["taxon_id"], species[1]["taxon_name"], species[1]["free_text"]) == (None, "tiny fly", True)


def test_find_user_matches_email_ignoring_case():
    from pipeline.annotators import find_user

    users = [{"id": "a", "email": "first@example.org"}, {"id": "b", "email": "Second@Example.org"}, {"id": "c"}]
    assert find_user(users, " second@example.ORG ")["id"] == "b"
    assert find_user(users, "nobody@example.org") is None


class FakeDB:
    """Stands in for the Supabase client: select_all returns canned rows per table."""

    def __init__(self, tables):
        self.tables = tables

    def select_all(self, table, **_):
        return self.tables.get(table, [])


def test_export_leaves_notes_and_history_out_unless_internal(tmp_path):
    db = FakeDB({
        "annotators": [{"user_id": "u1", "display_name": "Annotator One"}],
        "observations": [{"id": 7, "sources": ["23279=yes"], "record": trim(obs(7)), "first_snapshot": "A",
                          "last_snapshot": "A", "in_latest": True}],
        "annotations": [{"observation_id": 7, "status": "annotated", "needs_discussion": False, "annotated_by": "u1",
                         "checked_by": None, "annotated_at": "t1", "checked_at": None, "revision": 1,
                         "form_version": "0.6", "updated_at": "t1", "answers": {"puddling": "yes"}}],
        "annotation_history": [{"id": 1, "observation_id": 7, "changed_by": "u1", "old_row": None,
                                "new_row": {"annotated_by": "u1"}}],
        "notes": [{"id": 1, "observation_id": 7, "author": "u1", "created_at": "t2", "body": "a private note"}],
        "snapshots": [{"id": "A", "retrieved_at": "t0"}],
    })
    export(db, tmp_path / "public", FORM)
    assert sorted(p.name for p in (tmp_path / "public").iterdir()) == [
        "annotations.csv", "associations.csv", "manifest.json", "species.csv"]
    export(db, tmp_path / "internal", FORM, internal=True)
    assert {"notes.csv", "history.jsonl"} <= {p.name for p in (tmp_path / "internal").iterdir()}


LEAVE_OUT = {"field": 23279, "values": ["no", "can't be determined"]}


def test_left_out_when_every_tagger_value_is_not_puddling():
    tags = lambda *values: [{"source": "field", "field_id": 23279, "value": v, "by": "tagger_a"} for v in values]
    other = [{"source": "field", "field_id": 17428, "value": "Yes", "by": "tagger_b"}]
    assert left_out(tags("no"), LEAVE_OUT) == "23279=no"
    assert left_out(tags("can't be determined") + other, LEAVE_OUT) == "23279=can't be determined"
    assert left_out(tags("no", "yes"), LEAVE_OUT) is None  # one tagger still says yes
    assert left_out(other, LEAVE_OUT) is None  # no 23279 tag at all
    assert left_out(tags("no"), None) is None  # no rule configured

    s = Sample(leave_out=LEAVE_OUT)
    for oid, value in [(1, "yes"), (2, "no")]:
        o = obs(oid, ofvs=[ofv(23279, value, 101)])
        s.add(o, field_tags(o, 23279, TAGGERS))
    assert [(r["id"], r["left_out"]) for r in s.rows()] == [(1, None), (2, "23279=no")]
    assert s.count_left_out() == 1
    assert csv_row(next(r for r in s.rows() if r["id"] == 2), [23279])["left_out"] == "23279=no"


class RecordingDB(FakeDB):
    """FakeDB that also records writes."""

    def __init__(self, tables):
        super().__init__(tables)
        self.writes = []

    def upsert(self, table, rows, on_conflict):
        self.writes.append(("upsert", table, rows))

    def update(self, table, values, **filters):
        self.writes.append(("update", table, values, filters))


def snapshot_rows(*specs):
    """Snapshot rows from (id, left_out) pairs."""
    return [{**trim(obs(oid)), "sources": ["23279=no" if why else "23279=yes"], "tags": [], "left_out": why}
            for oid, why in specs]


def test_upload_leaves_tagged_no_out():
    db = RecordingDB({
        "snapshots": [{"id": "A"}],
        "observations": [{"id": 1, "first_snapshot": "A", "in_latest": True},
                         {"id": 2, "first_snapshot": "A", "in_latest": True},
                         {"id": 3, "first_snapshot": "A", "in_latest": True}],
    })
    rows = snapshot_rows((1, None), (2, "23279=no"), (4, None), (5, "23279=no"))
    counts = upload(db, {"snapshot_id": "B", "retrieved_at": "t"}, rows)
    assert counts == {"added": 1, "refreshed": 1, "left_out_not_loaded": 1, "left_out_already_loaded": 1,
                      "not_found": 1, "leaving_list": 2}
    loaded = {r["id"]: r for r in db.writes[1][2]}
    assert sorted(loaded) == [1, 2, 4]  # 5 was never loaded, so it isn't now
    assert loaded[2]["in_latest"] is False and loaded[2]["sources"] == ["23279=no"]
    assert (loaded[1]["first_snapshot"], loaded[4]["first_snapshot"]) == ("A", "B")
    assert db.writes[2] == ("update", "observations", {"in_latest": False}, {"id": "in.(3)"})


def test_upload_changes_nothing_past_max_gone():
    db = RecordingDB({"observations": [{"id": i, "first_snapshot": "A", "in_latest": True} for i in range(1, 6)]})
    try:
        upload(db, {"snapshot_id": "B", "retrieved_at": "t"}, snapshot_rows((1, None), (2, "23279=no")), max_gone=3)
    except TooManyGone as err:
        assert "4 observations would leave" in str(err)
    else:
        raise AssertionError("expected TooManyGone")
    assert db.writes == []
    upload(db, {"snapshot_id": "B", "retrieved_at": "t"}, snapshot_rows((1, None), (2, "23279=no")), max_gone=4)
    assert db.writes
