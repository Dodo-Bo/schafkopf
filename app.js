import * as L from './logic.js';

const KEY = 'schafkopf-v1';
const COLORS = ['#4ea8ff', '#ffb02e', '#c77dff', '#2ee6c5', '#ff6b9a', '#a3e635'];
// Nach Farbton sortiert (Zeilen à 6), zuletzt Neutral- und Erdtöne. Enthält alle COLORS.
const PALETTE = [
  '#ef4444', '#f97316', '#ffb02e', '#facc15', '#a3e635', '#22c55e',
  '#10b981', '#2ee6c5', '#22d3ee', '#4ea8ff', '#3b82f6', '#6366f1',
  '#8b5cf6', '#c77dff', '#e879f9', '#db2777', '#ff6b9a', '#f43f5e',
  '#e4e6e9', '#94a3b8', '#64748b', '#d4a373', '#a0522d', '#6b8e23',
];
const $app = document.getElementById('app');

let S = load();
let view = 'home', pidx = 0, draft = null, editId = null, shown = null;
let once = {}, lastBal = null, backPending = false, entryStage = 0; // once: Animations-Flags nur für den nächsten Render

function load() {
  const raw = localStorage.getItem(KEY);
  try {
    const s = raw && JSON.parse(raw);
    if (s && !s.v) { s.schneider.on = true; s.v = 2; } // Schneider ist jetzt Standard, auch für bestehende Daten
    if (s) return s;
  } catch { localStorage.setItem(KEY + '-kaputt', raw); } // Daten nicht stillschweigend überschreiben
  return { games: structuredClone(L.DEFAULT_GAMES), schneider: { on: true, zuschlag: 10 }, evenings: [], current: null, v: 2 };
}
const save = () => localStorage.setItem(KEY, JSON.stringify(S));
const cur = () => S.evenings.find(e => e.id === S.current);
const stepper = (k, label, plural) => `<div class="stepper"><button data-act="step" data-k="${k}" data-v="-1" aria-label="weniger ${plural}">−</button><span>${draft[k] || 0}× ${label}</span><button data-act="step" data-k="${k}" data-v="1" aria-label="mehr ${plural}">＋</button></div>`;
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const fmt = (c, sign) => L.fmt(c, sign, S.euro);
const unit = () => (S.euro ? '€' : 'Punkte');
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const cls = c => (c > 0 ? 'pos' : c < 0 ? 'neg' : '');
const col = i => cur()?.colors?.[i] || COLORS[i]; // Farben pro Abend, Standard nach Platz
const dot = (i, c = col(i)) => `<i class="dot" style="background:${c}"></i>`;

function render() {
  const prev = shown;
  $app.innerHTML = ({ home, newEvening, entry, settings, history, player, games: gamesView, verlauf: chartView, statistik: statsView })[view]();
  shown = view; once = {};
  fitAmounts();
  // Neu eingeblendeten Schritt mittig in den Blick holen (nur wenn die Seite länger als der Bildschirm ist, scrollt das tatsächlich).
  if (prev === view) $app.querySelector('.appear')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  if (!prev || prev === view) return;
  scrollTo(0, 0); // nur beim Screenwechsel nach oben
  $app.classList.remove('fwd', 'back');
  void $app.offsetWidth; // Animation neu starten
  $app.classList.add(view === 'home' ? 'back' : 'fwd');
}

// Große Beträge (z. B. −1.230 P) verkleinern, bis sie in die Kachel passen, statt abgeschnitten zu werden.
function fitAmounts() {
  for (const el of $app.querySelectorAll('.bal .amt')) {
    for (let px = parseFloat(getComputedStyle(el).fontSize); el.scrollWidth > el.clientWidth && px > 16; px -= 2) el.style.fontSize = px + 'px';
  }
}
addEventListener('resize', () => view === 'home' && render()); // Drehen/Fenstergröße: Beträge neu einpassen

