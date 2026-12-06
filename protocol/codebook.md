# Puddling annotation codebook

**Form version 0.6 (draft).** Every saved annotation records the form version it was made with. When a
definition below changes, raise the version in `web/form.json` and add a line to the change log at the end.

## What is in the sample

An observation enters the sample when one of the project's taggers (listed in `config/intake.json`) has
marked it on iNaturalist in one of these ways:

| Source label | Meaning |
|---|---|
| `23279=yes`, `23279=maybe` | Field 23279 "Puddling behavior?" |
| `17428=<value>` | Field 17428 "Lepidopterans aggregating/Roosting/mud puddling" |
| `500=<value>` | Field 500 "Butterfly Puddling Substrate" (free text) |
| `comment` | A tagger's comment containing "puddl", used where the observer blocks fields |
| `manual` | Listed in `config/manual_additions.csv`, with a reason |

Tags added by anyone else are left out. So are observations the taggers judged not puddling: when every
value a tagger gave field 23279 is `no` or `can't be determined`, the observation is left out of the
annotation list, whatever its other tags. It stays in the snapshot, with `left_out` giving the reason
(rule `leave_out` in `config/intake.json`).

The intake runs twice a week, and by hand when needed. Each run that finds a change is saved as a dated
snapshot (see `snapshots/`). An observation that later leaves the sample (its 23279 tag changed to `no`
or `can't be determined`, its tag removed, or the observation deleted or made private) keeps any
annotation it has but is no longer listed To annotate; exports mark it `in_latest_snapshot` = false.

## Workflow rules

- Each observation has one shared annotation. Anyone can edit it.
- **Annotated:** someone saved values. The last person to change the values is the annotator.
- **Checked:** a second person looked at the annotation and agreed with it as it stands. You can't check
  your own annotation. Changing any value after a check undoes the check, so it must be checked again.
- **Saved as Maybe:** an annotation whose verdict is Maybe needs no check. It stays Annotated (that is its
  `status` in exports) but is left out of "For me to check" and listed under "Saved as Maybe". Changing
  the verdict to Yes or No puts it back in line for checking.
- **Needs discussion:** flag it and add a note saying what is unclear. Clear the flag once you agree.
- **Covered:** an observation in the sample that another observation's annotation lists as an associated
  observation (same puddle). It leaves the To annotate list and needs no annotation of its own unless it
  shows a different puddle. Removing the association puts it back. Exports give `covered_by`.
- **Skip** moves to the next observation without recording anything; the skipped one stays To annotate.
- Notes can't be edited or deleted. Every save is kept in the history with who, when, and the old and new
  values.

## Fields

The form is in six parts, in the order you'd fill it in: a first look (the puddling verdict), the same
puddle, the insects, the substrate, behavior, and a wrap-up.

**Filled in by the form.** Some fields fill themselves in from other answers, marked "auto" on the page:
the puddling verdict, Number of individuals, Number of species, Non-Lepidoptera present?, and Primary
substrate.
You can change any of them. A changed one is marked "set by you", keeps your value even when the other
answers change, and is listed in the export's `set_by_annotator` column. Each rule is given below.

### First look

#### Does this observation depict puddling behavior?
Key `puddling`. Your verdict after a look at the photos: **yes**, **no**, or **maybe**. This can differ from
the sweep tag. Puddling here means an insect appears to be taking up salts or minerals from a substrate
(field 23279's definition), not drinking nectar or resting. *Filled in:* **Maybe** when the sweep tag is
`23279=maybe`; **Yes** once any substrate is ticked, Puddling species has a row beyond the observation's
own starting taxon (or that row has a count), or Proboscis or tongue extended is Yes.

**Maybe observations get only the verdict.** They aren't useful for the study, so when the sweep said Maybe
the page says so above the form. Have a quick look: if it is puddling, answer Yes and annotate it as usual;
if it isn't, answer No; if you're also unsure, click **Save as Maybe and next**, which saves just the
verdict, takes it off the To annotate list, and needs no check. (Skip would leave it there to come back
to.)

### Same puddle

#### Associated observations
Other iNaturalist observations of the same puddle at the same time, by anyone. The page can search for
observations on the same date within 50, 100 or 250 m (GPS error is often larger than 50 m); add only
those that show the same puddle. Each one's current iNat taxon goes into Puddling species (marked "from"
that observation), its photos are shown after this observation's photos, grouped under its ID, and
any that are in the sample are covered (see Workflow rules). The page warns when one is from a
different day or more than 250 m away.

### Insects

#### Puddling species
One row per taxon, using the iNaturalist taxon lookup, at the finest rank you are confident in, with the
count of individuals of that taxon (most in any one photo). Coarse ranks are fine, such as Lepidoptera or
Hymenoptera. A new annotation starts with the observation's own taxon already listed, and taxa from
associated observations arrive the same way, all with the count blank. Fill in the counts, and correct
the rank or remove a row if the photos say otherwise. The starting row isn't saved with a No or Maybe
verdict unless you've given it a count.

