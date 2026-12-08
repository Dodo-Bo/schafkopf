import { test } from 'node:test';
import assert from 'node:assert/strict';
import { settle, amount, activePlayers, transfers, balances, fmt, parseAmount, toInput } from './logic.js';

const base = { active: [0, 1, 2, 3], klopfer: 0, kontra: false, re: false, zuschlag: 10 };
const ruf = { ...base, type: 'team', tarif: 10, a: 0, b: 2 };
const solo = { ...base, type: 'solo', tarif: 50, a: 1 };
const ramsch = { ...base, type: 'ramsch', tarif: 10, a: 3 };

test('Rufspiel gewonnen/verloren', () => {
  assert.deepEqual(settle({ ...ruf, won: true }, 4), [10, -10, 10, -10]);
  assert.deepEqual(settle({ ...ruf, won: false }, 4), [-10, 10, -10, 10]);
});

test('Solo: 3× Tarif', () => {
  assert.deepEqual(settle({ ...solo, won: true }, 4), [-50, 150, -50, -50]);
  assert.deepEqual(settle({ ...solo, won: false }, 4), [50, -150, 50, 50]);
});

test('Ramsch: Verlierer zahlt jedem', () => {
  assert.deepEqual(settle(ramsch, 4), [10, 10, 10, -30]);
});

test('Ramsch-Durchmarsch: Spieler bekommt von jedem', () => {
  assert.deepEqual(settle({ ...ramsch, won: true }, 4), [-30, -30, -30, 90]);
  assert.deepEqual(settle({ ...ramsch, won: true, klopfer: 1 }, 4), [-60, -60, -60, 180]);
});

test('Verdoppler: Klopfer ×2 je, Kontra ×2, Re nur nach Kontra', () => {
  assert.equal(amount({ ...ruf, klopfer: 2 }), 40);
  assert.equal(amount({ ...ruf, kontra: true }), 20);
  assert.equal(amount({ ...ruf, kontra: true, re: true }), 40);
  assert.equal(amount({ ...ruf, re: true }), 10);
  assert.equal(amount({ ...solo, klopfer: 1, kontra: true, re: true }), 400);
});

test('Tout verdoppelt, nur bei 1 gegen 3', () => {
  assert.deepEqual(settle({ ...solo, won: true, tout: true }, 4), [-100, 300, -100, -100]);
  assert.equal(amount({ ...solo, tout: true, kontra: true }), 200);
  assert.equal(amount({ ...ruf, tout: true }), 10);
});

test('Schneider/Schwarz-Zuschlag, nicht bei Ramsch', () => {
  assert.equal(amount({ ...solo, schneider: true }), 60);
  assert.equal(amount({ ...solo, schneider: true, schwarz: true }), 70);
  assert.equal(amount({ ...solo, schneider: true, kontra: true }), 120);
  assert.equal(amount({ ...ramsch, schneider: true }), 10);
});

test('Aussetzen bei 5/6 Spielern', () => {
  assert.deepEqual(activePlayers(4, 2), [0, 1, 2, 3]);
  assert.deepEqual(activePlayers(5, 2), [0, 1, 3, 4]);
  assert.deepEqual(activePlayers(6, 4), [0, 2, 3, 5]);
});

test('Zufällige Spiele sind immer nullsummig, Aussetzer bekommen 0', () => {
  const types = ['team', 'solo', 'ramsch'];
  for (let k = 0; k < 5000; k++) {
    const n = 4 + (k % 3), dealer = k % n, active = activePlayers(n, dealer);
    const [a, b] = [active[k % 4], active[(k + 1 + (k % 3)) % 4]];
    const e = { type: types[k % 3], tarif: 1 + (k % 97), zuschlag: k % 20, active, a, b, won: k % 2 === 0,
      klopfer: k % 5, kontra: k % 3 === 0, re: k % 6 === 0, schneider: k % 4 === 0, schwarz: k % 8 === 0 };
    const d = settle(e, n);
    assert.equal(d.reduce((s, v) => s + v, 0), 0);
    d.forEach((v, i) => !active.includes(i) && assert.equal(v, 0));
    d.forEach(v => assert.ok(Number.isInteger(v)));
  }
});

test('Endabrechnung gleicht alles aus', () => {
  const bal = [120, -50, -100, 30, 0];
  const t = transfers(bal);
  const after = [...bal];
  for (const { from, to, amount } of t) { after[from] += amount; after[to] -= amount; assert.ok(amount > 0); }
  assert.deepEqual(after, [0, 0, 0, 0, 0]);
  assert.ok(t.length <= 3);
  assert.deepEqual(transfers([0, 0, 0, 0]), []);
});

test('balances summiert Abend', () => {
  const ev = { players: ['A', 'B', 'C', 'D'], games: [{ ...ruf, won: true }, { ...solo, won: true }, ramsch] };
  assert.deepEqual(balances(ev), [-30, 150, -30, -90]);
});

test('Formatierung & Eingabe', () => {
  assert.equal(fmt(120), '+120 P');
  assert.equal(fmt(-5), '−5 P');
  assert.equal(fmt(0), '0 P');
  assert.equal(parseAmount('30'), 30);
  assert.equal(parseAmount('15,4'), 15);
  assert.equal(parseAmount('abc'), 0);
  assert.equal(fmt(120, true, true), '+1,20 €');
  assert.equal(fmt(-5, true, true), '−0,05 €');
  assert.equal(fmt(130, false, true), '1,30 €');
  assert.equal(parseAmount('0,3', true), 30);
  assert.equal(parseAmount('0.15', true), 15);
  assert.equal(toInput(10, true), '0,10');
  assert.equal(toInput(10), '10');
});

test('Ramsch: Jungfrau verdoppelt, Kontra/Re zählen nicht', () => {
  const r = { type: 'ramsch', tarif: 10, active: [0, 1, 2, 3], a: 0, won: false };
  assert.equal(amount({ ...r, jungfrau: 2, klopfer: 1 }), 80);
  assert.equal(amount({ ...r, kontra: true, re: true }), 10);
  assert.equal(amount({ type: 'solo', tarif: 50, jungfrau: 2 }), 50);
});
