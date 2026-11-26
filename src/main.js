import './styles.css';

import { world, initCanvas, resizeCanvas, clearWorld, compact } from './core/world.js';
import { state, SCREEN, resetState, recomputeMods, showBanner } from './core/state.js';
import { clock, advanceClock, resetClock } from './core/clock.js';
import { initInput, resetInput } from './core/input.js';
import { Player } from './entities/player.js';
import { setBossDefeatedHandler } from './entities/enemy.js';
import {
  clearFx, updateFx, updateSparks, spawnParticles,
  setSparkTarget, setSparkArrivalHandler, spawnXpSpark,
} from './entities/fx.js';
import { enemyGrid } from './systems/spatial.js';
import {
  updateBullets, updateEnemyBullets, updateEnemyMines, updateZones,
  resolveDash, schleppnetzNova,
} from './systems/combat.js';
import { updateDirector, resetDirector } from './systems/director.js';
import { updateEvents, resetEvents } from './systems/events.js';
import {
  render, renderStartScreen, updateSweep, resetSweep, invalidateRenderCaches,
} from './render/renderer.js';
import { updateJuice, resetJuice, isStopped, ring, flash, shake } from './render/juice.js';
import { initHud, updateHud, resetHudCache, pulseXpBar, getXpBarCentre } from './ui/hud.js';
import {
  initCards, showLevelUp, showPactOffer, hideAllCardScreens, handleCardShortcut,
} from './ui/cards.js';
import { initLogbook, refreshLogbook } from './ui/logbook.js';
import { updateLoadout, resetLoadout, api as loadoutApi } from './systems/loadout.js';
import { resetCouplingCooldowns } from './systems/damage.js';
import { resetLedger } from './systems/ledger.js';
import { initScreens, showGameOver, showPause, hidePause, isPauseVisible } from './ui/screens.js';
import {
  initAudio, suspendAudio, resumeAudio, setEnabled, setVolume,
} from './audio/synth.js';
import { settings, onSettingChange, vibrate } from './core/settings.js';
import { initSettingsPanel } from './ui/settings-panel.js';
import {
  sfxLevelUp, sfxHullAlarm, sfxSweepPing, sfxGameOver, sfxOrb, resetSfxState,
} from './audio/sfx.js';
import { TITLE, SUBTITLE, PALETTE, applyColorblindPalette } from './config/theme.js';
import { FIRST_OFFER_S, OFFER_INTERVAL_S, BORED_HP_RATIO, BORED_UNHURT_S, MAX_PACTS } from './config/pacts.js';

const NOMINAL_FRAME_MS = 1000 / 60;
const MAX_FRAME_MS = 50;
const RAMP_DOWN_MS = 520;
const RAMP_FLOOR = 0.05;
const DEATH_SEQ_MS = 720;

let lastTimestamp = 0;
let pendingLevelUps = [];
let wakeLock = null;
let rampDownStart = 0;

function applyVisualSettings() {
  document.body.classList.toggle('is-left-handed', !!settings.leftHanded);
  applyColorblindPalette(settings.colorblind);
  invalidateRenderCaches();
}

