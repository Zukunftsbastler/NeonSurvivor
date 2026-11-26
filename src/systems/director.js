/**
 * Wellensteuerung, Schwierigkeit und Großkampfschiffe (Bosse).
 */

import { world } from '../core/world.js';
import { state, showBanner } from '../core/state.js';
import { clock } from '../core/clock.js';
import { Enemy, pairCoupled } from '../entities/enemy.js';
import { ENEMY_TYPES, BOSS_TYPES, BOSS_INTERVAL_S } from '../config/enemies.js';
import { PALETTE } from '../config/theme.js';
import { flash, shake } from '../render/juice.js';
import { sfxBossAlert } from '../audio/sfx.js';
import { vibrate } from '../core/settings.js';

const MAX_ENEMIES = 110;
const BASE_INTERVAL = 60;
const MIN_INTERVAL = 12;
const MAX_INTERVAL = 100;

let spawnTimer = 0;
let spawnInterval = BASE_INTERVAL;
let nextBossAtS = BOSS_INTERVAL_S;

export function resetDirector() {
  spawnTimer = 0;
  spawnInterval = BASE_INTERVAL;
  nextBossAtS = BOSS_INTERVAL_S;
}

/** Gewichtete Auswahl unter den Typen, die zur aktuellen Fahrtzeit freigeschaltet sind. */
function pickType(minutes) {
  const pool = Object.values(ENEMY_TYPES).filter((t) => minutes >= t.minute);
  if (!pool.length) return 'kontakt';

  let total = 0;
  for (const t of pool) total += t.weight;

  let roll = Math.random() * total;
  for (const t of pool) {
    if (roll < t.weight) return t.id;
    roll -= t.weight;
  }
  return pool[0].id;
}

function spawnBoss() {
  const def = BOSS_TYPES[state.bossCount % BOSS_TYPES.length];
  state.bossCount++;

  const boss = new Enemy(def.id, null, 0, def);
  world.enemies.push(boss);
  state.boss = boss;

  showBanner('GROSSKAMPFSCHIFF ERFASST', def.name, PALETTE.alarm, 4200);
  flash(PALETTE.alarm, 0.22, 320);
  shake(10);
  sfxBossAlert();
  vibrate([35, 50, 45]);
}

export function updateDirector(ts) {
  const now = clock.now;
  const minutes = state.elapsedTime / 60;

  state.difficultyMultiplier = 1 + minutes * 0.5;

  // Alle 3 Minuten läuft ein Großkampfschiff auf (sofern keines mehr aktiv ist).
  if (!state.boss && state.elapsedTime >= nextBossAtS) {
    nextBossAtS = state.elapsedTime + BOSS_INTERVAL_S;
    spawnBoss();
  }

  if (now - state.lastDirectorCheck > 5000) {
    const killRate = state.enemiesKilledRecent / 5;
    state.enemiesKilledRecent = 0;
    state.lastDirectorCheck = now;

    if (killRate > 3) spawnInterval = Math.max(MIN_INTERVAL, spawnInterval - 5);
    else if (killRate < 1.2) spawnInterval = Math.min(MAX_INTERVAL, spawnInterval + 4);
  }

  spawnTimer -= ts;
  if (spawnTimer > 0) return;

  // Während ein Boss aktiv ist, reguläre Spawn-Dichte etwas zurücknehmen,
  // damit der Schirm lesbar bleibt.
  const cap = state.boss ? 70 : MAX_ENEMIES;
  if (world.enemies.length < cap) {
    const spawned = new Enemy(pickType(minutes));
    world.enemies.push(spawned);
    if (spawned.hasTrait('gekoppelt')) pairCoupled(world.enemies);
  }

  const bossBrake = state.boss ? 1.45 : 1;
  const rate = state.difficultyMultiplier * state.mods.spawnRate;
  spawnTimer = Math.max(2.5, (spawnInterval * bossBrake) / rate);
}
