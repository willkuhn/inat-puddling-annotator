# Puddling annotation codebook

**Form version 0.2 (draft).** Every saved annotation records the form version it was made with. When a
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

### Puddling?
Your verdict after a close look: **yes**, **no**, or **maybe**. This can differ from the sweep tag.
Puddling here means an insect appears to be taking up salts or minerals from a substrate (field 23279's
definition), not drinking nectar or resting.
*Open question:* should "maybe" observations be fully annotated, or only the verdict?

### Puddling substrate
Tick every substrate the insects are on. Use **can't tell** when the substrate is not visible or not
identifiable. Use **other** and describe it in Substrate remarks.

| Value | Use for |
|---|---|
| Gravel | Loose stones, mostly pea-sized to fist-sized |
| Dung | Feces of any animal |
| Soil | Bare earth, dry or damp, not mud |
| Sand | Sand, including stream-side sand bars |
| Carcass | Dead animals or their fluids |
| Mud | Wet, soft soil |
| Shoes/socks | Footwear and socks, worn or not |
| Other clothing | Clothing other than shoes and socks; hats, packs and gear go under Other |
| Green vegetation | Living leaves or stems |
| Wood | Logs, boards, bark, dead wood |
| Human body | Skin, hair, and so on |
| Rock (bare) | Bedrock or large stones, not gravel |
| Pavement/road | Asphalt, concrete, packed road surface |
| Other | Anything else (describe it in Substrate remarks) |
| Can't tell | Substrate not visible or not identifiable |

*To settle:* where a gravel road ends and pavement/road begins.

### Main substrate
The one substrate most of the insects are on. Must be one of the ticked substrates.

### Does the substrate look wet?
**Yes** for visible moisture, sheen, or dark wet patches. **No** for visibly dry. **Can't tell** otherwise.
Recorded because wet patches on otherwise dry ground may indicate urine.

### Proboscis extended?
**Yes** if any individual's proboscis touches or reaches toward the substrate. **Can't tell** when no
proboscis is visible clearly enough to judge.

### Substrate remarks
Anything about the substrate the choices don't capture.

### Number of individuals
The most individuals visible in any **one** photo, counting all insects in the puddle (not only
Lepidoptera). Don't add counts across photos, since the same individuals are often photographed again.

### Count is a minimum
Tick when individuals are cut off by the frame, hidden, or too dense to count exactly.

### Count reported by the observer
Only if the description or a comment gives a number. Leave empty otherwise.

### Puddling species
Adding an associated observation adds its current iNat taxon here automatically (marked "from" that
observation), with the count left blank; correct the rank or remove it if the photos say otherwise.
Otherwise, one row per taxon, using the iNaturalist taxon lookup, at the finest rank you are confident in. Give the
count of individuals of that taxon (most in any one photo). Unidentifiable insects can go in at a coarse
rank, such as Lepidoptera or Hymenoptera. Include the observation's own taxon if it is in the puddle.

### Number of species in puddle
Your best estimate of how many species are present, including any you couldn't identify. It can be larger
than the number of species-rank rows, but not smaller.

### Non-Lepidoptera present?
Any non-Lepidoptera in the puddle. Add them to Puddling species when you can identify them at any rank.

### Non-Lep remarks
What the non-Lepidoptera are or are doing.

### Associated observations
Other iNaturalist observations of the same puddle at the same time, by anyone. The page can search for
observations on the same date within 50, 100 or 250 m (GPS error is often larger than 50 m); add only
those that show the same puddle.

### Photos showing puddling
The photo numbers (in the observation's order) that the annotation is based on.

### Confidence
**High**, **medium**, or **low**: how sure you are of this annotation overall, given the photos.

### Remarks
Anything else.

## Change log

- 0.1 (2026-11-27): first draft, from the field list agreed in planning.
- 0.2 (2026-11-27): associated observations add their taxa to Puddling species and cover observations
  in the sample (taking them out of To annotate). Species rows can carry `from_observations`.
