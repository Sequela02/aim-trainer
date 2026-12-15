# aim-trainer

A browser aim trainer whose game rules are written in
[Accord](https://github.com/sequelcore/accord) and proved before they run.

Targets appear one at a time; click them before the clock runs out. A hit is
worth 100 points plus 10 for each hit already in the streak, up to 200. You
choose the target size and a round of 15, 30 or 60 seconds, and the page keeps
your best score for each pair.

## What is proved

[`rules/round.accord`](rules/round.accord) holds the round as an Accord
machine. `accord check` proves, with the Z3 and cvc5 solvers, that every
reachable state keeps these invariants:

- hits never exceed shots;
- a miss never scores, and the score stays between 100 and 200 per hit;
- the clock stays between zero and the round's length, and the round is over
  exactly when it reaches zero;
- a target is always inside the arena, and none is left once the round is over;
- no arithmetic overflows `i32`.

The page around the rules ([`web/game.js`](web/game.js)) draws, reads the mouse,
picks random target positions and keeps time. It is not proved: every change to
the round goes through the generated machine, whose functions refuse a call
that breaks the rules' preconditions.

## Build

You need Node.js 23.2 or later and a built checkout of Accord with its solvers
(`cargo build`, then `scripts/install-solvers.sh`).

```sh
ACCORD_REPO=/path/to/accord . ./env.sh
node build.mjs              # prove the rules, regenerate web/generated/round.ts, bundle
node build.mjs --bundle-only  # bundle the round.ts already generated
```

`accord build` writes nothing unless every obligation is proved and every
example passes. The result is `dist/index.html`, one file that opens straight
from disk.

Built and checked against Accord at
[`7b1a6fe`](https://github.com/sequelcore/accord/commit/7b1a6fe); Accord is
experimental, and a later revision may reject or change these rules.

## Licenses

Barlow and Barlow Condensed are under the SIL Open Font License 1.1
([`assets/fonts/OFL.txt`](assets/fonts/OFL.txt)).
