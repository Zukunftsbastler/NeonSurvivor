/**
 * Treffer, Statuseffekte, Synergien.
 *
 * Der Schaden selbst wird hier nicht mehr berechnet — das macht
 * `systems/damage.js`. Diese Datei entscheidet nur noch, WAS getroffen wird
 * und WELCHE MARKEN das Ereignis trägt.
 */

import { world, compact } from '../core/world.js';
import { enemyGrid } from './spatial.js';
import { spawnParticles, spawnLabel } from '../entities/fx.js';
import { spawnZone } from '../entities/orb.js';
import { releaseBullet } from '../entities/bullet.js';
import { hitStop, shake, ring, flash } from '../render/juice.js';
import { vibrate } from '../core/settings.js';
import { sfxHit, sfxDetonate, sfxNova, sfxFreeze } from '../audio/sfx.js';
import { PALETTE } from '../config/theme.js';
import { TAG, NAHBEREICH_DISTANCE, fernbereichDistance } from '../config/tags.js';
import { dealDamage, areaDamage } from './damage.js';
import {
  TRAIT, EFFECTS,
  BRANDUNG_RANGE, BRANDUNG_BONUS,
  VEREISUNG_FRAMES, KORROSION_FRAMES, KORROSION_TICK_SHARE,
  GRUNDMINE_RADIUS, GRUNDMINE_SHARE,
  BERGUNG_CHANCE, BERGUNG_HEAL,
  SYNERGY,
} from '../config/weapons.js';

const neighbours = [];

export function freeze(enemy, frames = VEREISUNG_FRAMES) {
  enemy.freezeTimer = Math.max(enemy.freezeTimer, frames);
}

export function corrode(enemy, damage, frames = KORROSION_FRAMES) {
  enemy.corrosionTimer = Math.max(enemy.corrosionTimer, frames);
  enemy.corrosionDamage = Math.max(enemy.corrosionDamage, damage);
}

/**
 * Korrosions-Tick über das zentrale Schadenssystem: dadurch wirken
 * Beizmittel (+Zersetzung), Beizbeute (Kopplung), Widerstände und das Schadensbuch.
 */
export function resolveCorrosionTick(enemy) {
  dealDamage(
    enemy,
    enemy.corrosionDamage * KORROSION_TICK_SHARE,
    [TAG.ZERSETZUNG],
    EFFECTS.korrosion.color,
    'Korrosion',
  );
}

/** Grundminen-Detonation. */
export function detonate(origin, damage, sourceEnemy) {
  const isShatter = !!sourceEnemy?.frozen;
  const mult = isShatter ? SYNERGY.SPLITTER_MULT : 1;
  const color = isShatter ? EFFECTS.vereisung.color : PALETTE.contact;

  spawnParticles(origin.x, origin.y, isShatter ? 14 : 8, color, isShatter ? 1.7 : 1.3);
  ring(origin.x, origin.y, 6, GRUNDMINE_RADIUS * (isShatter ? 1.2 : 1), color, 300, isShatter ? 4 : 3);
  sfxDetonate();
  shake(isShatter ? 3.5 : 2.2);

  areaDamage(
    origin.x, origin.y,
    damage * GRUNDMINE_SHARE * mult,
    GRUNDMINE_RADIUS * (isShatter ? 1.15 : 1),
    [TAG.DRUCKWELLE],
    color,
    sourceEnemy,
    isShatter ? 'Grundmine (Eissplitter)' : 'Grundmine',
  );

  // Korrosion + Grundmine: die Detonation reißt eine Korrosionswolke auf.
  if (sourceEnemy?.corrosionTimer > 0) {
    const cloudDamage = sourceEnemy.corrosionDamage;
    spawnZone(origin.x, origin.y, GRUNDMINE_RADIUS * 1.2, SYNERGY.WOLKE_FRAMES, EFFECTS.korrosion.color, (zone) => {
      const inside = enemyGrid.query(zone.x, zone.y, zone.radius, neighbours);
      const r2 = zone.radius * zone.radius;
      for (const e of inside) {
        if (e.dead) continue;
        const dx = e.x - zone.x;
        const dy = e.y - zone.y;
        if (dx * dx + dy * dy <= r2) corrode(e, cloudDamage);
      }
    });
  }
}

function applyEffect(bullet, enemy, player) {
  switch (bullet.effect) {
    case 'vereisung':
      freeze(enemy);
      sfxFreeze();
      break;

    case 'korrosion':
      corrode(enemy, bullet.damage);
      break;

    case 'grundmine':
      detonate(enemy, bullet.damage, enemy);
      break;

    case 'bergung': {
      const chance = BERGUNG_CHANCE * (enemy.frozen ? SYNERGY.BERGUNG_FROZEN_MULT : 1);
      if (Math.random() < chance) {
        player.heal(BERGUNG_HEAL * player.amplify([TAG.BERGUNG]));
        spawnLabel(player.x, player.y - 24, '+RUMPF', EFFECTS.bergung.color);
      }
      break;
    }

    default:
      break;
  }
}

