# Puddling annotation codebook

**Form version 0.4 (draft).** Every saved annotation records the form version it was made with. When a
definition below changes, raise the version in `web/form.json` and add a line to the change log at the end.

## What is in the sample

An observation enters the sample when one of the project's taggers (listed in `intake/config.json`) has
marked it on iNaturalist in one of these ways:

| Source label | Meaning |
|---|---|
| `23279=yes`, `23279=maybe`, `23279=no` | Field 23279 "Puddling behavior?" |
| `17428=<value>` | Field 17428 "Lepidopterans aggregating/Roosting/mud puddling" |
| `500=<value>` | Field 500 "Butterfly Puddling Substrate" (free text) |
| `comment` | A tagger's comment containing "puddl", used where the observer blocks fields |
| `manual` | Listed in `intake/manual_additions.csv`, with a reason |

Tags added by anyone else are left out. Each intake run is saved as a dated snapshot (see `snapshots/`).

## Workflow rules

- Each observation has one shared annotation. Anyone can edit it.
- **Annotated:** someone saved values. The last person to change the values is the annotator.
- **Checked:** a second person looked at the annotation and agreed with it as it stands. You can't check
  your own annotation. Changing any value after a check undoes the check, so it must be checked again.
- **Needs discussion:** flag it and add a note saying what is unclear. Clear the flag once you agree.
- **Covered:** an observation in the sample that another observation's annotation lists as an associated
  observation (same puddle). It leaves the To annotate list and needs no annotation of its own unless it
  shows a different puddle. Removing the association puts it back. Exports give `covered_by`.
- **Skip** moves to the next observation without recording anything; the skipped one stays To annotate.
- Notes can't be edited or deleted. Every save is kept in the history with who, when, and the old and new
  values.

## Fields

The form is in five parts, in the order you'd fill it in: the same puddle, the insects, the setting and
substrate, behavior and photos, and a wrap-up.

**Filled in by the form.** Some fields fill themselves in from other answers, marked "auto" on the page:
Number of individuals, Number of species, Non-Lepidoptera present?, Primary substrate, and the puddling
verdict.
You can change any of them. A changed one is marked "set by you", keeps your value even when the other
answers change, and is listed in the export's `set_by_annotator` column. Each rule is given below.

### Same puddle

#### Associated observations
Other iNaturalist observations of the same puddle at the same time, by anyone. The page can search for
observations on the same date within 50, 100 or 250 m (GPS error is often larger than 50 m); add only
those that show the same puddle. Each one's current iNat taxon goes into Puddling species (marked "from"
that observation), its photos are added after this observation's photos (see Photos showing puddling),
and any that are in the sample are covered (see Workflow rules). The page warns when one is from a
different day or more than 250 m away.

### Insects

#### Puddling species
One row per taxon, using the iNaturalist taxon lookup, at the finest rank you are confident in, with the
count of individuals of that taxon (most in any one photo). Coarse ranks are fine, such as Lepidoptera or
Hymenoptera. Include the observation's own taxon if it is in the puddle. Taxa from associated
observations arrive with the count blank; correct the rank or remove the row if the photos say otherwise.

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

### Setting and substrate

#### Setting
Where the puddle is: the place, as opposed to the material the insects are on. Tick more than one when
they overlap, such as a trail crossing a stream or a road along one. A gravel road is Setting **Road**
with substrate **Gravel**; a paved one is Road with **Pavement**.

| Value | Use for |
|---|---|
| Stream or river bank | Banks, sand bars, and rocks in or beside flowing water |
| Seep, spring, or wet rock face | Water seeping from the ground or a road cut, away from a stream |
| Trail | A hiking or horse trail, including its edges |
| Road (paved or unpaved) | A road surface or its shoulder |
| Parking area or pullout | Parking lots and roadside pullouts |
| Campsite or picnic area | Campgrounds, backcountry sites, picnic areas, fire rings |
| Building or bridge | On or beside a building, bridge, wall, or other structure |
| Field or meadow | Open, grassy ground, such as Cades Cove fields |
| Forest, off trail | Under the forest canopy, away from trails and roads |
| Other | Anything else (describe it in remarks) |
| Can't tell | The photos don't show enough of the surroundings |

#### Puddling substrate and primary substrate
Tick every substrate the insects are on, then mark the **primary** one (the one most of the insects are
on) with ☆. *Filled in:* when only one substrate is ticked, it is the primary. Use **can't tell** when the
substrate is not visible or not identifiable, and **other** with a description in Substrate remarks.

| Group | Value | Use for |
|---|---|---|
| Ground | Soil | Bare earth, dry or damp, not mud |
| | Mud | Saturated, soft soil. Damp but firm soil is Soil, with wet = Yes |
| | Sand | Sand, including stream-side sand bars |
| | Gravel | Loose stones, mostly pea-sized to fist-sized |
| | Rock (bare) | Bedrock or large stones, not gravel |
| | Leaf litter | Dead leaves on the ground |
| | Ash or charcoal | Fire rings, burned wood, burned ground |
| Organic | Dung | Feces of any animal |
| | Carcass | Dead animals or their fluids |
| | Green vegetation | Living leaves or stems |
| | Wood | Logs, boards, bark, dead wood |
| People | Pavement | Asphalt or concrete. A packed dirt or gravel road is Soil or Gravel (Setting: Road) |
| | Shoes/socks | Footwear and socks, worn or not |
| | Other clothing | Clothing other than shoes and socks, including hats |
| | Gear | Packs, trekking poles, bikes, vehicles, and other equipment |
| | Human body | Skin, hair, and so on |
| Other | Other | Anything else (describe it in Substrate remarks) |
| | Can't tell | Substrate not visible or not identifiable |

#### Does the substrate look wet?
**Yes** for visible moisture, sheen, or dark wet patches. **No** for visibly dry. **Can't tell** otherwise.
Recorded because wet patches on otherwise dry ground may indicate urine.

#### Setting and substrate remarks
Anything about the setting or substrate the choices don't capture, including what "Other" is (the page
warns when Other is ticked and this is empty).

### Behavior and photos

#### Proboscis or tongue extended?
**Yes** if any individual's proboscis or tongue is touching the substrate, as when it is licking it.
**Can't tell** when no mouthparts are visible clearly enough to judge.

#### Photos showing puddling
The photos that the annotation is based on, from this observation and its associated observations.
This observation's photos are stored as their numbers (1, 2, … in the observation's order); an associated
observation's as `id:n` (photo n of observation id), e.g. `1; 3; 416190079:2`. Removing an associated
observation unticks its photos. *Filled in:* photo 1 when this observation has only one photo, unless
Puddling? is No. "Select all" ticks every photo shown.

### Wrap-up

#### Remarks
Anything else. A count the observer gives in the description or a comment goes here (the description and
comments are shown beside the photos).

#### Confidence
**High**, **medium**, or **low**: how sure you are of this annotation overall, given the photos.

#### Does this observation depict puddling behavior?
Key `puddling`. Your verdict after a close look: **yes**, **no**, or **maybe**. This can differ from the sweep tag.
Puddling here means an insect appears to be taking up salts or minerals from a substrate (field 23279's
definition), not drinking nectar or resting. *Filled in:* **Yes** once any substrate is ticked, any row is
in Puddling species, or Proboscis or tongue extended is Yes. Otherwise choose No or Maybe.
*Open question:* should "maybe" observations be fully annotated, or only the verdict?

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
