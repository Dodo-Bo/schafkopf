// Pure Abrechnungslogik. Alle Beträge als Integer: 1 Punkt = 1 Cent.

export const TYPES = { team: '2 gegen 2', solo: '1 gegen 3', ramsch: 'Ramsch' };

export const DEFAULT_GAMES = [
  { id: 'ruf', name: 'Rufspiel', type: 'team', tarif: 10, active: true },
  { id: 'wenz', name: 'Wenz', type: 'solo', tarif: 50, active: true },
  { id: 'solo', name: 'Solo', type: 'solo', tarif: 50, active: true },
  { id: 'bettel', name: 'Bettel', type: 'solo', tarif: 30, active: true },
  { id: 'ramsch', name: 'Ramsch', type: 'ramsch', tarif: 10, active: true },
];

// Tout (nur 1-gegen-3-Spiele) und jede Jungfrau (nur Ramsch) verdoppeln wie ein Klopfer; Kontra/Re gibt es beim Ramsch nicht.
export const multiplier = e => {
  const r = e.type === 'ramsch';
  return 2 ** ((e.klopfer || 0) + (r ? e.jungfrau || 0 : (e.kontra ? 1 : 0) + (e.kontra && e.re ? 1 : 0)) + (e.tout && e.type === 'solo' ? 1 : 0));
};

// Betrag, den ein einzelner Gegner zahlt/bekommt. Schneider +1×, Schwarz +2× Zuschlag (nicht bei Ramsch).
export function amount(e) {
  const extra = e.type === 'ramsch' ? 0 : e.schwarz ? 2 * (e.zuschlag || 0) : e.schneider ? (e.zuschlag || 0) : 0;
  const durchmarsch = e.type === 'ramsch' && e.won ? 3 : 1; // Durchmarsch: 3× Ramsch-Tarif pro Kopf (10 → 30 Punkte)
  return (e.tarif + extra) * durchmarsch * multiplier(e);
}

// Gibt [Gewinner, Verlierer] als Index-Listen zurück.
export function sides(e) {
  if (e.type === 'team') {
    const pair = [e.a, e.b], opp = e.active.filter(i => i !== e.a && i !== e.b);
    return e.won ? [pair, opp] : [opp, pair];
  }
  const rest = e.active.filter(i => i !== e.a);
  // Ramsch: a = Verlierer; bei Durchmarsch (won) gewinnt a gegen alle.
  return e.won ? [[e.a], rest] : [rest, [e.a]];
}

// Delta pro Spieler (Länge n = Spieler am Tisch, Aussetzer 0).
export function settle(e, n) {
  const d = Array(n).fill(0), x = amount(e), [win, lose] = sides(e);
  if (e.type === 'team') {
    // Rufspiel: jeder Gewinner bekommt den Tarif, jeder Verlierer zahlt ihn (Paarung 1:1).
    win.forEach(i => (d[i] += x));
    lose.forEach(i => (d[i] -= x));
  } else {
    // 1 gegen 3 / Ramsch: jedes Paar Gewinner×Verlierer tauscht den Tarif.
    for (const w of win) for (const l of lose) { d[w] += x; d[l] -= x; }
  }
  if (d.reduce((s, v) => s + v, 0) !== 0) throw new Error('Spiel nicht nullsummig');
  return d;
}

// Wer spielt: bei 5 setzt der Geber aus, bei 6 Geber + Gegenüber.
export function activePlayers(n, dealer) {
  const out = n === 5 ? [dealer] : n === 6 ? [dealer, (dealer + 3) % 6] : [];
  return [...Array(n).keys()].filter(i => !out.includes(i));
}

export const dealerOf = (ev, gameIndex) => gameIndex % ev.players.length;

// Kontostand-Verlauf: [[0,0,0,0], nach Spiel 1, ...]
export function timeline(ev) {
  const rows = [Array(ev.players.length).fill(0)];
  for (const g of ev.games) rows.push(settle(g, ev.players.length).map((v, i) => v + rows.at(-1)[i]));
  return rows;
}

export const balances = ev => timeline(ev).at(-1);

// Endabrechnung: größter Schuldner zahlt größtem Gläubiger.
// shortcut: greedy, max. n-1 Überweisungen; bei ≤6 Spielern praktisch immer minimal.
export function transfers(bal) {
  const b = bal.map((v, i) => ({ i, v }));
  const out = [];
  for (;;) {
    b.sort((p, q) => p.v - q.v);
    const from = b[0], to = b.at(-1);
    if (from.v >= 0 || to.v <= 0) return out;
    const x = Math.min(-from.v, to.v);
    out.push({ from: from.i, to: to.i, amount: x });
    from.v += x; to.v -= x;
  }
}

// euro: Anzeige in € statt Punkten (gleicher Integer-Wert, 100 Punkte = 1 €).
export function fmt(c, sign = true, euro = false) {
  const s = euro ? (Math.abs(c) / 100).toFixed(2).replace('.', ',') + ' €' : Math.abs(c) + ' P';
  return !sign || c === 0 ? s : (c > 0 ? '+' : '−') + s;
}

export const parseAmount = (s, euro = false) => Math.round(parseFloat(String(s).replace(',', '.')) * (euro ? 100 : 1)) || 0;
export const toInput = (c, euro = false) => (euro ? (c / 100).toFixed(2).replace('.', ',') : String(c));