// Android-Zurück-Taste: Unterseiten liegen als History-Eintrag über der Übersicht.
// window.history explizit, weil die View-Funktion history() den globalen Namen überdeckt.
function syncHistory(before) {
  if (before === view) return;
  if (before === 'home') window.history.pushState({ sub: 1 }, '');
  else if (view === 'home' && window.history.state?.sub) { backPending = true; window.history.back(); }
}
if (window.history.state?.sub) window.history.replaceState(null, ''); // nach Reload auf einer Unterseite: App startet auf der Übersicht
addEventListener('popstate', () => {
  if (backPending) { backPending = false; return; }
  if (view !== 'home') { view = 'home'; render(); }
});

// ---------- Views ----------

function player() {
  const ev = cur();
  return `<header><button class="icon" data-act="go" data-v="home" aria-label="Zurück">‹</button><h1>Spieler:in bearbeiten</h1></header>
    <h3>Name</h3><input data-set="pname" value="${esc(ev.players[pidx])}" autocomplete="off" aria-label="Name">
    <h3>Farbe</h3><div class="swatches">${PALETTE.map(c => `<button class="swatch ${col(pidx) === c ? 'on' : ''}" style="background:${c}" data-act="color" data-v="${c}" aria-label="Farbe ${c}"></button>`).join('')}</div>`;
}

function home() {
  const ev = cur();
  if (!ev) return `
    <header><h1>Schafkopf-Schreiber</h1></header>
    <div class="empty"><p>Noch kein Abend offen.</p>
    <button class="big primary" data-act="newEvening">Neuen Abend starten</button></div>${navBtns()}`;

  const bal = L.balances(ev), n = ev.players.length, dealer = L.dealerOf(ev, ev.games.length);
  setTimeout(() => (lastBal = { id: ev.id, bal })); // nach dem Zeichnen merken, damit nur echte Änderungen hüpfen
  const out = L.activePlayers(n, dealer).length < n ? ev.players.filter((_, i) => !L.activePlayers(n, dealer).includes(i)) : [];
  return `<div class="home">
    <section class="balances n${n}">
      ${ev.players.map((p, i) => `<div class="bal" style="--c:${col(i)}" data-act="player" data-v="${i}">
        <div class="name">${dot(i)}${esc(p)}${i === dealer ? ' <span class="badge">gibt</span>' : ''}</div>
        <div class="amt ${cls(bal[i])} ${lastBal?.id === ev.id && lastBal.bal[i] !== bal[i] ? 'bump' : ''}">${fmt(bal[i])}</div></div>`).join('')}
    </section>
    ${out.length ? `<p class="hint">Setzt aus: ${out.map(esc).join(', ')}</p>` : ''}
    <button class="big primary" data-act="newGame">＋ Spiel eintragen</button>
    ${ev.games.length ? `
      <h2>Letzte Spiele</h2>${gameList(ev, 4)}
      <div class="grid three even sub">
        <button data-act="go" data-v="games">Alle Spiele</button>
        <button data-act="go" data-v="verlauf">Verlauf</button>
        <button data-act="go" data-v="statistik">Statistik</button></div>` : ''}
    ${navBtns()}</div>`;
}

// Unterseiten der Übersicht, damit die Startseite ohne Scrollen auf einen Bildschirm passt.
const subHeader = title => `<header><button class="icon" data-act="go" data-v="home" aria-label="Zurück">‹</button><h1>${title}</h1></header>`;
const gamesView = () => `${subHeader(`Alle Spiele (${cur().games.length})`)}${gameList(cur())}`;
const chartView = () => {
  const ev = cur(), bal = L.balances(ev);
  // Legende: welche Linienfarbe zu wem gehört, mit aktuellem Stand.
  return `${subHeader('Verlauf')}${chart(ev)}
    <ul class="legend">${ev.players.map((p, i) => `<li><i class="line" style="background:${col(i)}"></i>${esc(p)}<b class="${cls(bal[i])}">${fmt(bal[i])}</b></li>`).join('')}</ul>`;
};
const statsView = () => `${subHeader('Statistik')}${stats(cur())}`;

