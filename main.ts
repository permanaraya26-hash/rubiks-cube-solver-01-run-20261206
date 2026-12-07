// Rubik's Cube solver — a from-scratch Kociemba two-phase implementation.
// Written for rubiks-cube-solver-01-run-20261206. No code is copied from the
// kit's baseline or from any other solver: the coordinates, tables and search
// below are my own code, built on the published two-phase algorithm
// (Kociemba) and the standard cubie model (Kociemba facelet order).
//
// Deterministic: every search is bounded by a fixed node count, never by the
// wall clock, so two runs write identical bytes. The solver tries six views
// of each cube (three axes x normal/inverse) and keeps the shortest solution.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const FACES = 'URFDLB';
const fi = (face, n) => 9 * FACES.indexOf(face) + n - 1;
// Corner facelet triples, corners URF, UFL, ULB, UBR, DFR, DLF, DBL, DRB.
const CF = [
  [fi('U', 9), fi('R', 1), fi('F', 3)], [fi('U', 7), fi('F', 1), fi('L', 3)],
  [fi('U', 1), fi('L', 1), fi('B', 3)], [fi('U', 3), fi('B', 1), fi('R', 3)],
  [fi('D', 3), fi('F', 9), fi('R', 7)], [fi('D', 1), fi('L', 9), fi('F', 7)],
  [fi('D', 7), fi('B', 9), fi('L', 7)], [fi('D', 9), fi('R', 9), fi('B', 7)],
];
// Edge facelet pairs, edges UR, UF, UL, UB, DR, DF, DL, DB, FR, FL, BL, BR.
const EF = [
  [fi('U', 6), fi('R', 2)], [fi('U', 8), fi('F', 2)], [fi('U', 4), fi('L', 2)], [fi('U', 2), fi('B', 2)],
  [fi('D', 6), fi('R', 8)], [fi('D', 2), fi('F', 8)], [fi('D', 4), fi('L', 8)], [fi('D', 8), fi('B', 8)],
  [fi('F', 6), fi('R', 4)], [fi('F', 4), fi('L', 6)], [fi('B', 6), fi('L', 4)], [fi('B', 4), fi('R', 6)],
];
const CC = ['URF', 'UFL', 'ULB', 'UBR', 'DFR', 'DLF', 'DBL', 'DRB'];
const EC = ['UR', 'UF', 'UL', 'UB', 'DR', 'DF', 'DL', 'DB', 'FR', 'FL', 'BL', 'BR'];

