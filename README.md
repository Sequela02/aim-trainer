# aim-trainer

A 3D browser aim trainer whose game rules are written in
[Accord](https://github.com/sequelcore/accord) and proved before they run.

You stand in a range and turn with the mouse. Spherical targets appear one at a
time, 6 to 9 m away; click to shoot them before the clock runs out. A hit is
worth 100 points plus 10 for each hit already in the streak, up to 200. You
choose the target size, a round of 15, 30 or 60 seconds and the mouse
sensitivity, and the page keeps your best score for each size and length. It
needs a mouse.

## What is proved

[`rules/round.accord`](rules/round.accord) holds the round as an Accord
machine. A shot is a direction from the eye, and the machine decides whether it
passes through the target with `space3d`'s `ray_hits_sphere`. `accord check`
proves, with the Z3 and cvc5 solvers, that every reachable state keeps these
invariants:

- hits never exceed shots;
- a miss never scores, and the score stays between 100 and 200 per hit;
- the clock stays between zero and the round's length, and the round is over
  exactly when it reaches zero;
- a target is always inside the range, and none is left once the round is over;
- no arithmetic overflows `i32` or `i64`.

Targets sit on a 10 cm grid and a shot is `(dx, dy, -500)`, so each event has
few enough arguments for Accord's explorer to try them all and confirm that
every event can happen.

The page around the rules ([`web/game.js`](web/game.js)) draws the range with
[Three.js](https://threejs.org), turns the mouse's movement into a view
direction, picks random target positions and keeps time. It is not proved: every change to
the round goes through the generated machine, whose functions refuse a call
that breaks the rules' preconditions.

## space3d

[`rules/space3d.accord`](rules/space3d.accord) is integer 3D math in millimetres:
`Vec3`, squared lengths, and `ray_hits_sphere`,
whether a shot from the eye along a direction passes within a target's radius.
Every product is proved to fit `i64`. The contract proves that an eye inside the
sphere hits and that a sphere behind the eye misses; the case of a sphere ahead
is checked by examples only, and declared `open when`, because the full condition
makes Z3 run out of time.

### Gaps found in Accord

What this project needed and Accord did not offer, as of `7b1a6fe`:

- `accord build` refuses imports between packages, so `space3d` is a file in the
  same folder rather than a package of its own
  ([accord#211](https://github.com/sequelcore/accord/issues/211)).
- `accord build` refuses a `requires` that calls a spec function, so the bounds
  are written out in each `requires`
  ([accord#212](https://github.com/sequelcore/accord/issues/212)).
- An `ensures` equating degree-4 products (squared lengths times squared lengths)
  times out in Z3, even when the body has the same shape
  ([accord#213](https://github.com/sequelcore/accord/issues/213)).
- The explorer gives up on an event whose arguments have many combinations, so
  target positions and shot directions are on coarser grids than the geometry
  needs ([accord#214](https://github.com/sequelcore/accord/issues/214)).
- Naming a value `length` fails with only "expected a name"
  ([accord#215](https://github.com/sequelcore/accord/issues/215)).
- Native code builds only executables, so a native host can't call the rules
  the way this page calls the TypeScript
  ([accord#216](https://github.com/sequelcore/accord/issues/216)).
- No number type other than integers, and no division (in stage 13's scope,
  [accord#142](https://github.com/sequelcore/accord/issues/142#issuecomment-7729558993)).

## Measurements

Browser baseline, 2026-12-15, `07fa148`: scripted Chromium at 1920×1080 with the
frame limit and vsync off, AMD Radeon RX 6600 through Direct3D 11.

| Measure | Value |
|---|---|
| Frame rate during a round | 711 fps |
| Frame time, median / 95th percentile | 0.7 ms / 2.7 ms |
| `tick` (every frame), generated TypeScript in Node | 1.3 µs |
| `start` + `spawn` + `shoot` | 3.4 µs |

Drawing takes nearly all of each frame; the rules take about 0.02% of a 144 Hz
frame. Input latency was not measured. With software rendering (SwiftShader, no
GPU) the page is unplayable, about 1 fps.

## Build

You need Node.js (built with 24) and a built checkout of Accord with its solvers
(`cargo build`, then `scripts/install-solvers.sh`).

```sh
npm install
ACCORD_REPO=/path/to/accord . ./env.sh
node build.mjs              # prove the rules, regenerate web/generated, bundle
node build.mjs --bundle-only  # bundle the web/generated already there
```

`accord build` writes nothing unless every obligation is proved and every
example passes. The result is `dist/index.html`, one file that opens straight
from disk.

Built and checked against Accord at
[`7b1a6fe`](https://github.com/sequelcore/accord/commit/7b1a6fe); Accord is
experimental, and a later revision may reject or change these rules.

## Licenses

Three.js is under the MIT license and is bundled into `dist/index.html`.
Barlow and Barlow Condensed are under the SIL Open Font License 1.1
([`assets/fonts/OFL.txt`](assets/fonts/OFL.txt)).