export function updateBullets(ts, player) {
  const farDist = fernbereichDistance(world.width, world.height);

  for (const b of world.bullets) {
    if (b.dead) continue;
    b.update(ts);
    if (b.dead) continue;

    const hit = enemyGrid.query(b.x, b.y, b.radius + 36, neighbours);

    for (const e of hit) {
      if (e.dead || b.hitList.has(e)) continue;

      const r = e.radius + b.radius;
      const dx = b.x - e.x;
      const dy = b.y - e.y;
      if (dx * dx + dy * dy > r * r) continue;

      let raw = b.damage;

      const travelled = b.travelled();
      const tags = [...(b.tags ?? [TAG.IMPULS])];
      if (travelled < NAHBEREICH_DISTANCE) tags.push(TAG.NAHBEREICH);
      else if (travelled > farDist) tags.push(TAG.FERNBEREICH);

      if (b.trait === TRAIT.BRANDUNG && travelled < BRANDUNG_RANGE) raw *= BRANDUNG_BONUS;

      const dealt = dealDamage(e, raw, tags, b.color, b.sourceName ?? 'Signalgeber');
      applyEffect(b, e, player);

      b.hitList.add(e);
      b.pierce--;
      spawnParticles(e.x, e.y, 2, b.color, 0.8);
      sfxHit();

      if (!e.dead && dealt > e.maxHp * 0.4) hitStop(28);

      if (b.pierce <= 0) {
        b.dead = true;
        break;
      }
    }
  }

  for (const b of world.bullets) if (b.dead) releaseBullet(b);
  compact(world.bullets, (b) => !b.dead);
}

export function updateEnemyBullets(ts, player) {
  const prallblech = player.findSystem('prallblech');

  for (const b of world.enemyBullets) {
    if (b.dead) continue;
    b.update(ts);
    if (b.dead) continue;

    if (b.reflected) {
      const near = enemyGrid.query(b.x, b.y, b.radius + 36, neighbours);
      for (const e of near) {
        if (e.dead || b.hitList.has(e)) continue;
        const rr = e.radius + b.radius;
        if ((b.x - e.x) ** 2 + (b.y - e.y) ** 2 > rr * rr) continue;
        b.hitList.add(e);
        dealDamage(e, b.damage, [TAG.IMPULS, TAG.NAHBEREICH], PALETTE.system, 'Prallblech');
        b.dead = true;
        break;
      }
      continue;
    }

    const r = b.radius + player.radius;
    const dx = b.x - player.x;
    const dy = b.y - player.y;
    if (dx * dx + dy * dy > r * r) continue;

    if (prallblech && Math.random() < prallblech.def.reflectChance(prallblech)) {
      b.reflect(player.damage * 0.8);
      spawnParticles(player.x, player.y, 6, PALETTE.system, 1.4);
      sfxFreeze();
      continue;
    }

    b.dead = true;
    if (!player.invulnerable) player.takeDamage(b.damage, 'Beschuss');
  }

  compact(world.enemyBullets, (b) => !b.dead);
}

export function updateEnemyMines(dtMs, player) {
  for (const m of world.enemyMines) {
    if (!m.dead) m.update(dtMs, player);
  }
  compact(world.enemyMines, (m) => !m.dead);
}

/** Durchfahrt — macht das Manöver zum Positionierungswerkzeug mit Belohnung. */
export function resolveDash(player) {
  if (!player.isDashing) return;

  const reach = player.radius + 12;
  const hit = enemyGrid.query(player.x, player.y, reach + 32, neighbours);

  for (const e of hit) {
    if (e.dead || player.dashHitList.has(e)) continue;

    const r = e.radius + reach;
    const dx = e.x - player.x;
    const dy = e.y - player.y;
    if (dx * dx + dy * dy > r * r) continue;

    player.dashHitList.add(e);
    dealDamage(
      e,
      player.damage * 1.5,
      [TAG.MANOEVER, TAG.NAHBEREICH, TAG.KAELTE],
      PALETTE.system,
      'Notmanöver',
    );
    freeze(e, 60);
    spawnParticles(e.x, e.y, 4, PALETTE.system, 1);

    if (e.dead) player.refundDash();
  }
}

export function updateZones(ts) {
  for (const z of world.zones) if (!z.dead) z.update(ts);
  compact(world.zones, (z) => !z.dead);
}

/** Druckwelle des Schleppnetzes — jedes N. aufgefasste Signal. */
export function schleppnetzNova(player) {
  const radius = 190;
  spawnParticles(player.x, player.y, 16, PALETTE.salvage, 2);

  areaDamage(player.x, player.y, player.damage * 1.6, radius,
    [TAG.DRUCKWELLE], PALETTE.salvage, null, 'Schleppnetz');

  const hit = enemyGrid.query(player.x, player.y, radius, neighbours);
  const r2 = radius * radius;
  for (const e of hit) {
    if (e.dead) continue;
    const dx = e.x - player.x;
    const dy = e.y - player.y;
    if (dx * dx + dy * dy <= r2) freeze(e, 45);
  }

  spawnZone(player.x, player.y, radius, 26, PALETTE.salvage, null);
  spawnLabel(player.x, player.y - 34, 'DRUCKWELLE', PALETTE.salvage);
  ring(player.x, player.y, 10, radius, PALETTE.salvage, 520, 5);
  flash(PALETTE.salvage, 0.16, 200);
  shake(8);
  hitStop(60);
  sfxNova();
  vibrate(18);
}