For something countable that can't be put to any taxon, type a short label (such as "small brown moth")
and choose **Add as unidentified**. These rows go at the end of the list, have no taxon ID, and say
whether they are Lepidoptera (Lep, non-Lep, or can't tell).

#### Number of individuals
*Filled in:* the sum of the counts in Puddling species (rows without a count add nothing).
Change it when the sum is wrong, for example when the taxa's highest counts come from different photos
of the same individuals. Count all insects in the puddle, not only Lepidoptera.

#### Count is a minimum
Tick when individuals are cut off by the frame, hidden, or too dense to count exactly.

#### Number of species in puddle
*Filled in:* the number of rows in Puddling species, unidentified rows included.
Change it to your best estimate of how many species are present when that differs, such as two rows at
genus rank that could be one species. It can't be smaller than the number of species-rank rows.

#### Non-Lepidoptera present?
*Filled in:* **Yes** if any row is non-Lepidoptera; otherwise **Can't tell** if an unidentified row might
be; otherwise **No**. Add non-Lepidoptera to Puddling species when you can identify them at any rank.

#### Non-Lep remarks
What the non-Lepidoptera are or are doing.

### Substrate

#### Puddling substrate and primary substrate
Tick every substrate the insects are on, then mark the **primary** one (the one most of the insects are
on) with ☆. *Filled in:* when only one substrate is ticked, it is the primary. Use **can't tell** when the
substrate is not visible or not identifiable, and **other** with a description in Substrate remarks.

| Group | Value | Use for |
|---|---|---|
| Ground | Soil | Bare earth, dry or damp, not mud |
| | Clay | Exposed clay, wet or dry: smooth and dense, often red, orange, yellow or gray. Tick Mud too if it's saturated and soft |
| | Mud | Saturated, soft soil. Damp but firm soil is Soil, with wet = Yes |
| | Sand | Sand, including stream-side sand bars |
| | Gravel | Loose stones, mostly pea-sized to fist-sized |
| | Bare rock | Bedrock or large stones, not gravel |
| | Leaf litter | Dead leaves on the ground |
| | Ash or charcoal | Fire rings, burned wood, burned ground |
| Organic | Dung | Feces of any animal |
| | Carcass | Dead animals or their fluids |
| | Green vegetation | Living leaves or stems |
| | Wood | Logs, boards, bark, dead wood |
| People | Pavement | Asphalt or concrete. A packed dirt or gravel road is Soil or Gravel |
| | Shoes/socks | Footwear and socks, worn or not |
| | Other clothing | Clothing other than shoes and socks, including hats |
| | Gear | Packs, trekking poles, bikes, vehicles, and other equipment |
| | Human body | Skin, hair, and so on |
| Other | Other | Anything else (describe it in Substrate remarks) |
| | Can't tell | Substrate not visible or not identifiable |

#### Does the substrate look wet?
**Yes** for visible moisture, sheen, or dark wet patches. **No** for visibly dry. **Can't tell** otherwise.
Recorded because wet patches on otherwise dry ground may indicate urine.

#### Substrate remarks
Anything about the substrate the choices don't capture, including what "Other" is (the page
warns when Other is ticked and this is empty).

### Behavior

#### Proboscis or tongue extended?
**Yes** if any individual's proboscis or tongue is touching the substrate, as when it is licking it.
**Can't tell** when no mouthparts are visible clearly enough to judge.

### Wrap-up

#### Remarks
Anything else. A count the observer gives in the description or a comment goes here (the description and
comments are shown beside the photos).


## Change log

- 0.1 (2026-11-27): first draft, from the field list agreed in planning.
- 0.2 (2026-11-27): associated observations add their taxa to Puddling species and cover observations
  in the sample (taking them out of To annotate). Species rows can carry `from_observations`.
- 0.3 (2026-11-28): fields reordered into five parts, with Puddling? last. Puddling?, Number of
  individuals, Number of species, Non-Lepidoptera present? and Primary substrate fill themselves in
  (overrides listed in `set_by_annotator`). "Main substrate" renamed Primary substrate and picked on the
  substrate list. Leaf litter added; substrates grouped. Puddling species takes unidentified rows
  (`free_text`). Number of individuals is now the sum of the species counts, not the most in one photo.
  New Setting field (where the puddle is). Substrates Ash or charcoal and Gear added; Pavement/road
  renamed Pavement, since roads now go under Setting. Proboscis extended became Proboscis or tongue
  extended, meaning touching the substrate (no longer "or reaching toward"). Puddling? is now labeled
  "Does this observation depict puddling behavior?". Help text rewritten by Will.
  "Count reported by the observer" removed (use Remarks). Annotations made with 0.1 and 0.2 were cleared.
  - 2026-11-29, still 0.3 (no definition changed): Photos showing puddling fills in photo 1 when there's
    only one photo. The 3 one-photo annotations saved before this already had photo 1.
- 0.4 (2026-11-29): associated observations' photos join the photo set, and Photos showing puddling can
  list them (`id:n`). Annotations made with 0.3 that have associated observations could only tick this
  observation's photos.
- 0.5 (2026-11-29): the puddling verdict moved back to the top (First look). It fills in Maybe when the
  sweep tag is `23279=maybe`, and Maybe observations get only the verdict ("Save as Maybe and next").
  Removed: Confidence (redundant with the verdict), Photos showing puddling, and Setting (rarely
  visible in the photos; Puddling substrate covers what's needed). "Setting and substrate remarks" is
  Substrate remarks again. Answers saved with earlier versions keep their `confidence`,
  `puddling_photos` and `setting` values in the database, but they are no longer shown or exported.
  Associated observations' photos are still shown with this observation's. Annotations saved as Maybe
  need no check.
- 0.6 (2026-11-29): substrate Clay added. "Rock (bare)" relabeled Bare rock (same meaning; value still
  `rock`).
  - 2026-11-29, still 0.6 (no definition changed): new annotations start with the observation's own taxon
    in Puddling species, count blank, like an associated observation's taxon.
  - 2026-12-06, still 0.6 (no definition changed): observations tagged `23279=no` or `can't be determined`
    are left out of the annotation list (they used to be listed). One such observation had been loaded,
    with no annotation.