function boot() {
  document.getElementById('gameTitle').textContent = TITLE;
  document.getElementById('gameSubtitle').textContent = SUBTITLE;
  document.title = `${TITLE} — ${SUBTITLE}`;

  applyVisualSettings();
  initCanvas(document.getElementById('gameCanvas'));
  initHud();
  initCards();
  initSettingsPanel('.settings-grid');
  initLogbook('.logbook');

  setEnabled(settings.sound);
  setVolume(settings.volume);
  onSettingChange((key) => {
    if (key === 'sound') {
      if (settings.sound) initAudio();
      setEnabled(settings.sound);
    } else if (key === 'volume') {
      setVolume(settings.volume);
    } else if (key === 'leftHanded' || key === 'colorblind') {
      applyVisualSettings();
      if (state.screen !== SCREEN.START && world.player) render();
    }
  });

  setBossDefeatedHandler((boss) => {
    state.rerolls++;
    pendingLevelUps.push({ minRarityId: 3, title: 'Beutegut · Großkampfschiff' });
    showBanner(`${boss.def.name} VERSENKT`, '+1 Neuauswurf · Hochwertige Ausrüstung', PALETTE.salvage, 3600);
  });

  setSparkArrivalHandler(pulseXpBar);

  initInput({
    controls: document.getElementById('controls'),
    dashButton: document.getElementById('dashBtn'),
    pauseButton: document.getElementById('pauseBtn'),
    onPause: togglePause,
    onKeyShortcut: handleKeyShortcut,
  });

  initScreens({
    onStart: startRun,
    onResume: resumeFromPause,
    onQuit: quitToStart,
  });

  window.addEventListener('resize', onViewportChange);
  window.visualViewport?.addEventListener('resize', onViewportChange);
  document.addEventListener('visibilitychange', onVisibilityChange);

  syncSparkTarget();
  requestAnimationFrame(loop);
}

function handleKeyShortcut(key) {
  if (state.screen === SCREEN.LEVELUP || state.screen === SCREEN.PACT) {
    handleCardShortcut(key);
    return;
  }
  if (key === 'enter') {
    if (state.screen === SCREEN.START) document.getElementById('startBtn')?.click();
    else if (state.screen === SCREEN.GAMEOVER) document.getElementById('quickRestartBtn')?.click();
  }
}

let resizeTimer = 0;
function onViewportChange() {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => {
    resizeCanvas();
    invalidateRenderCaches();
    syncSparkTarget();
    if (state.screen !== SCREEN.START && world.player) render();
  }, 120);
}

function syncSparkTarget() {
  const centre = getXpBarCentre();
  if (centre) setSparkTarget(centre.x, centre.y);
}

function onVisibilityChange() {
  if (document.hidden) {
    if (state.screen === SCREEN.PLAY && !state.dyingUntil) showPause();
    suspendAudio();
    releaseWakeLock();
  } else {
    lastTimestamp = 0;
    // Ton auch nach Tab-Wechsel während Level-Up oder Wagnis zuverlässig wieder aufnehmen.
    if (settings.sound) resumeAudio();
    if (state.screen === SCREEN.PLAY) requestWakeLock();
  }
}

async function requestWakeLock() {
  try {
    wakeLock = await navigator.wakeLock?.request('screen');
  } catch {
    /* Nicht unterstützt oder abgelehnt — unkritisch. */
  }
}

function releaseWakeLock() {
  wakeLock?.release?.().catch(() => {});
  wakeLock = null;
}

// --- Ablaufsteuerung ------------------------------------------------------

function startRun(nickname, ship = null) {
  unlockAudio();
  resetInput();
  resetClock();
  resetDirector();
  resetEvents();
  resetSweep();
  resetHudCache();
  resetJuice();
  resetSfxState();
  resetLoadout();
  resetCouplingCooldowns();
  resetLedger();
  clearFx();
  clearWorld();
  hideAllCardScreens();

  resetState(nickname, ship);
  world.player = new Player(ship);
  pendingLevelUps = [];
  rampDownStart = 0;
  lastTimestamp = 0;

  document.getElementById('hud').classList.remove('hidden');
  document.getElementById('controls').classList.remove('hidden');

  syncSparkTarget();
  updateHud(true);
  requestWakeLock();
}

function togglePause() {
  if (state.screen === SCREEN.PLAY && !state.dyingUntil) showPause();
  else if (state.screen === SCREEN.PAUSE && isPauseVisible()) resumeFromPause();
}

function resumeFromPause() {
  hidePause();
  state.screen = SCREEN.PLAY;
  state.paused = false;
  state.resumeRampStart = clock.now;
  lastTimestamp = 0;
  resetInput();
  if (settings.sound) resumeAudio();
  requestWakeLock();
}

