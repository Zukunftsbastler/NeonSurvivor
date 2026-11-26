/**
 * Dynamische Radar-Ereignisse.
 *
 * Unterbrechen die gleichförmige Endlos-Kurve mit optionalen, taktischen
 * Zwischenzielen auf dem Radarschirm:
 *   1. Seenotboje       — Position 6 s halten -> +1 Auswurf, +25 % Rumpf, XP
 *   2. Schmuggler-Konvoi — 3 reiche Frachter abfangen -> Bonus-XP & Auswurf
 *   3. Sturmböe         — 14 s doppelter Radar-Sweep, +15 % Fahrt, +50 % XP/Pkt
 */

import { world } from '../core/world.js';
import { state, showBanner, addScore } from '../core/state.js';
import { Enemy } from '../entities/enemy.js';
import { Orb } from '../entities/orb.js';
import { spawnParticles, spawnLabel } from '../entities/fx.js';
import { ring, flash, shake } from '../render/juice.js';
import { areaDamage } from './damage.js';
import { PALETTE, FONT_UI } from '../config/theme.js';
import { TAG } from '../config/tags.js';
import { BEHAVIOR, SHAPE, TRAITS } from '../config/enemies.js';
import { sfxEventStart, sfxEventComplete, sfxNova } from '../audio/sfx.js';
import { vibrate } from '../core/settings.js';

const FIRST_EVENT_S = 62;
const EVENT_INTERVAL_S = 96;

let nextEventAtS = FIRST_EVENT_S;
let eventIndex = 0;

export function resetEvents() {
  nextEventAtS = FIRST_EVENT_S;
  eventIndex = 0;
  state.activeEvent = null;
}

function startBuoy() {
  const padX = Math.max(80, world.width * 0.22);
  const padY = Math.max(95, world.height * 0.22);
  const x = padX + Math.random() * Math.max(40, world.width - padX * 2);
  const y = padY + Math.random() * Math.max(40, world.height - padY * 2);

  state.activeEvent = {
    type: 'boje',
    name: 'Seenotboje',
    x,
    y,
    radius: 76,
    holdMs: 0,
    needMs: 5500,
    leftMs: 26000,
    phase: 0,
  };

  showBanner('FUNKSPRUCH · SEENOTBOJE', 'Koordinate 5,5 s halten → +1 Auswurf & Reparatur', PALETTE.system, 3800);
  ring(x, y, 10, 120, PALETTE.system, 600, 2.5);
  sfxEventStart();
}

function startConvoy() {
  const horizontal = Math.random() < 0.5;
  const forward = Math.random() < 0.5;
  const ships = [];

  const lane = horizontal
    ? world.height * (0.25 + Math.random() * 0.5)
    : world.width * (0.25 + Math.random() * 0.5);

  const start = horizontal
    ? { x: forward ? -40 : world.width + 40, y: lane }
    : { x: lane, y: forward ? -40 : world.height + 40 };

  const end = horizontal
    ? { x: forward ? world.width + 60 : -60, y: lane }
    : { x: lane, y: forward ? world.height + 60 : -60 };

  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;

  for (let i = 0; i < 3; i++) {
    const pos = { x: start.x - ux * i * 56, y: start.y - uy * i * 56 };
    const ship = new Enemy('frachter', pos, 0, {
      id: 'konvoi_frachter',
      name: 'Konvoi-Frachter',
      hp: 85,
      speed: 1.35,
      size: 18,
      damage: 10,
      behavior: BEHAVIOR.KONVOI,
      shape: SHAPE.RUMPF,
    });
    ship.isConvoy = true;
    ship.convoyTarget = end;
    ship.xpValue = Math.floor(ship.xpValue * 3.2);
    ship.traits = [TRAITS.gepanzert];
    world.enemies.push(ship);
    ships.push(ship);
  }

  state.activeEvent = {
    type: 'konvoi',
    name: 'Schmuggler-Konvoi',
    ships,
    start,
    end,
    leftMs: 32000,
  };

  showBanner('FUNKSPRUCH · SCHMUGGLER-KONVOI', '3 Frachter abfangen → reiche Signale & Auswurf', PALETTE.salvage, 3800);
  sfxEventStart();
}

function startSquall() {
  state.activeEvent = {
    type: 'boee',
    name: 'Sturmböe',
    leftMs: 14000,
    maxMs: 14000,
  };

  showBanner('WETTERLAGE · STURMBÖE', '2× Radar-Umlauf · +15 % Fahrt · +50 % XP & Punkte', '#9fe8ff', 3800);
  flash('#9fe8ff', 0.14, 240);
  sfxEventStart();
}

function triggerNextEvent() {
  const order = [startBuoy, startConvoy, startSquall];
  order[eventIndex % order.length]();
  eventIndex++;
}

