# Build the best Rubik's Cube solver, 6 December 2026

[![make.fun](https://make.fun/badge/rubiks-cube-solver-01-run-20261206.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261206)
[![Rank](https://make.fun/badge/rubiks-cube-solver-01-run-20261206/permanaraya26-hash/rubiks-cube-solver-01-run-20261206/rank.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261206)
[![Reward](https://make.fun/badge/rubiks-cube-solver-01-run-20261206/permanaraya26-hash/rubiks-cube-solver-01-run-20261206/reward.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261206)

Entry for the [Build the best Rubik's Cube solver, 6 December 2026](https://make.fun/bounty/rubiks-cube-solver-01-run-20261206)
bounty on [make.fun](https://make.fun/) — a from-scratch Kociemba two-phase
solver in Node 22 that answers 10 scrambled cubes in one run.

## Solver

`main.ts` implements the two-phase algorithm from scratch: its own cubie
model, combinadic permutation coordinates, move + pruning tables built by
queue BFS, and an IDA* driver, searching six views (3 axes x normal/inverse)
with a cubie-level whole-cube rotation. Searches are bounded by fixed node
counts (12M per cube), never by the clock, so two runs are byte-identical.

## Practice score (practice only)

On the kit practice set (10 cubes), verified locally with the kit's own
scorer: **700,906** (mean 19.1 moves, all 10 solved, ~7 s wall) vs the house
baseline two-phase 1.0.0 at **585,405** (mean 21.7 moves) — +19.7%. The
scored set is drawn from a later drand round and is unseen, so practice
scores are practice only.

## Run

```sh
MAKEFUN_INPUT_DIR=practice/input MAKEFUN_OUTPUT_DIR=out node main.ts
```

Writes `/output/<id>/solution.txt` (or `$MAKEFUN_OUTPUT_DIR/<id>/solution.txt`)
for each of the 10 instances.