function quitToStart() {
  state.screen = SCREEN.START;
  state.paused = true;
  state.dyingUntil = 0;
  releaseWakeLock();
  resetInput();
  clearWorld();
  hideAllCardScreens();
  document.getElementById('hud').classList.add('hidden');
  document.getElementById('controls').classList.add('hidden');
  document.getElementById('startScreen').classList.remove('hidden');
}

function queueLevelUp() {
  pendingLevelUps.push({ minRarityId: 0 });
}

function celebrateLevelUp() {
  const p = world.player;
  ring(p.x, p.y, 12, 240, PALETTE.salvage, 700, 4);
  ring(p.x, p.y, 12, 150, PALETTE.system, 520, 3);
  flash(PALETTE.system, 0.14, 260);
  spawnParticles(p.x, p.y, 20, PALETTE.salvage, 2);
  shake(4);
  sfxLevelUp();
  vibrate([12, 30, 22]);
}

function processQueues() {
  if (pendingLevelUps.length > 0) {
    const next = pendingLevelUps.shift();
    state.screen = SCREEN.LEVELUP;
    state.paused = true;
    resetInput();
    showLevelUp(afterChoice, next);
    return true;
  }

  if (shouldOfferPact()) {
    state.lastPactOfferS = state.elapsedTime;
    state.screen = SCREEN.PACT;
    state.paused = true;
    resetInput();
    showPactOffer(() => {
      recomputeMods();
      world.player.hp = Math.min(world.player.hp, world.player.maxHp);
      afterChoice();
    });
    return true;
  }

  return false;
}

function afterChoice() {
  if (processQueues()) return;

  state.screen = SCREEN.PLAY;
  state.paused = false;
  state.resumeRampStart = clock.now;
  rampDownStart = 0;
  lastTimestamp = 0;
  if (settings.sound) resumeAudio();
  updateHud(true);
}

function shouldOfferPact() {
  if (state.elapsedTime < FIRST_OFFER_S) return false;
  if (state.activePacts.length >= MAX_PACTS) return false;
  if (state.boss) return false;

  const since = state.elapsedTime - state.lastPactOfferS;
  if (since >= OFFER_INTERVAL_S) return true;

  const p = world.player;
  const bored =
    p.hp / p.maxHp >= BORED_HP_RATIO &&
    state.elapsedTime - state.lastHitAt >= BORED_UNHURT_S;

  return bored && since >= OFFER_INTERVAL_S * 0.5;
}

function beginDeathSequence(player) {
  state.dyingUntil = performance.now() + DEATH_SEQ_MS;
  rampDownStart = 0;
  pendingLevelUps = [];
  resetInput();
  document.getElementById('controls').classList.add('hidden');

  spawnParticles(player.x, player.y, 28, PALETTE.alarm, 2.2);
  ring(player.x, player.y, 10, 320, PALETTE.alarm, 720, 5);
  ring(player.x, player.y, 10, 180, PALETTE.salvage, 540, 3);
  flash(PALETTE.alarm, 0.42, 460);
  shake(20);
  sfxGameOver();
  vibrate([40, 60, 120]);
}

function endRun() {
  state.dyingUntil = 0;
  state.screen = SCREEN.GAMEOVER;
  state.paused = true;
  releaseWakeLock();
  resetInput();

  document.getElementById('hud').classList.add('hidden');
  document.getElementById('controls').classList.add('hidden');

  refreshLogbook();

  const total = Math.floor(state.elapsedTime);
  showGameOver({
    time: `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`,
    level: world.player.level,
    kills: state.enemiesKilledTotal,
  });
}

// --- Schleife -------------------------------------------------------------