const navBtns = () => `<nav class="bottom">
  <button data-act="go" data-v="history">☰ Abende</button>
  <button data-act="go" data-v="settings">⚙︎ Einstellungen</button></nav>`;

function describe(ev, g) {
  const P = i => esc(ev.players[i]);
  const who = g.type === 'team' ? `${P(g.a)} + ${P(g.b)}` : P(g.a);
  const res = g.type === 'ramsch' ? (g.won ? 'Durchmarsch' : 'verliert') : g.won ? 'gewonnen' : 'verloren';
  const x = [g.type === 'solo' && g.tout && 'Tout', g.klopfer && `${g.klopfer}× geklopft`, g.type === 'ramsch' && g.jungfrau && `${g.jungfrau}× Jungfrau`, g.type !== 'ramsch' && g.kontra && 'Kontra', g.type !== 'ramsch' && g.kontra && g.re && 'Re',
    g.schwarz ? 'schwarz' : g.schneider && 'Schneider'].filter(Boolean).join(', ');
  return `<b>${esc(g.name)}</b> · ${who} ${res}${x ? ` <small>(${x})</small>` : ''}`;
}

// limit: nur die letzten n Spiele, einzeilig (Übersicht); ohne limit alle, gestaffelt eingeblendet.
function gameList(ev, limit) {
  return `<ul class="games ${limit ? 'compact' : ''}">${ev.games.map((g, k) => {
    const d = L.settle(g, ev.players.length);
    const pos = ev.games.length - 1 - k, anim = g.id === once.fresh ? 'new' : limit ? '' : 'reveal';
    return `<li data-act="edit" data-v="${g.id}" class="${anim}" style="--i:${Math.min(pos, 12)}"><div class="gtitle"><span class="num">${k + 1}</span>${describe(ev, g)}</div>
      <div class="deltas">${d.map((v, i) => `<span class="${cls(v)}">${dot(i)}${v ? fmt(v) : '–'}</span>`).join('')}</div></li>`;
  }).reverse().slice(0, limit).join('')}</ul>`;
}

