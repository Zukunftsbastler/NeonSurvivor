import test from 'node:test';
import assert from 'node:assert/strict';

// Minimaler Browser-Stub für kopflose Modul-Tests in Node.
globalThis.window ??= { matchMedia: () => ({ matches: false }), devicePixelRatio: 1 };
globalThis.navigator ??= {};
globalThis.performance ??= { now: () => Date.now() };
globalThis.localStorage ??= {
  _m: new Map(),
  getItem(k) { return this._m.get(k) ?? null; },
  setItem(k, v) { this._m.set(k, String(v)); },
};

import { world, clearWorld } from '../src/core/world.js';
import { state, resetState } from '../src/core/state.js';
import { clock, resetClock, advanceClock } from '../src/core/clock.js';
import { Player, xpForLevel } from '../src/entities/player.js';
import { Enemy, setBossDefeatedHandler } from '../src/entities/enemy.js';
import { Bullet } from '../src/entities/bullet.js';
import { SHIPS, shipById } from '../src/config/ships.js';
import { TAG } from '../src/config/tags.js';
import { TRAIT, WEAPONS } from '../src/config/weapons.js';
import { TRAITS } from '../src/config/enemies.js';
import {
  generateUpgradeCards, generateSingleUpgradeCard, countAvailableTypes,
  VALUE_CARDS, AMPLIFIER_CARDS,
} from '../src/config/upgrades.js';
import { SYSTEM_LIST } from '../src/config/systems.js';
import { COUPLINGS } from '../src/config/couplings.js';
import { resolveCorrosionTick } from '../src/systems/combat.js';
import { api as loadoutApi, resetLoadout } from '../src/systems/loadout.js';
import { resetLedger, damageReport } from '../src/systems/ledger.js';
import { enemyGrid, SpatialGrid } from '../src/systems/spatial.js';
import { updateDirector, resetDirector } from '../src/systems/director.js';
import { updateEvents, resetEvents } from '../src/systems/events.js';

function setupWorld(width = 375, height = 667, shipId = 'wachboot') {
  clearWorld();
  resetClock();
  resetLedger();
  resetLoadout();
  resetDirector();
  resetEvents();
  world.width = width;
  world.height = height;
  const ship = shipById(shipId);
  resetState('TEST', ship);
  world.player = new Player(ship);
  return world.player;
}

test('gainXp ruft onLevelUp für JEDE übersprungene Stufe auf', () => {
  const p = setupWorld();
  let calls = 0;
  const needed = xpForLevel(1) + xpForLevel(2) + xpForLevel(3) + 10;
  p.gainXp(needed, () => { calls++; });
  assert.equal(p.level, 4);
  assert.equal(calls, 3);
});

test('Banish-Pool-Schutz verhindert Softlock selbst bei komplett gestrichenem Pool', () => {
  const p = setupWorld();
  const everything = new Set([
    ...VALUE_CARDS.map((c) => c.id),
    ...AMPLIFIER_CARDS.map((c) => c.id),
    ...SYSTEM_LIST.map((s) => `system_${s.id}`),
    ...COUPLINGS.map((c) => `kopplung_${c.id}`),
    ...Object.keys(WEAPONS).map((k) => `waffe_${k}`),
    'waffe',
  ]);
  assert.equal(countAvailableTypes(p, everything), 0);
  const cards = generateUpgradeCards(p, everything, 3);
  assert.equal(cards.length, 1);
  assert.equal(cards[0].id, 'notreparatur');

  const single = generateSingleUpgradeCard(p, everything, 0);
  assert.equal(single.id, 'notreparatur');
});

test('Peilkopplung und Prisenkommando greifen zuverlässig', () => {
  const p = setupWorld();
  p.addCoupling('peilkopplung');
  p.weapons[0].lastShot = 99999;

  for (let i = 0; i < 9; i++) loadoutApi.freeVolley();
  assert.equal(p.weapons[0].lastShot, 99999);

  loadoutApi.freeVolley();
  assert.equal(p.weapons[0].lastShot, -Infinity);

  // Prisenkommando über player.heal()
  p.addCoupling('prisenkommando');
  p.hp = 50;
  advanceClock(1000);
  p.heal(5);
  assert.ok(p.escortBoostUntil > clock.now);
});

test('Korrosion läuft über dealDamage: skaliert mit Zersetzung, bucht Schadensbuch und triggert Beizbeute', () => {
  const p = setupWorld();
  p.addAmp(TAG.ZERSETZUNG, 1.0); // +100 %
  p.addCoupling('beizbeute');

  const e = new Enemy('kontakt', { x: 100, y: 100 });
  e.hp = 10;
  e.maxHp = 10;
  e.corrosionDamage = 100;
  world.enemies.push(e);

  const orbsBefore = world.orbs.length;
  resolveCorrosionTick(e);

  assert.equal(e.dead, true);
  // 1 regulärer Orb aus die() + 1 Bonus-Orb aus Beizbeute!
  assert.equal(world.orbs.length - orbsBefore, 2);
  const report = damageReport();
  assert.ok(report.rows.some((r) => r.name === 'Korrosion' && r.value > 0));
});