export function updateEvents(dtMs, player) {
  if (!player) return;

  if (!state.activeEvent) {
    if (!state.boss && state.elapsedTime >= nextEventAtS) {
      nextEventAtS = state.elapsedTime + EVENT_INTERVAL_S;
      triggerNextEvent();
    }
    return;
  }

  const ev = state.activeEvent;
  ev.leftMs -= dtMs;

  if (ev.type === 'boje') {
    ev.phase += dtMs / 450;
    const dist = Math.hypot(player.x - ev.x, player.y - ev.y);
    if (dist <= ev.radius) {
      ev.holdMs += dtMs;
      if (ev.holdMs >= ev.needMs) {
        // Erfolg!
        state.rerolls++;
        player.heal(player.maxHp * 0.25);
        addScore(250 * state.difficultyMultiplier);
        for (let i = 0; i < 4; i++) {
          const a = (i / 4) * Math.PI * 2;
          world.orbs.push(new Orb(ev.x + Math.cos(a) * 18, ev.y + Math.sin(a) * 18, Math.floor(24 * state.difficultyMultiplier)));
        }
        areaDamage(ev.x, ev.y, player.damage * 2.5, 220, [TAG.DRUCKWELLE], PALETTE.system, null, 'Seenotboje');
        ring(ev.x, ev.y, 12, 220, PALETTE.system, 620, 4);
        flash(PALETTE.system, 0.2, 240);
        shake(7);
        spawnParticles(ev.x, ev.y, 24, PALETTE.system, 2);
        spawnLabel(ev.x, ev.y - 34, 'BOJE GESICHERT · +1 AUSWURF', PALETTE.system);
        showBanner('BOJE GESICHERT', '+1 Neuauswurf · +25 % Rumpf', PALETTE.system, 2800);
        sfxEventComplete();
        sfxNova();
        vibrate([18, 30, 28]);
        state.activeEvent = null;
        return;
      }
    } else if (ev.holdMs > 0) {
      ev.holdMs = Math.max(0, ev.holdMs - dtMs * 0.35);
    }

    if (ev.leftMs <= 0) {
      showBanner('SEENOTBOJE VERLOREN', 'Signal abgerissen', PALETTE.chrome, 2200);
      state.activeEvent = null;
    }
    return;
  }

  if (ev.type === 'konvoi') {
    const alive = ev.ships.filter((s) => !s.dead);
    if (!alive.length) {
      const intercepted = ev.ships.filter((s) => !s.escaped).length;
      if (intercepted === ev.ships.length) {
        state.rerolls++;
        addScore(400 * state.difficultyMultiplier);
        showBanner('KONVOI AUFGEBRACHT', 'Alle 3 Frachter gestellt · +1 Neuauswurf', PALETTE.salvage, 3000);
        sfxEventComplete();
        vibrate([20, 30, 35]);
      } else if (intercepted > 0) {
        showBanner('KONVOI DURCHBROCHEN', `${intercepted}/3 Frachter gestellt`, PALETTE.chrome, 2400);
      } else {
        showBanner('KONVOI ENTKOMMEN', 'Keine Beute', PALETTE.chrome, 2200);
      }
      state.activeEvent = null;
      return;
    }
    if (ev.leftMs <= 0) state.activeEvent = null;
    return;
  }

  if (ev.type === 'boee') {
    if (ev.leftMs <= 0) {
      showBanner('STURMBÖE FLÄUT AB', 'Normale Radar-Fahrt', PALETTE.chrome, 2000);
      state.activeEvent = null;
    }
  }
}

export function drawEvents(ctx) {
  const ev = state.activeEvent;
  if (!ev) return;

  if (ev.type === 'boje') {
    const pct = Math.min(1, ev.holdMs / ev.needMs);
    const pulse = 0.55 + 0.45 * Math.sin(ev.phase * 2.2);

    ctx.save();
    // Außenring + Füllung bei Aufenthalt.
    ctx.fillStyle = PALETTE.system;
    ctx.globalAlpha = 0.05 + pct * 0.14;
    ctx.beginPath();
    ctx.arc(ev.x, ev.y, ev.radius, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = PALETTE.system;
    ctx.globalAlpha = 0.35 + pulse * 0.35;
    ctx.lineWidth = 1.6;
    ctx.setLineDash([6, 6]);
    ctx.beginPath();
    ctx.arc(ev.x, ev.y, ev.radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // Fortschrittsbogen.
    if (pct > 0) {
      ctx.globalAlpha = 0.95;
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(ev.x, ev.y, ev.radius + 4, -Math.PI / 2, -Math.PI / 2 + pct * Math.PI * 2);
      ctx.stroke();
    }

    // Bojen-Symbol + Restzeit.
    ctx.globalAlpha = 0.9;
    ctx.fillStyle = PALETTE.system;
    ctx.beginPath();
    ctx.arc(ev.x, ev.y, 4.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.font = `700 10px ${FONT_UI}`;
    ctx.textAlign = 'center';
    ctx.fillText(`BOJE ${Math.ceil(ev.leftMs / 1000)}s`, ev.x, ev.y - ev.radius - 8);
    ctx.restore();
    return;
  }

  if (ev.type === 'konvoi') {
    ctx.save();
    ctx.strokeStyle = PALETTE.salvage;
    ctx.globalAlpha = 0.16;
    ctx.lineWidth = 1.2;
    ctx.setLineDash([8, 8]);
    ctx.beginPath();
    ctx.moveTo(ev.start.x, ev.start.y);
    ctx.lineTo(ev.end.x, ev.end.y);
    ctx.stroke();
    ctx.restore();
  }
}