function chart(ev) {
  const rows = L.timeline(ev), W = 340, H = 190, L0 = 56, R0 = 8, T0 = 8, B0 = 20; // Ränder für Achsenbeschriftung
  const all = rows.flat(), step = niceStep(Math.max(1, ...all) - Math.min(-1, ...all));
  const max = Math.ceil(Math.max(1, ...all) / step) * step, min = Math.floor(Math.min(-1, ...all) / step) * step;
  const x = k => L0 + (k / Math.max(1, rows.length - 1)) * (W - L0 - R0);
  const y = v => T0 + ((max - v) / (max - min)) * (H - T0 - B0);
  const yTicks = [];
  for (let v = min; v <= max; v += step) yTicks.push(v);
  const every = Math.ceil((rows.length - 1) / 8) || 1; // höchstens ~8 Spielnummern unten
  const xTicks = rows.map((_, k) => k).filter(k => k > 0 && (k % every === 0 || k === rows.length - 1));
  const lines = ev.players.map((_, i) =>
    `<polyline fill="none" stroke="${col(i)}" stroke-width="2.5" stroke-linejoin="round" points="${rows.map((r, k) => `${x(k).toFixed(1)},${y(r[i]).toFixed(1)}`).join(' ')}"/>`).join('');
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Kontostand-Verlauf">
    ${yTicks.map(v => `<line x1="${L0}" x2="${W - R0}" y1="${y(v)}" y2="${y(v)}" stroke="${v ? '#2c2c2e' : '#666'}" ${v ? '' : 'stroke-dasharray="4 4"'}/>
      <text x="${L0 - 6}" y="${y(v) + 3.5}" text-anchor="end">${axisLabel(v)}</text>`).join('')}
    ${xTicks.map(k => `<text x="${x(k)}" y="${H - 5}" text-anchor="middle">${k}</text>`).join('')}
    ${lines}</svg>`;
}

// Kurze Achsenbeschriftung ohne ",00": +50 €, −1.000 P.
const axisLabel = v => !v ? '0' : (v > 0 ? '+' : '−') + (S.euro ? Math.abs(v) / 100 : Math.abs(v)).toLocaleString('de-DE') + (S.euro ? ' €' : ' P');

// Achsenabstand 1/2/5 × 10^n, sodass etwa 4 Hilfslinien entstehen.
function niceStep(range) {
  const raw = range / 4, mag = 10 ** Math.floor(Math.log10(raw)), f = raw / mag;
  return Math.max(1, (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * mag); // Werte sind ganze Cent/Punkte
}

function stats(ev) {
  const byName = {};
  const p = ev.players.map(() => ({ ruf: [0, 0], solo: [0, 0], ramsch: 0 }));
  for (const g of ev.games) {
    byName[g.name] = (byName[g.name] || 0) + 1;
    if (g.type === 'ramsch') { if (!g.won) p[g.a].ramsch++; }
    else { const s = p[g.a][g.type === 'team' ? 'ruf' : 'solo']; s[1]++; if (g.won) s[0]++; }
  }
  return `<p class="hint">${Object.entries(byName).map(([k, v]) => `${esc(k)}: ${v}`).join(' · ')}</p>
    <table class="stats"><tr><th></th><th>Rufspiele<br><small>gew./gesp.</small></th><th>Soli<br><small>gew./gesp.</small></th><th>Ramsch<br><small>verloren</small></th></tr>
    ${ev.players.map((n, i) => `<tr><td>${dot(i)}${esc(n)}</td><td>${p[i].ruf.join('/')}</td><td>${p[i].solo.join('/')}</td><td>${p[i].ramsch}</td></tr>`).join('')}</table>`;
}

function newEvening() {
  const last = S.evenings.at(-1)?.players || [];
  return `<header><button class="icon" data-act="go" data-v="home" aria-label="Zurück">‹</button><h1>Neuer Abend</h1></header>
    <p class="hint">Namen in Sitzordnung. Spieler 1 gibt zuerst. 5./6. Spieler optional (Geber setzt aus).</p>
    ${[0, 1, 2, 3, 4, 5].map(i => `<label class="field">${dot(i, COLORS[i])}<input class="pname" placeholder="Spieler ${i + 1}${i > 3 ? ' (optional)' : ''}" value="${esc(last[i] || '')}" autocomplete="off"></label>`).join('')}
    <button class="big primary" data-act="startEvening">Los geht's</button>`;
}

