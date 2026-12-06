# Getting started as an annotator

Welcome aboard! We're studying puddling–insects taking up salts and minerals from wet ground, dung, sweat
and the like–in Great Smoky Mountains National Park, using observations people have posted to
iNaturalist. The annotator is a web page where we look at each of those observations and record the same
details for every one: what's puddling, how many, on what, and whether it really is puddling at all.

This guide walks through one observation from start to finish. Most take a minute or two. The exact
meaning of every question is in the [codebook](../protocol/codebook.md); keep it open in another tab for
the first few sessions.

**The page:** <https://willkuhn.github.io/inat-puddling-annotator/>

## Before you start

**Get added.** Send Will the email address you'd like to sign in with. He adds you to the annotator list;
you won't get an invitation email, and you don't need a password or an iNaturalist account.

**Use a laptop or desktop.** The page works on a phone, but the photos are much easier to judge on a big
screen.

**Practice first, if you like.** Add `?demo` to the address
(<https://willkuhn.github.io/inat-puddling-annotator/?demo>) to try everything on 30 recent observations.
Demo mode saves only in your own browser, so nothing you do there reaches the real data.

## 1. Sign in

![The sign-in screen](images/sign-in.jpg)

Enter your email address and click **Email me a sign-in code**. We'll email you a 6-digit code; type it into
the page. A few things to know:

- The email can take a few minutes, especially at universities, where mail gets scanned before it's
  delivered. Check your spam folder too.
- If you ask for a second code, only the newest one works.
- You stay signed in on that browser, so you'll only do this once per computer.

## 2. The list

![The observation list, filtered to one observer](images/list.jpg)

After signing in you land on the list of every observation in the sample. The boxes along the top count
where things stand. Below them:

- **Show** picks which observations to list. It starts on **To annotate** (nobody has saved anything yet).
  **For me to check** lists other people's annotations waiting for a second look (see step 9).
- **Source** says why an observation is in the sample. `23279=yes` and `23279=maybe` are our "Puddling
  behavior?" tag on iNaturalist; `17428` and `500` are two older puddling fields; `comment` means one of us
  left a "puddling behavior" comment on an observer's page instead.
- **Search** matches a taxon, an observer's iNat login, or an observation number.

Click an observation number to open it. Once you're in, **Next** and **Previous** walk through the list as
it's currently filtered.

## 3. An observation

![An observation, with photos on the left and the form on the right](images/observation.jpg)

Photos are on the left. Click a thumbnail to switch photos, or the big photo to open it full size. Below
the photos are the observation's description, comments, date, place and the puddling tags it already has.
**Open on iNaturalist** (top right) opens the observation itself, which is handy for reading the full
comment thread or checking an ID.

The form is on the right, in six short parts. Some answers fill themselves in from your other answers;
those are marked **auto**. You can always change one, and then it's marked **set by you** and stays the way
you left it.

## 4. First look: is it puddling?

The first question is the most important one: **Does this observation depict puddling behavior?** Puddling
means an insect appears to be taking up salts or minerals from a substrate (the surface it's standing on),
not drinking nectar or just resting.

![An observation our sweep marked Maybe, with the prompt to save it as Maybe](images/maybe-prompt.jpg)

When our first pass through iNaturalist (the "sweep") marked an observation **Maybe**, the answer starts as
Maybe and the page says so. Have a quick look:

- If it is puddling, click **Yes** and carry on with the rest of the form.
- If it isn't, click **No** and save.
- If you're also unsure, click **Save as Maybe and next**. That records Maybe, moves you on, and takes the
  observation off everyone's to-do list. Maybes don't need any more detail, and nobody needs to check
  them.

## 5. Same puddle: associated observations

Puddles often draw a crowd, and different people (or the same person) may have photographed the same
puddle. If you spot other iNaturalist observations of the same puddle at the same time, add them here.

![Same-day observations found nearby, with one added](images/associated.jpg)

Click **Find same-day observations within** to search for observations from the same day close by. GPS
can be off by more than 50 m, so try 100 or 250 m if nothing turns up. Add only the ones that clearly show
the same puddle. You can also paste iNaturalist links or observation numbers into the box.

Each one you add:

- puts its taxon into Puddling species (step 6), so you only need to fill in the count,
- adds its photos after this observation's in the viewer, and
- moves it out of our annotation list if it's already there, so we don't annotate it twice.

## 6. Insects

![Searching for a taxon in Puddling species](images/species-search.png)

Add one row for each kind of insect you see at the puddle, across all the photos. The observer's own ID is
already listed as the first row (and any associated observations' IDs come in the same way), so often you
only need to fill in counts. For anything else, start typing a name and pick from the list. If you can't
get to species, use a broader taxon, like bumble bees (*Bombus*) or butterflies (Papilionoidea). For
anything too blurry to place at all, type a short label (e.g., "small brown moth") and pick **Add as
unidentified**. Remove a row with **Remove** if it doesn't belong.

![A species row with a count, and the counts that fill themselves in](images/species-row.jpg)

Then enter how many individuals of each you can see. **Number of individuals**, **Number of species in
puddle** and **Non-Lepidoptera present?** fill themselves in from the rows. Tick **Count is a minimum** when
some are out of frame, hidden, or too many to count.

## 7. Substrate

![Substrate choices, with one marked as primary](images/substrate.jpg)

Check every substrate the insects are on, then click the ☆ on the one most of them are on to mark it as
the **primary** substrate. If only one is checked, it becomes the primary on its own. Use **Can't tell**
when you can't see what they're on, and **Other** plus a note in **Substrate remarks** for anything not on
the list.

**Does the substrate look wet?** is about visible moisture: a sheen, or dark wet patches.

## 8. Behavior, remarks and saving

![The last questions, the save buttons and notes](images/save-and-notes.jpg)

**Proboscis or tongue extended?** is Yes if any individual's proboscis or tongue is touching the substrate.
**Remarks** is for anything else, such as a count the observer mentions in their description.

Then save:

- **Save and next** (Ctrl+Enter) saves and opens the next observation in your list. This is the one you'll
  use most.
- **Save** (Ctrl+S) saves and stays put.
- **Skip** (the ] key) moves on without saving anything; the observation stays on the to-do list. [ goes
  back to the previous one.

Yellow warnings above the buttons point out answers that don't agree with each other (e.g., Other is
checked but there's no remark). They don't stop you from saving.

**Notes** (below the buttons) are for talking it over: what you weren't sure about, or a question for
whoever checks it. Notes can't be edited or deleted, and every save is kept in the history at the bottom
of the page, so nothing is lost.

## 9. Checking someone else's annotation

Every annotation gets a second look from a different person. Pick **For me to check** under Show to list
annotations that are waiting for you.

![An annotation saved by someone else, with the Mark checked button (demo mode)](images/checking.jpg)

Go through the answers against the photos. If you agree, click **Mark checked**. If something's off, fix it
and save; you then become the annotator, and it goes back into line for someone else to check. If you're
not sure, click **Flag for discussion** and add a note saying why.

You can't check your own annotations, and Maybes don't need checking.

## Good to know

**Two people, one observation.** If someone else saves an observation while you have it open, your save is
stopped and the page tells you. Click **Load the saved version** to see their answers, then redo your
changes if they still apply.

**New observations.** The list is refreshed from iNaturalist twice a week (Monday and Thursday mornings),
so observations we've newly tagged show up then. Ones we tagged as not puddling stay off the list. If an
observation's tag changes to no, or the observation is deleted or made private, it leaves To annotate and
shows a "left out" badge under **All**.

**Form versions.** The header shows the form version (e.g., "Form v0.6"). When we change a question, the
version goes up, and annotations saved with an older form say so next to their status. The
[codebook's change log](../protocol/codebook.md#change-log) lists what changed.

**Questions?** Add a note on the observation, or ask Will.