// The six clockwise face turns, as cubie permutations + orientation deltas.
// cp[to] is the corner now at position `to` (it came from cp[to]); co[to] is
// the twist added to the corner arriving at `to`. Same for edges.
const BASIC = [
  { cp: [3, 0, 1, 2, 4, 5, 6, 7], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [3, 0, 1, 2, 4, 5, 6, 7, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }, // U
  { cp: [4, 1, 2, 0, 7, 5, 6, 3], co: [2, 0, 0, 1, 1, 0, 0, 2], ep: [8, 1, 2, 3, 11, 5, 6, 7, 4, 9, 10, 0], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }, // R
  { cp: [1, 5, 2, 3, 0, 4, 6, 7], co: [1, 2, 0, 0, 2, 1, 0, 0], ep: [0, 9, 2, 3, 4, 8, 6, 7, 1, 5, 10, 11], eo: [0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0] }, // F
  { cp: [0, 1, 2, 3, 5, 6, 7, 4], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [0, 1, 2, 3, 5, 6, 7, 4, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }, // D
  { cp: [0, 2, 6, 3, 4, 1, 5, 7], co: [0, 1, 2, 0, 0, 2, 1, 0], ep: [0, 1, 10, 3, 4, 5, 9, 7, 8, 2, 6, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }, // L
  { cp: [0, 1, 3, 7, 4, 5, 2, 6], co: [0, 0, 1, 2, 0, 0, 2, 1], ep: [0, 1, 2, 11, 4, 5, 6, 10, 8, 9, 3, 7], eo: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1] }, // B
];

const freshCube = () => ({
  cp: [0, 1, 2, 3, 4, 5, 6, 7], co: [0, 0, 0, 0, 0, 0, 0, 0],
  ep: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
});

// Scratch arrays so move application allocates nothing in hot loops.
const sCp = new Array(8), sCo = new Array(8), sEp = new Array(12), sEo = new Array(12);
function applyBasic(c, f) {
  const m = BASIC[f];
  for (let t = 0; t < 8; t++) { sCp[t] = c.cp[m.cp[t]]; sCo[t] = (c.co[m.cp[t]] + m.co[t]) % 3; }
  for (let t = 0; t < 12; t++) { sEp[t] = c.ep[m.ep[t]]; sEo[t] = (c.eo[m.ep[t]] + m.eo[t]) % 2; }
  for (let t = 0; t < 8; t++) { c.cp[t] = sCp[t]; c.co[t] = sCo[t]; }
  for (let t = 0; t < 12; t++) { c.ep[t] = sEp[t]; c.eo[t] = sEo[t]; }
}
// Move number m = face*3 + power (power 0 quarter, 1 half, 2 counter-quarter).
function applyMove(c, m) {
  const f = (m / 3) | 0, n = (m % 3) + 1;
  for (let k = 0; k < n; k++) applyBasic(c, f);
}
function applyMoves(c, moves) { for (const m of moves) applyMove(c, m); }

function fromFacelets(s) {
  if (typeof s !== 'string' || !/^[URFDLB]{54}$/.test(s)) return null;
  for (let i = 0; i < 6; i++) if (s[9 * i + 4] !== FACES[i]) return null;
  const c = freshCube();
  const seenC = new Set(), seenE = new Set();
  for (let i = 0; i < 8; i++) {
    let ori = 0;
    while (ori < 3 && s[CF[i][ori]] !== 'U' && s[CF[i][ori]] !== 'D') ori++;
    if (ori === 3) return null;
    const a = s[CF[i][ori]], b = s[CF[i][(ori + 1) % 3]], d = s[CF[i][(ori + 2) % 3]];
    const j = CC.findIndex((cc) => cc[0] === a && cc[1] === b && cc[2] === d);
    if (j < 0 || seenC.has(j)) return null;
    seenC.add(j); c.cp[i] = j; c.co[i] = ori;
  }
  for (let i = 0; i < 12; i++) {
    const a = s[EF[i][0]], b = s[EF[i][1]];
    let j = EC.findIndex((ec) => ec[0] === a && ec[1] === b);
    let o = 0;
    if (j < 0) { j = EC.findIndex((ec) => ec[0] === b && ec[1] === a); o = 1; }
    if (j < 0 || seenE.has(j)) return null;
    seenE.add(j); c.ep[i] = j; c.eo[i] = o;
  }
  return c;
}
function toFacelets(c) {
  const out = new Array(54);
  for (let i = 0; i < 6; i++) out[9 * i + 4] = FACES[i];
  for (let i = 0; i < 8; i++) for (let n = 0; n < 3; n++) out[CF[i][(n + c.co[i]) % 3]] = CC[c.cp[i]][n];
  for (let i = 0; i < 12; i++) for (let n = 0; n < 2; n++) out[EF[i][(n + c.eo[i]) % 2]] = EC[c.ep[i]][n];
  return out.join('');
}
function isSolved(c) {
  for (let i = 0; i < 8; i++) if (c.cp[i] !== i || c.co[i] !== 0) return false;
  for (let i = 0; i < 12; i++) if (c.ep[i] !== i || c.eo[i] !== 0) return false;
  return true;
}
function invertCube(c) {
  const inv = freshCube();
  for (let i = 0; i < 8; i++) { inv.cp[c.cp[i]] = i; inv.co[c.cp[i]] = (3 - c.co[i]) % 3; }
  for (let i = 0; i < 12; i++) { inv.ep[c.ep[i]] = i; inv.eo[c.ep[i]] = c.eo[i]; }
  return inv;
}
function cornerParity(c) {
  let s = 0;
  for (let i = 7; i >= 1; i--) for (let j = i - 1; j >= 0; j--) if (c.cp[j] > c.cp[i]) s++;
  return s % 2;
}
const moveName = (m) => FACES[(m / 3) | 0] + ['', '2', "'"][m % 3];
const invertMove = (m) => { const p = m % 3; return ((m / 3) | 0) * 3 + (p === 1 ? 1 : p === 0 ? 2 : 0); };

// ------------------------------------------------------------------ combinatorics
function Cnk(n, k) {
  if (k < 0 || k > n) return 0;
  if (k > n - k) k = n - k;
  let s = 1;
  for (let i = n, j = 1; j <= k; i--, j++) s = (s * i) / j;
  return s;
}
const FACT = [1, 1, 2, 6, 24, 120, 720, 5040, 40320];

// Rank of the placement of pieces [start..end] inside a permutation array:
// colex rank of the occupied slots, times k!, plus the Lehmer code of the
// pieces' order in slot order. Its inverse is permSet below.
function permGet(perm, start, end) {
  const k = end - start + 1;
  const slots = [], pieces = [];
  for (let j = 0; j < perm.length; j++) {
    const p = perm[j];
    if (p >= start && p <= end) { slots.push(j); pieces.push(p); }
  }
  let rank = 0;
  for (let i = 0; i < k; i++) rank += Cnk(slots[i], i + 1);
  let leh = 0;
  for (let i = 0; i < k; i++) {
    let cnt = 0;
    for (let j = i + 1; j < k; j++) if (pieces[j] < pieces[i]) cnt++;
    leh = leh * (k - i) + cnt;
  }
  return rank * FACT[k] + leh;
}
function permSet(perm, start, end, index) {
  const k = end - start + 1;
  const fk = FACT[k];
  let rank = (index / fk) | 0, leh = index % fk;
  const avail = [];
  for (let p = start; p <= end; p++) avail.push(p);
  const pieces = new Array(k);
  for (let i = 0; i < k; i++) {
    const f = FACT[k - 1 - i];
    const d = (leh / f) | 0;
    leh %= f;
    pieces[i] = avail.splice(d, 1)[0];
  }
  const slots = new Array(k);
  let r = rank;
  for (let i = k - 1; i >= 0; i--) {
    let s = i;
    while (Cnk(s + 1, i + 1) <= r) s++;
    slots[i] = s;
    r -= Cnk(s, i + 1);
  }
  for (let j = 0; j < perm.length; j++) perm[j] = -1;
  for (let i = 0; i < k; i++) perm[slots[i]] = pieces[i];
}

// Corner twist (base-3 of co[0..6]; co[7] follows from the twist sum) and
// edge flip (base-2 of eo[0..10]; eo[11] follows from the flip sum).
function twistGet(c) { let v = 0; for (let i = 0; i < 7; i++) v = 3 * v + c.co[i]; return v; }
function twistSet(c, t) {
  let s = 0;
  for (let i = 6; i >= 0; i--) { c.co[i] = t % 3; s += c.co[i]; t = (t / 3) | 0; }
  c.co[7] = (3 - (s % 3)) % 3;
}
function flipGet(c) { let v = 0; for (let i = 0; i < 11; i++) v = 2 * v + c.eo[i]; return v; }
function flipSet(c, t) {
  let s = 0;
  for (let i = 10; i >= 0; i--) { c.eo[i] = t % 2; s += c.eo[i]; t = (t / 2) | 0; }
  c.eo[11] = (2 - (s % 2)) % 2;
}

// ------------------------------------------------------------------ tables
const N_TWIST = 2187, N_FLIP = 2048, N_FR = 11880, N_URF = 20160, N_URD = 20160;
const N_SLICE = 495, N_SPERM = 24;
// Solved slice (E-slice edges FR,FL,BL,BR in slots 8..11) in colex rank:
// C(8,1)+C(9,2)+C(10,3)+C(11,4) = 8+36+120+330 = 494.
const SOLVED_SLICE = 494;

const T = {};
function moveTable(size, setFn, getFn) {
  const tab = new Int32Array(size * 18);
  const c = freshCube();
  for (let i = 0; i < size; i++) {
    setFn(c, i);
    for (let f = 0; f < 6; f++) {
      for (let p = 0; p < 3; p++) { applyBasic(c, f); tab[i * 18 + f * 3 + p] = getFn(c); }
      applyBasic(c, f); // fourth quarter turn restores the set state
    }
  }
  return tab;
}
// Queue BFS: exact distance to the goal state in the projected space.
function pruneTable(size, goal, moves, next) {
  const tab = new Uint8Array(size).fill(255);
  tab[goal] = 0;
  const q = new Int32Array(size);
  let head = 0, tail = 0;
  q[tail++] = goal;
  while (head < tail) {
    const i = q[head++];
    const d = tab[i] + 1;
    for (let k = 0; k < moves.length; k++) {
      const j = next(i, moves[k]);
      if (tab[j] === 255) { tab[j] = d; q[tail++] = j; }
    }
  }
  return tab;
}

function initTables() {
  if (T.ready) return;
  T.twist = moveTable(N_TWIST, twistSet, twistGet);
  T.flip = moveTable(N_FLIP, flipSet, flipGet);
  T.fr = moveTable(N_FR, (c, i) => permSet(c.ep, 8, 11, i), (c) => permGet(c.ep, 8, 11));
  T.urf = moveTable(N_URF, (c, i) => permSet(c.cp, 0, 5, i), (c) => permGet(c.cp, 0, 5));
  T.urd = moveTable(N_URD, (c, i) => permSet(c.ep, 0, 5, i), (c) => permGet(c.ep, 0, 5));
  // Slice transition from a slice index alone (independent of the permutation
  // within the slice); representative state slice*24 + perm 0.
  T.sliceNext = new Int32Array(N_SLICE * 18);
  for (let s = 0; s < N_SLICE; s++) for (let m = 0; m < 18; m++)
    T.sliceNext[s * 18 + m] = (T.fr[(s * N_SPERM) * 18 + m] / N_SPERM) | 0;
  // E-slice permutation transition inside phase 2 (slice is SOLVED_SLICE there).
  T.spermNext = new Uint8Array(N_SPERM * 18);
  for (let p = 0; p < N_SPERM; p++) for (let m = 0; m < 18; m++)
    T.spermNext[p * 18 + m] = T.fr[(SOLVED_SLICE * N_SPERM + p) * 18 + m] % N_SPERM;
  const ALL = Array.from({ length: 18 }, (_, m) => m);
  // Phase 1: distance to (flip 0 / twist 0, slice SOLVED_SLICE).
  T.pFlip = pruneTable(N_FLIP * N_SLICE, SOLVED_SLICE, ALL, (i, m) =>
    T.flip[((i / N_SLICE) | 0) * 18 + m] * N_SLICE + T.sliceNext[(i % N_SLICE) * 18 + m]);
  T.pTwist = pruneTable(N_TWIST * N_SLICE, SOLVED_SLICE, ALL, (i, m) =>
    T.twist[((i / N_SLICE) | 0) * 18 + m] * N_SLICE + T.sliceNext[(i % N_SLICE) * 18 + m]);
  // Phase 2: distance to solved inside <U,D,R2,F2,L2,B2>, over
  // (corner/edge permutation, E-slice permutation, corner parity).
  T.pUrf = pruneTable(N_URF * N_SPERM * 2, 0, MOVES2, (i, m) => {
    const par = i % 2, perm = ((i / 2) | 0) % N_SPERM, uf = ((i / 2 / N_SPERM) | 0);
    return (T.urf[uf * 18 + m] * N_SPERM + T.spermNext[perm * 18 + m]) * 2 + (par ^ PARFLIP[m]);
  });
  T.pUrd = pruneTable(N_URD * N_SPERM * 2, 0, MOVES2, (i, m) => {
    const par = i % 2, perm = ((i / 2) | 0) % N_SPERM, ud = ((i / 2 / N_SPERM) | 0);
    return (T.urd[ud * 18 + m] * N_SPERM + T.spermNext[perm * 18 + m]) * 2 + (par ^ PARFLIP[m]);
  });
  T.ready = true;
}

// Phase 2's moves: U, U2, U', R2, F2, D, D2, D', L2, B2.
const MOVES2 = [0, 1, 2, 4, 7, 9, 10, 11, 13, 16];
const IN2 = new Uint8Array(18);
for (const m of MOVES2) IN2[m] = 1;
// A quarter turn is an odd corner permutation (parity flips); a half turn is even.
const PARFLIP = new Uint8Array(18);
for (let m = 0; m < 18; m++) PARFLIP[m] = (m % 3 !== 1) ? 1 : 0;
// Moves allowed after a move of face `last` (6 = no previous move): never the
// same face twice, and opposite faces only in the order U D, R L, F B.
function nextMoves(allowed) {
  const out = [];
  for (let last = 0; last <= 6; last++) {
    out.push(Int8Array.from(allowed.filter((m) => {
      if (last === 6) return true;
      const f = (m / 3) | 0;
      return f !== last && !(last >= 3 && f === last - 3);
    })));
  }
  return out;
}
const NEXT1 = nextMoves(Array.from({ length: 18 }, (_, m) => m));
const NEXT2 = nextMoves(MOVES2);

// ------------------------------------------------------------------ search
// Two-phase IDA* over one view of a cube. `st` carries the shared node
// counter, the best solution so far (in this view's frame) and the stop flag.
// Node budget `budget` bounds the whole view search.
function solveView(c0, st, budget) {
  const flip0 = flipGet(c0), twist0 = twistGet(c0), fr0 = permGet(c0.ep, 8, 11);
  const slice0 = (fr0 / N_SPERM) | 0;
  const parity0 = cornerParity(c0);
  const urf0 = permGet(c0.cp, 0, 5), urd0 = permGet(c0.ep, 0, 5);
  const path = new Int8Array(32);
  const dist1 = (fl, tw, sl) => Math.max(T.pFlip[fl * N_SLICE + sl], T.pTwist[tw * N_SLICE + sl]);
  const dist2 = (ud, uf, perm, par) => Math.max(
    T.pUrd[(ud * N_SPERM + perm) * 2 + par], T.pUrf[(uf * N_SPERM + perm) * 2 + par]);

  function phase2(depth, togo, ud, uf, perm, par, last) {
    if (++st.spent > budget) { st.stop = true; return false; }
    if (togo === 0) return dist2(ud, uf, perm, par) === 0;
    if (dist2(ud, uf, perm, par) > togo) return false;
    const next = NEXT2[last];
    for (let k = 0; k < next.length; k++) {
      const m = next[k];
      path[depth] = m;
      if (phase2(depth + 1, togo - 1, T.urd[ud * 18 + m], T.urf[uf * 18 + m],
        T.spermNext[perm * 18 + m], par ^ PARFLIP[m], (m / 3) | 0)) return true;
      if (st.stop) return false;
    }
    return false;
  }

  // The phase-2 edge coordinate (UR..DF among the 12 slots) spans 665,280
  // states over the whole cube, but only 20,160 inside the subgroup, so it
  // cannot be tracked through phase 1 in a 20,160-entry table. Instead the
  // phase-1 endpoint is replayed on a real cubie here (at most 13 moves)
  // and the phase-2 coordinates are read off the resulting subgroup cube.
  function startPhase2(d1) {
    const g = {
      cp: c0.cp.slice(), co: c0.co.slice(),
      ep: c0.ep.slice(), eo: c0.eo.slice(),
    };
    for (let i = 0; i < d1; i++) applyMove(g, path[i]);
    const uf = permGet(g.cp, 0, 5);
    const ud = permGet(g.ep, 0, 5);
    const perm = permGet(g.ep, 8, 11) % N_SPERM;
    const par = cornerParity(g);
    const last = d1 === 0 ? 6 : (path[d1 - 1] / 3) | 0;
    const d2min = dist2(ud, uf, perm, par);
    for (let d2 = d2min; d1 + d2 < st.bestLen; d2++) {
      if (phase2(d1, d2, ud, uf, perm, par, last)) {
        st.best = Array.from(path.subarray(0, d1 + d2));
        st.bestLen = d1 + d2;
        return;
      }
      if (st.stop) return;
    }
  }

  function phase1(depth, togo, fl, tw, sl, last) {
    if (++st.spent > budget) { st.stop = true; return; }
    if (togo === 0) {
      if (dist1(fl, tw, sl) === 0 && (depth === 0 || !IN2[path[depth - 1]])) startPhase2(depth);
      return;
    }
    if (dist1(fl, tw, sl) > togo) return;
    const next = NEXT1[last];
    for (let k = 0; k < next.length; k++) {
      const m = next[k];
      path[depth] = m;
      phase1(depth + 1, togo - 1, T.flip[fl * 18 + m], T.twist[tw * 18 + m],
        T.sliceNext[sl * 18 + m], (m / 3) | 0);
      if (st.stop) return;
    }
  }

  // Phase 1 rarely needs more than 13 moves to reach the subgroup; deeper
  // enumeration spends the budget where it cannot pay off.
  for (let d1 = 0; d1 < st.bestLen && d1 <= 14 && !st.stop; d1++) {
    phase1(0, d1, flip0, twist0, slice0, 6);
  }
}

// ------------------------------------------------------------------ views
// Whole-cube rotations, done properly: a rotation permutes the 54 facelet
// positions. rotationPerm(rot) builds that permutation from the face map
// and the corner/edge facelet tables: a corner's facelet on face X moves to
// the image corner's facelet on face rot(X); centres move face to face.
// The rotated string is parsed with fromFaceletsScheme, which reads the
// cube in the rotated frame (its centres are the rotated colours).
const CP_FACES = CC.map((s) => s.split(''));
const EP_FACES = EC.map((s) => s.split(''));
function rotationPerm(rot) {
  const perm = new Array(54);
  for (let p = 0; p < 8; p++) {
    const faces = CP_FACES[p];
    const img = faces.map((f) => rot[f]);
    const p2 = CP_FACES.findIndex((fs) => img.every((f) => fs.includes(f)));
    for (let k = 0; k < 3; k++) perm[CF[p][k]] = CF[p2][CP_FACES[p2].indexOf(rot[faces[k]])];
  }
  for (let p = 0; p < 12; p++) {
    const faces = EP_FACES[p];
    const img = faces.map((f) => rot[f]);
    const p2 = EP_FACES.findIndex((fs) => img.every((f) => fs.includes(f)));
    for (let k = 0; k < 2; k++) perm[EF[p][k]] = EF[p2][EP_FACES[p2].indexOf(rot[faces[k]])];
  }
  for (let f = 0; f < 6; f++) perm[9 * f + 4] = 9 * FACES.indexOf(rot[FACES[f]]) + 4;
  return perm;
}
function rotateString(facelets, perm) {
  const out = new Array(54);
  for (let p = 0; p < 54; p++) out[perm[p]] = facelets[p];
  return out.join('');
}
// Parse a facelet string whose centres are `scheme` (the centre letter of
// each face in U,R,F,D,L,B order), i.e. a cube read in a rotated frame.
// fromFacelets is this with the standard scheme.
function fromFaceletsScheme(s, scheme) {
  if (typeof s !== 'string' || !/^[URFDLB]{54}$/.test(s)) return null;
  const stdOf = {};
  for (let f = 0; f < 6; f++) stdOf[scheme[f]] = FACES[f];
  for (let i = 0; i < 6; i++) if (s[9 * i + 4] !== scheme[i]) return null;
  const UD = [scheme[0], scheme[3]];
  const c = freshCube();
  const seenC = new Set(), seenE = new Set();
  for (let i = 0; i < 8; i++) {
    let ori = 0;
    while (ori < 3 && !UD.includes(s[CF[i][ori]])) ori++;
    if (ori === 3) return null;
    const cols = [0, 1, 2].map((j) => stdOf[s[CF[i][(ori + j) % 3]]]);
    const j = CC.findIndex((cc) => cc[0] === cols[0] && cc[1] === cols[1] && cc[2] === cols[2]);
    if (j < 0 || seenC.has(j)) return null;
    seenC.add(j); c.cp[i] = j; c.co[i] = ori;
  }
  for (let i = 0; i < 12; i++) {
    const a = stdOf[s[EF[i][0]]], b = stdOf[s[EF[i][1]]];
    let j = EC.findIndex((ec) => ec[0] === a && ec[1] === b);
    let o = 0;
    if (j < 0) { j = EC.findIndex((ec) => ec[0] === b && ec[1] === a); o = 1; }
    if (j < 0 || seenE.has(j)) return null;
    seenE.add(j); c.ep[i] = j; c.eo[i] = o;
  }
  return c;
}
// A rotation about the F/B axis (R/L become the new U/D) and one about the
// R/L axis (F/B become the new U/D). A move on the rotated frame's face F
// is a move on the original frame's face rot^-1(F).
const ROT_A = { U: 'R', R: 'D', D: 'L', L: 'U', F: 'F', B: 'B' };
const ROT_B = { U: 'F', F: 'D', D: 'B', B: 'U', R: 'R', L: 'L' };
function invertRot(rot) {
  const inv = {};
  for (const k of Object.keys(rot)) inv[rot[k]] = k;
  return inv;
}
const ROT_A_INV = invertRot(ROT_A);
const ROT_B_INV = invertRot(ROT_B);
const PERM_A = rotationPerm(ROT_A);
const PERM_B = rotationPerm(ROT_B);
// The rotated string's centre on face G is rot^-1(G).
const SCHEME_A = FACES.split('').map((f) => ROT_A_INV[f]);
const SCHEME_B = FACES.split('').map((f) => ROT_B_INV[f]);
const VIEWS = [
  { rot: null, inv: false },
  { rot: null, inv: true },
  { rot: ROT_A, perm: PERM_A, scheme: SCHEME_A, inv: false },
  { rot: ROT_A, perm: PERM_A, scheme: SCHEME_A, inv: true },
  { rot: ROT_B, perm: PERM_B, scheme: SCHEME_B, inv: false },
  { rot: ROT_B, perm: PERM_B, scheme: SCHEME_B, inv: true },
];
function mapMovesBack(moves, view) {
  let out = moves.slice();
  if (view.inv) out = out.reverse().map(invertMove);
  if (view.rot) {
    const inv = view.rot === ROT_A ? ROT_A_INV : ROT_B_INV;
    out = out.map((m) => FACES.indexOf(inv[FACES[(m / 3) | 0]]) * 3 + (m % 3));
  }
  return out;
}

// Nodes per cube, split evenly across the six views. Deterministic.
const NODES_PER_CUBE = 12000000;

// Solve one cube (facelet string) -> move numbers, or null.
function solveCube(facelets) {
  const g = { spent: 0, best: null, bestLen: 23 };
  const perView = (NODES_PER_CUBE / VIEWS.length) | 0;
  for (const v of VIEWS) {
    if (g.spent >= NODES_PER_CUBE) break;
    let cube;
    if (v.rot) {
      cube = fromFaceletsScheme(rotateString(facelets, v.perm), v.scheme);
    } else {
      cube = fromFacelets(facelets);
    }
    if (cube === null) continue;
    if (v.inv) cube = invertCube(cube);
    const st = { spent: 0, best: null, bestLen: g.bestLen, stop: false };
    solveView(cube, st, perView);
    g.spent += st.spent;
    if (st.best !== null && st.best.length < g.bestLen) {
      g.best = mapMovesBack(st.best, v);
      g.bestLen = st.best.length;
    }
  }
  return g.best;
}

// ------------------------------------------------------------------ main
const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
initTables();
for (const id of readdirSync(I).sort()) {
  const facelets = readFileSync(join(I, id, 'cube.txt'), 'utf8').trim();
  const moves = solveCube(facelets);
  const text = (moves ?? []).map(moveName).join(' ');
  mkdirSync(join(O, id), { recursive: true });
  writeFileSync(join(O, id, 'solution.txt'), text + '\n');
}