function entry() {
  const ev = cur(), d = draft, n = ev.players.length;
  const g = d.type;
  const pick = (i, lbl) => `<button class="chip ${lbl ? 'on' : ''}" data-act="pick" data-v="${i}">${dot(i)}${esc(ev.players[i])}${lbl ? `<small>${lbl}</small>` : ''}</button>`;
  const playersDone = g && d.a != null && (g !== 'team' || d.b != null);
  const ready = playersDone && (g === 'ramsch' || d.won != null);
  // Schritte erscheinen nacheinander: 1 Spieler, 2 Ergebnis, 3 Verdoppler/Schneider. Nur neu sichtbare Schritte animieren.
  const stage = !g ? 0 : !playersDone ? 1 : ready ? 3 : 2;
  const prevStage = shown === 'entry' ? entryStage : stage;
  entryStage = stage;
  const step = k => `class="step${k > prevStage ? ' appear' : ''}" style="--k:${Math.max(0, k - prevStage - 1)}"`;
  const who = g === 'team' ? 'Spieler & Partner' : g === 'ramsch' ? (d.won ? 'Durchmarsch von' : 'Verlierer (meiste Augen)') : 'Alleinspieler';
  const games = S.games.filter(x => x.active);
  if (editId && !games.some(x => x.id === d.gameId)) games.push({ id: d.gameId, name: d.name }); // gelöschte Spielart beim Bearbeiten
  return `<header><button class="icon" data-act="go" data-v="home" aria-label="Abbrechen">‹</button><h1>${editId ? 'Spiel bearbeiten' : 'Spiel eintragen'}</h1></header>
    <div class="start">
    <div class="grid">${games.map(x => `<button class="chip ${d.gameId === x.id ? 'on' : ''}" data-act="game" data-v="${x.id}">${esc(x.name)}</button>`).join('')}</div>
    ${g ? `<div ${step(1)}><h3>${who}</h3><div class="grid">${d.active.map(i => pick(i, i === d.a ? (g === 'team' ? 'Spieler' : g === 'ramsch' ? (d.won ? 'Durchmarsch' : 'Verlierer') : 'Allein') : i === d.b && g === 'team' ? 'Partner' : '')).join('')}</div>
      ${n > 4 ? `<p class="hint">Setzt aus: ${ev.players.filter((_, i) => !d.active.includes(i)).map(esc).join(', ')}</p>` : ''}</div>` : ''}
    ${stage >= 2 ? `<div ${step(2)}>` : ''}
    ${stage >= 2 && g === 'ramsch' ? `<h3>Ergebnis</h3><div class="grid two">
      <button class="chip ${!d.won ? 'on' : ''}" data-act="won" data-v="0">Normal</button>
      <button class="chip ${d.won ? 'on' : ''}" data-act="won" data-v="1">Durchmarsch</button></div>` : ''}
    ${stage >= 2 && g !== 'ramsch' ? `<h3>Ergebnis</h3><div class="grid two">
      <button class="chip win ${d.won === true ? 'on' : ''}" data-act="won" data-v="1">Gewonnen</button>
      <button class="chip lose ${d.won === false ? 'on' : ''}" data-act="won" data-v="0">Verloren</button></div>
      ${g === 'solo' ? `<button class="chip full ${d.tout ? 'on' : ''}" data-act="toggle" data-v="tout">Tout <small>×2</small></button>` : ''}` : ''}
    ${stage >= 2 ? '</div>' : ''}
    ${ready ? `<div ${step(3)}><h3>Verdoppler</h3><div class="grid ${g === 'ramsch' ? '' : 'three'}">
      ${stepper('klopfer', 'Klopfen', 'Klopfer')}
      ${g === 'ramsch' ? stepper('jungfrau', 'Jungfrau', 'Jungfrauen') : `
      <button class="chip ${d.kontra ? 'on' : ''}" data-act="toggle" data-v="kontra">Kontra</button>
      <button class="chip ${d.re ? 'on' : ''}" data-act="toggle" data-v="re" ${d.kontra ? '' : 'disabled'}>Re</button>`}</div>
      ${S.schneider.on && g !== 'ramsch' && d.gameId !== 'bettel' ? `<h3>Schneider</h3><div class="grid three even">
        ${[['0', 'Ohne', !d.schneider], ['1', 'Schneider', d.schneider && !d.schwarz], ['2', 'Schwarz', d.schwarz]]
          .map(([v, l, on]) => `<button class="chip ${on ? 'on' : ''}" data-act="schneider" data-v="${v}">${l}</button>`).join('')}</div>` : ''}
      <div class="preview">${L.settle(d, n).map((v, i) => `<div>${dot(i)}${esc(ev.players[i])}<b class="${cls(v)}">${v ? fmt(v) : '–'}</b></div>`).join('')}</div></div>` : ''}
    <button class="big primary" data-act="saveGame" ${ready ? '' : 'disabled'}>Speichern</button>
    ${editId ? '<button class="ghost danger" data-act="delGame">Spiel löschen</button>' : ''}</div>`;
}

