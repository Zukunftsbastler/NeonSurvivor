import { baseModifiers, applyPacts } from '../config/pacts.js';
import { DEFAULT_SHIP_ID } from '../config/ships.js';

export const SCREEN = {
  START: 'START',
  PLAY: 'PLAY',
  LEVELUP: 'LEVELUP',
  PACT: 'PACT',
  PAUSE: 'PAUSE',
  GAMEOVER: 'GAMEOVER',
};

/** Wie viele Neuauswürfe und Streichungen eine Fahrt standardmäßig startet. */
export const START_REROLLS = 3;
export const START_BANISHES = 2;

export const state = {
  screen: SCREEN.START,
  nickname: '',
  shipId: DEFAULT_SHIP_ID,
  score: 0,
  elapsedTime: 0,
  paused: false,
  /** Kurze Todes-Sequenz in Zeitlupe, bevor das Abschluss-Overlay erscheint. */
  dyingUntil: 0,

  difficultyMultiplier: 1,
  enemiesKilledTotal: 0,
  enemiesKilledRecent: 0,
  lastDirectorCheck: 0,

  /** Slow-Motion-Rampe nach dem Fortsetzen. */
  resumeRampStart: 0,

  /** Punktefaktor aus Abschussfolge. Bricht bei Rumpfschaden ein. */
  combo: 1,
  lastKillAt: 0,

  rerolls: START_REROLLS,
  banishes: START_BANISHES,
  banished: new Set(),

  activePacts: [],
  mods: baseModifiers(),
  lastPactOfferS: 0,
  lastHitAt: 0,

  /** Aktiver Boss-Kontakt (für HUD-Lebensleiste und Ankündigung). */
  boss: null,
  bossCount: 0,
  /** Aktives Radar-Ereignis (Seenotboje, Konvoi, Sturmböe). */
  activeEvent: null,
  /** Kurzer Radar-Funkspruch am oberen Bildrand. */
  banner: null,
};

export function resetState(nickname, ship = null) {
  state.screen = SCREEN.PLAY;
  state.nickname = nickname;
  state.shipId = ship?.id ?? DEFAULT_SHIP_ID;
  state.score = 0;
  state.elapsedTime = 0;
  state.paused = false;
  state.dyingUntil = 0;

  state.difficultyMultiplier = 1;
  state.enemiesKilledTotal = 0;
  state.enemiesKilledRecent = 0;
  state.lastDirectorCheck = 0;
  state.resumeRampStart = 0;

  state.combo = 1;
  state.lastKillAt = 0;

  state.rerolls = ship?.rerolls ?? START_REROLLS;
  state.banishes = ship?.banishes ?? START_BANISHES;
  state.banished = new Set();

  state.activePacts = [];
  state.mods = baseModifiers();
  state.lastPactOfferS = 0;
  state.lastHitAt = 0;

  state.boss = null;
  state.bossCount = 0;
  state.activeEvent = null;
  state.banner = null;
}

export function showBanner(title, detail = '', color = null, durationMs = 3400) {
  state.banner = {
    title,
    detail,
    color,
    until: performance.now() + durationMs,
  };
}

export function recomputeMods() {
  state.mods = applyPacts(state.activePacts);
}

/** Sammelbare Punkte inklusive Abschussfolge, Wagnis- und Ereignis-Faktor. */
export function addScore(base) {
  const eventMult = state.activeEvent?.type === 'boee' ? 1.5 : 1;
  state.score += base * state.combo * state.mods.scoreMult * eventMult;
}
