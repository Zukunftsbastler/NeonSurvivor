/**
 * Lokale Bestenliste und lokale Ablage.
 *
 * Datenschutz: Alles bleibt im lokalen Speicher des Browsers. Es gibt keine
 * globale Bestenliste und keinen Server; nichts verlässt das Gerät.
 */

const LOCAL_SCORES = 'seegang_lokale_bestwerte';
const LOCAL_NAME = 'seegang_rufzeichen';
const LOCAL_SHIP = 'seegang_fahrzeug';

const KEEP_ENTRIES = 50;
const TOP_N = 10;

export function readLocal(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

export function writeLocal(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* Privater Modus o. Ä. — Speichern ist optional, kein Fehlerfall. */
  }
}

export function loadNickname() {
  return readLocal(LOCAL_NAME, '');
}

export function saveNickname(name) {
  writeLocal(LOCAL_NAME, name);
}

export function loadShipId(fallback = 'wachboot') {
  return readLocal(LOCAL_SHIP, fallback) || fallback;
}

export function saveShipId(id) {
  writeLocal(LOCAL_SHIP, id);
}

export function sanitizeName(raw) {
  const name = String(raw ?? '')
    .trim()
    .slice(0, 12)
    .replace(/[<>&"'`\\]/g, '');
  return name || 'ANON';
}

function readScores() {
  const raw = readLocal(LOCAL_SCORES, []);
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((e) => e && Number.isFinite(e.score))
    .map((e) => ({
      name: sanitizeName(e.name),
      score: Math.floor(e.score),
      ts: Number(e.ts) || 0,
      ship: typeof e.ship === 'string' ? e.ship : null,
      time: typeof e.time === 'string' ? e.time : null,
      level: Number.isFinite(e.level) ? e.level : null,
    }))
    .sort((a, b) => b.score - a.score);
}

export function loadLeaderboard() {
  return readScores().slice(0, TOP_N);
}

/** Beste Punktzahl je Schiff auf diesem Gerät. */
export function loadShipRecords() {
  const best = Object.create(null);
  for (const e of readScores()) {
    if (!e.ship) continue;
    if (!(e.ship in best) || e.score > best[e.ship]) best[e.ship] = e.score;
  }
  return best;
}

export function recordScore(name, score, meta = {}) {
  const value = Math.floor(score);
  if (!Number.isFinite(value) || value < 0) {
    return { entries: loadLeaderboard(), rank: null, ts: null };
  }

  const entry = {
    name: sanitizeName(name),
    score: value,
    ts: Date.now(),
    ship: meta.ship ?? null,
    time: meta.time ?? null,
    level: meta.level ?? null,
  };
  const scores = [...readScores(), entry].sort((a, b) => b.score - a.score || a.ts - b.ts);
  const rank = scores.indexOf(entry) + 1;
  writeLocal(LOCAL_SCORES, scores.slice(0, KEEP_ENTRIES));

  return { entries: scores.slice(0, TOP_N), rank, ts: entry.ts };
}
