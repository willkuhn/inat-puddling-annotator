# Puddling annotator

Ever come across a swarm of swallowtails on a muddy road, or a bee lapping sweat off your arm? That's
puddling–insects taking up salts and minerals from wet ground, dung, sweat and the like. It's one of the
easiest insect behaviors to photograph, and iNaturalist users have photographed a lot of it in Great
Smoky Mountains National Park: over 4,600 observations from more than 1,900 observers so far, going back
to 1971.

We're turning those observations into a dataset of what puddles in the Smokies, in what numbers, and on
what. To do that, every observation needs a person to look at the photos and record the same few
details. That's where you come in.

## What annotating involves

You work through the observations on a web page, one at a time, and answer a short form for each:

- Does it actually show puddling? (Some turn out to be resting or nectaring instead.)
- Which insects are at the puddle, and how many of each?
- What are they on (mud, gravel, dung, a sweaty hat…)?
- Is anyone's proboscis or tongue down on the surface?

Most observations take a minute or two, and you can do as many or as few as you like. Annotations get
a second look from another annotator, so nobody has to get everything right alone.

**You don't need to be an expert.** If a photo only lets you get to skippers (Hesperiidae) or bumble bees
(*Bombus*), that's what we record. A laptop or desktop works best, since you'll be judging photos.

## How to join

1. **Try it out.** The [demo](https://willkuhn.github.io/inat-puddling-annotator/?demo) loads 30 recent
   observations and saves only in your own browser, so you can click around without changing anything.
2. **Get added.** Send [Will a message on iNaturalist](https://www.inaturalist.org/people/willkuhn) with
   the email address you'd like to sign in with. There's no password and no account to create.
3. **Read the [getting started guide](docs/getting-started.md),** then sign in at the
   [annotation page](https://willkuhn.github.io/inat-puddling-annotator/) and start on the list.

The [codebook](protocol/codebook.md) spells out what every question means, for when a photo makes you
wonder.

## Where the observations come from

Each one was tagged on iNaturalist by one of us: with the "Puddling behavior?" observation field, two
older puddling fields, or a comment saying "puddling behavior" where the observer doesn't allow fields.
Ones we tagged as not puddling (or couldn't tell) are left out. The list is refreshed from iNaturalist
twice a week, so it grows as we keep tagging. You can browse many of them in the
[Puddling behavior](https://www.inaturalist.org/projects/puddling-behavior) project on iNaturalist. The
photos stay on iNaturalist and belong to the people who took them.

## What happens to the annotations

They're saved in a database that only annotators can see, then published openly in this repo (in
`exports/`) under a CC BY 4.0 license, with each annotation credited to the person who made it. Your
discussion notes stay private.

## Who we are

- **Will Kuhn** ([willkuhn](https://www.inaturalist.org/people/willkuhn) on iNaturalist,
  [willkuhn](https://github.com/willkuhn) on GitHub)
- **Laura Russo** ([lrussoutk](https://www.inaturalist.org/people/lrussoutk) on iNaturalist,
  [lrusso2025](https://github.com/lrusso2025) on GitHub)

Thanks to the iNaturalist observers whose photos make this possible, and to iNaturalist for its open API.

## Under the hood

The annotator is open source. How it works, how to run your own copy for another study, and what's stored
where are in [Under the hood](docs/under-the-hood.md).

## License

- **Code:** MIT (see [LICENSE](LICENSE)).
- **Guide, codebook and other documentation** (`docs/`, `protocol/`, this README):
  [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
- **Annotations** in `exports/`: CC BY 4.0. The iNaturalist observations and photos they describe keep
  their observers' own licenses; many are "all rights reserved".