function loop(timestamp) {
  requestAnimationFrame(loop);

  if (!lastTimestamp) lastTimestamp = timestamp;
  const realDt = Math.min(timestamp - lastTimestamp, MAX_FRAME_MS);
  lastTimestamp = timestamp;

  // Lebender Radarschirm hinter dem Startmenü.
  if (state.screen === SCREEN.START) {
    renderStartScreen(realDt);
    return;
  }

  if (state.screen !== SCREEN.PLAY || state.paused) return;

  // Kurze Todes-Inszenierung in Zeitlupe, damit Explosion, Ring & Shake sichtbar sind.
  if (state.dyingUntil > 0) {
    updateJuice(realDt);
    updateFx((realDt / NOMINAL_FRAME_MS) * 0.3);
    render();
    if (performance.now() >= state.dyingUntil) endRun();
    return;
  }

  updateJuice(realDt);
  updateSparks(realDt / NOMINAL_FRAME_MS);

  const slow = currentTimeScale();

  if (rampDownStart && performance.now() - rampDownStart >= RAMP_DOWN_MS) {
    rampDownStart = 0;
    render();
    processQueues();
    return;
  }

  const dtMs = realDt * slow;
  const ts = dtMs / NOMINAL_FRAME_MS;

  advanceClock(dtMs);
  state.elapsedTime += dtMs / 1000;

  step(ts, dtMs);
  render();
  updateHud();
}

function currentTimeScale() {
  if (isStopped()) return 0;

  if (rampDownStart) {
    if (!settings.slowMotion) return 1;
    const t = Math.min(1, (performance.now() - rampDownStart) / RAMP_DOWN_MS);
    return Math.max(RAMP_FLOOR, 1 - t * t * t * (1 - RAMP_FLOOR));
  }

  if (state.resumeRampStart > 0) {
    const since = clock.now - state.resumeRampStart;
    if (since < 900) return Math.max(0.15, since / 900);
    state.resumeRampStart = 0;
  }

  return 1;
}

function step(ts, dtMs) {
  const player = world.player;
  if (!player) return;

  if (state.combo > 1 && state.elapsedTime - state.lastKillAt > 2) {
    state.combo = Math.max(1, state.combo - 0.5 * (dtMs / 1000));
  }

  updateDirector(ts);
  updateEvents(dtMs, player);
  enemyGrid.rebuild(world.enemies);

  player.update(ts, dtMs);
  updateLoadout(player, dtMs, ts);
  resolveDash(player);

  updateBullets(ts, player);
  updateEnemyBullets(ts, player);
  updateEnemyMines(dtMs, player);

  const enemyCount = world.enemies.length;
  for (let i = 0; i < enemyCount; i++) {
    const e = world.enemies[i];
    if (!e.dead) e.update(ts, dtMs);
  }
  compact(world.enemies, (e) => !e.dead);

  for (const orb of world.orbs) {
    if (orb.dead) continue;
    orb.update(ts, player);
    if (orb.dead) {
      spawnXpSpark(orb.x, orb.y);
      sfxOrb();
      // Peilkopplung: jedes 10. aufgefasste Signal feuert eine Gratissalve.
      if (player.couplings.has('peilkopplung')) loadoutApi.freeVolley();
      player.gainXp(orb.worth, queueLevelUp);
      if (player.collectOrb()) schleppnetzNova(player);
    }
  }
  compact(world.orbs, (o) => !o.dead);

  updateZones(ts);
  updateFx(ts);
  if (world.jammed > 0) world.jammed -= ts;
  if (updateSweep(dtMs)) sfxSweepPing();

  if (player.hp / player.maxHp < 0.3) sfxHullAlarm();

  if (player.hp <= 0) {
    beginDeathSequence(player);
    return;
  }

  if (!rampDownStart && (pendingLevelUps.length > 0 || shouldOfferPact())) {
    rampDownStart = settings.slowMotion ? performance.now() : performance.now() - RAMP_DOWN_MS;
    if (pendingLevelUps.length > 0) celebrateLevelUp();
  }
}

function unlockAudio() {
  if (!settings.sound) return;
  initAudio();
  setVolume(settings.volume);
  setEnabled(true);
}

document.addEventListener('pointerdown', unlockAudio, { once: true });
document.addEventListener('keydown', unlockAudio, { once: true });

boot();