function settings() {
  return `<header><button class="icon" data-act="go" data-v="home" aria-label="Zurück">‹</button><h1>Einstellungen</h1></header>
    <h2>Anzeige</h2><div class="grid two">
      <button class="chip ${S.euro ? '' : 'on'}" data-act="unit" data-v="0">Punkte</button>
      <button class="chip ${S.euro ? 'on' : ''}" data-act="unit" data-v="1">€</button></div>
    <h2>Spielarten</h2>
    ${S.games.map((x, k) => `<div class="gamecfg ${x.active ? '' : 'off'}">
      <input data-set="name" data-v="${x.id}" value="${esc(x.name)}" aria-label="Name">
      <select data-set="type" data-v="${x.id}" aria-label="Typ">${Object.entries(L.TYPES).map(([t, l]) => `<option value="${t}" ${x.type === t ? 'selected' : ''}>${l}</option>`).join('')}</select>
      <label class="euro"><input data-set="tarif" data-v="${x.id}" value="${L.toInput(x.tarif, S.euro)}" inputmode="decimal" aria-label="Tarif in ${unit()}"> ${unit()}</label>
      <div class="row">
        <label><input type="checkbox" data-set="active" data-v="${x.id}" ${x.active ? 'checked' : ''}> aktiv</label>
        <button class="icon sm" data-act="move" data-v="${k}" data-d="-1" ${k ? '' : 'disabled'} aria-label="nach oben">↑</button>
        <button class="icon sm" data-act="move" data-v="${k}" data-d="1" ${k < S.games.length - 1 ? '' : 'disabled'} aria-label="nach unten">↓</button>
        <button class="icon sm danger" data-act="delType" data-v="${x.id}" aria-label="löschen">🗑</button>
      </div></div>`).join('')}
    <button class="ghost" data-act="addType">＋ Eigenes Spiel hinzufügen</button>
    <h2>Schneider / Schwarz</h2>
    <label class="field"><input type="checkbox" data-set="schneiderOn" ${S.schneider.on ? 'checked' : ''}> Schneider/Schwarz zählen</label>
    <label class="field">Zuschlag <input data-set="zuschlag" value="${L.toInput(S.schneider.zuschlag, S.euro)}" inputmode="decimal" class="short"> ${unit()} <small>(Schwarz = 2×)</small></label>
    <p class="hint">Tarifänderungen gelten nur für neue Spiele. Daten liegen nur auf diesem Gerät.</p>`;
}

function history() {
  const list = [...S.evenings].reverse();
  return `<header><button class="icon" data-act="go" data-v="home" aria-label="Zurück">‹</button><h1>Abende</h1></header>
    <button class="big primary" data-act="newEvening">Neuen Abend starten</button>
    ${list.length ? '' : '<p class="hint">Noch keine Abende.</p>'}
    <ul class="evenings">${list.map(ev => {
      const bal = L.balances(ev);
      return `<li class="${ev.id === S.current ? 'current' : ''}">
        <div class="gtitle"><b>${new Date(ev.date).toLocaleDateString('de-DE')}</b> · ${ev.games.length} Spiele</div>
        <div class="deltas">${ev.players.map((p, i) => `<span class="${cls(bal[i])}">${esc(p)} ${fmt(bal[i])}</span>`).join('')}</div>
        <div class="row"><button class="chip" data-act="open" data-v="${ev.id}">Öffnen</button>
        <button class="chip danger" data-act="delEvening" data-v="${ev.id}">Löschen</button></div></li>`;
    }).join('')}</ul>`;
}

// ---------- Actions ----------

function startDraft(g) {
  const ev = cur(), k = g ? ev.games.findIndex(x => x.id === g.id) : ev.games.length;
  const dealer = L.dealerOf(ev, k);
  draft = g ? structuredClone(g) : { active: L.activePlayers(ev.players.length, dealer), a: null, b: null, won: null, klopfer: 0, kontra: false, re: false, schneider: false, schwarz: false };
  editId = g?.id || null;
  view = 'entry';
}