test('Salve hat keinen versteckten Schadensmalus und Ruderanlage skaliert spürbar', () => {
  const p = setupWorld();
  const baseDmg = p.damage;
  p.addProjectiles(2);
  assert.equal(p.damageMult, 1);
  assert.equal(p.damage, baseDmg);

  p.addSpeed(0.1);
  p.moveFraction = 1;
  assert.ok(p.damage >= baseDmg * 1.055, `Erwartet ≥ +6 % Momentum, erhalten: ${p.damage / baseDmg}`);
});

test('Echolot kehrt auf schmalem Smartphone-Display am Rand um statt zu sterben', () => {
  setupWorld(375, 667);
  const b = new Bullet({
    x: 370, y: 300, angle: 0, damage: 10, speed: 5, life: 200,
    pierce: 3, color: '#fff', trait: TRAIT.ECHO, tags: [TAG.IMPULS],
  });
  for (let i = 0; i < 20; i++) b.update(1);
  assert.equal(b.dead, false);
  assert.equal(b.returning, true);
});

test('Standoff-Gegner verlassen auf 375px-Display nicht den sichtbaren Bereich', () => {
  const p = setupWorld(375, 667);
  p.x = 187;
  p.y = 333;
  const carrier = new Enemy('traeger', { x: 240, y: 333 });
  carrier.enteredScreen = true;
  world.enemies.push(carrier);
  for (let i = 0; i < 200; i++) carrier.update(1, 16.67);
  assert.ok(carrier.x >= 18 && carrier.x <= 375 - 18, `Carrier x=${carrier.x} außerhalb des Displays`);
});

test('Magnetisch zieht spürbar und klemmt Spieler im Viewport', () => {
  const p = setupWorld(375, 667);
  p.x = 200;
  p.y = 200;
  const mag = new Enemy('kontakt', { x: 350, y: 200 });
  mag.traits = [TRAITS.magnetisch];
  mag.pullPlayer(p, 1000);
  assert.ok(p.x - 200 >= 45, `Erwartet spürbaren Zug, tatsächlich: ${p.x - 200} px/s`);

  // Rand-Clamping
  p.x = 360;
  mag.x = 500;
  mag.pullPlayer(p, 1000);
  assert.ok(p.x <= world.width - p.radius);
});

test('Alle 5 Fahrzeuge initialisieren Startwaffe, System und Rumpf sauber', () => {
  for (const ship of SHIPS) {
    const p = setupWorld(375, 667, ship.id);
    assert.equal(p.maxHp, ship.maxHp);
    assert.equal(p.weapons.length, 1);
    if (ship.systemId) {
      assert.equal(p.systemLevel(ship.systemId), ship.systemLevel);
    }
  }
});

test('Boss erscheint nach 3 Minuten und meldet Abschuss sauber', () => {
  setupWorld(800, 600);
  let defeated = null;
  setBossDefeatedHandler((b) => { defeated = b; });

  state.elapsedTime = 181;
  updateDirector(1);
  assert.ok(state.boss, 'Boss sollte bei 181 s gespawnt sein');
  assert.equal(state.boss.isBoss, true);

  const boss = state.boss;
  boss.takeDamage(boss.maxHp * 2);
  assert.equal(boss.dead, true);
  assert.equal(state.boss, null);
  assert.equal(defeated, boss);
});

test('Radar-Ereignis Seenotboje lässt sich sichern und vergibt +1 Auswurf', () => {
  const p = setupWorld(800, 600);
  state.elapsedTime = 65;
  updateEvents(16, p);
  assert.equal(state.activeEvent?.type, 'boje');

  const rerollsBefore = state.rerolls;
  p.x = state.activeEvent.x;
  p.y = state.activeEvent.y;
  enemyGrid.rebuild(world.enemies);
  updateEvents(6000, p);

  assert.equal(state.activeEvent, null);
  assert.equal(state.rerolls, rerollsBefore + 1);
});

test('SpatialGrid wiederverwendet Buckets korrekt ohne Altdaten', () => {
  const grid = new SpatialGrid();
  const a = { x: 10, y: 10 };
  const b = { x: 500, y: 500 };
  grid.rebuild([a, b]);
  assert.deepEqual(grid.query(10, 10, 20), [a]);

  grid.rebuild([b]);
  assert.deepEqual(grid.query(10, 10, 20), []);
  assert.deepEqual(grid.query(500, 500, 20), [b]);
});