const acts = {
  go: v => (view = v),
  newEvening: () => (view = 'newEvening'),
  startEvening() {
    const players = [...document.querySelectorAll('.pname')].map(i => i.value.trim()).filter(Boolean);
    if (players.length < 4) return alert('Mindestens 4 Spieler eintragen.');
    const ev = { id: uid(), date: Date.now(), players, games: [] };
    S.evenings.push(ev); S.current = ev.id; view = 'home';
  },
  newGame: () => startDraft(),
  edit: v => startDraft(cur().games.find(g => g.id === v)),
  player(v) { pidx = +v; view = 'player'; },
  color(v) { const ev = cur(); (ev.colors ||= ev.players.map((_, i) => COLORS[i]))[pidx] = v; },
  game(v) {
    const x = S.games.find(g => g.id === v);
    if (!x) return;
    if (draft.type && draft.type !== x.type) Object.assign(draft, { a: null, b: null, won: null });
    Object.assign(draft, x.type === 'ramsch' ? { kontra: false, re: false } : { jungfrau: 0 });
    Object.assign(draft, { gameId: x.id, name: x.name, type: x.type, tarif: x.tarif, zuschlag: S.schneider.zuschlag });
    if (x.id === 'bettel') Object.assign(draft, { schneider: false, schwarz: false }); // Bettel kennt kein Schneider/Schwarz
  },
  pick(v) {
    const i = +v, d = draft;
    if (d.type !== 'team') { d.a = d.a === i ? null : i; return; }
    if (d.a === i) [d.a, d.b] = [d.b, null];
    else if (d.b === i) d.b = null;
    else if (d.a == null) d.a = i;
    else d.b = i;
  },
  won: v => (draft.won = v === '1'),
  step: (v, { dataset: { k } }) => (draft[k] = Math.max(0, Math.min(draft.active.length - (k === 'jungfrau' ? 1 : 0), (draft[k] || 0) + +v))),
  toggle(v) {
    draft[v] = !draft[v];
    if (!draft.kontra) draft.re = false;
  },
  unit: v => (S.euro = v === '1'),
  schneider: v => Object.assign(draft, { schneider: v !== '0', schwarz: v === '2' }),
  saveGame() {
    const ev = cur();
    L.settle(draft, ev.players.length); // wirft, falls nicht nullsummig
    if (editId) ev.games[ev.games.findIndex(g => g.id === editId)] = draft;
    else ev.games.push({ ...draft, id: (once.fresh = uid()) });
    view = 'home';
  },
  delGame() {
    if (!confirm('Dieses Spiel löschen?')) return;
    const ev = cur(); ev.games = ev.games.filter(g => g.id !== editId); view = 'home';
  },
  move(v, el) {
    const k = +v, j = k + +el.dataset.d;
    [S.games[k], S.games[j]] = [S.games[j], S.games[k]];
  },
  delType(v) { if (confirm('Spielart löschen? Bereits eingetragene Spiele bleiben erhalten.')) S.games = S.games.filter(g => g.id !== v); },
  addType: () => S.games.push({ id: uid(), name: 'Neues Spiel', type: 'solo', tarif: 50, active: true }),
  open(v) { S.current = v; view = 'home'; },
  delEvening(v) {
    if (!confirm('Abend endgültig löschen?')) return;
    S.evenings = S.evenings.filter(e => e.id !== v);
    if (S.current === v) S.current = null;
  },
};

$app.addEventListener('click', e => {
  const t = e.target.closest('[data-act]');
  if (!t || t.disabled) return;
  const before = view;
  acts[t.dataset.act](t.dataset.v, t);
  save(); syncHistory(before); render();
});

// Name live übernehmen ohne Neuzeichnen, sonst geht der Fokus beim Tippen verloren.
$app.addEventListener('input', e => {
  if (e.target.dataset.set !== 'pname') return;
  const ev = cur(), v = e.target.value.trim();
  if (v) { ev.players[pidx] = v; save(); }
});

$app.addEventListener('change', e => {
  const t = e.target, k = t.dataset.set;
  if (!k || k === 'pname') return; // Name läuft über 'input', Neuzeichnen hier würde den nächsten Klick schlucken
  const g = S.games.find(x => x.id === t.dataset.v);
  if (k === 'name') g.name = t.value.trim() || g.name;
  if (k === 'type') g.type = t.value;
  if (k === 'tarif') g.tarif = Math.max(0, L.parseAmount(t.value, S.euro));
  if (k === 'active') g.active = t.checked;
  if (k === 'schneiderOn') S.schneider.on = t.checked;
  if (k === 'zuschlag') S.schneider.zuschlag = Math.max(0, L.parseAmount(t.value, S.euro));
  save(); render();
});

render();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js');
