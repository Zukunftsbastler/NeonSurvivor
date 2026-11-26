/**
 * Zeichenpfad mit gecachtem Radar-Hintergrund, Vignette-Cache,
 * allokationsfreiem Sichtbudget und Startscreen-Radar.
 */

import { world } from '../core/world.js';
import { state } from '../core/state.js';
import { PALETTE, SWEEP_PERIOD_MS, FONT_UI } from '../config/theme.js';
import { hexToRgba, clearGlowCache } from './glow.js';
import { drawParticles, drawPopups, drawSparks } from '../entities/fx.js';
import { pushCamera, popCamera, drawRings, drawFlashes } from './juice.js';
import { drawLoadout } from '../systems/loadout.js';
import { drawEvents } from '../systems/events.js';
import { TRAIT_DRAW_BUDGET } from '../config/enemies.js';

let sweepAngle = 0;

/** Gecachtes statisches Radar-Raster + Vignette (nur bei Resize / Palettenwechsel neu). */
let bgCache = null;
let bgCacheW = 0;
let bgCacheH = 0;
let vignetteCache = null;

/** Dezente Demo-Kontakte für den belebten Startbildschirm. */
const AMBIENT_BLIPS = [
  { angle: 0.7, dist: 0.28 },
  { angle: 2.3, dist: 0.36 },
  { angle: 4.1, dist: 0.22 },
  { angle: 5.4, dist: 0.41 },
];

export function resetSweep() {
  sweepAngle = 0;
}

export function invalidateRenderCaches() {
  bgCache = null;
  vignetteCache = null;
  clearGlowCache();
}

export function updateSweep(dtMs) {
  const previous = sweepAngle;
  const period = state.activeEvent?.type === 'boee' ? SWEEP_PERIOD_MS * 0.5 : SWEEP_PERIOD_MS;
  sweepAngle = (sweepAngle + (dtMs / period) * Math.PI * 2) % (Math.PI * 2);
  const wrapped = sweepAngle < previous;

  const cx = world.width / 2;
  const cy = world.height / 2;
  const decay = dtMs / 900;

  for (const e of world.enemies) {
    const a = Math.atan2(e.y - cy, e.x - cx);
    const diff = Math.abs(((a - sweepAngle + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
    if (diff < 0.28) e.paint = 1;
    else e.paint = Math.max(0, e.paint - decay);
  }

  return wrapped;
}

function ensureBackgroundCache(w, h) {
  if (bgCache && bgCacheW === w && bgCacheH === h) return bgCache;

  bgCacheW = w;
  bgCacheH = h;
  const c = document.createElement('canvas');
  c.width = Math.max(1, w);
  c.height = Math.max(1, h);
  const g = c.getContext('2d', { alpha: false });

  g.fillStyle = PALETTE.screen;
  g.fillRect(0, 0, w, h);

  const cx = w / 2;
  const cy = h / 2;
  const maxR = Math.hypot(w, h) / 2;

  const step = 62;
  g.lineWidth = 1;
  for (let i = 1, r = step; r < maxR; i++, r += step) {
    g.strokeStyle = i % 4 === 0 ? PALETTE.gridMajor : PALETTE.grid;
    g.beginPath();
    g.arc(cx, cy, r, 0, Math.PI * 2);
    g.stroke();
  }

  g.strokeStyle = PALETTE.grid;
  g.beginPath();
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    g.moveTo(cx, cy);
    g.lineTo(cx + Math.cos(a) * maxR, cy + Math.sin(a) * maxR);
  }
  g.stroke();

  bgCache = c;
  return bgCache;
}

function ensureVignetteCache(w, h) {
  if (vignetteCache && vignetteCache.width === w && vignetteCache.height === h) return vignetteCache;

  const c = document.createElement('canvas');
  c.width = Math.max(1, w);
  c.height = Math.max(1, h);
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(
    w / 2, h / 2, Math.min(w, h) * 0.32,
    w / 2, h / 2, Math.max(w, h) * 0.72,
  );
  grad.addColorStop(0, hexToRgba(PALETTE.alarm, 0));
  grad.addColorStop(1, hexToRgba(PALETTE.alarm, 1));
  g.fillStyle = grad;
  g.fillRect(0, 0, w, h);

  vignetteCache = c;
  return vignetteCache;
}

function drawBackground(ctx) {
  const { width: w, height: h } = world;
  const cached = ensureBackgroundCache(w, h);
  ctx.drawImage(cached, 0, 0, w, h);

  const cx = w / 2;
  const cy = h / 2;
  const maxR = Math.hypot(w, h) / 2;
  const trail = 0.55;

  const grad = ctx.createConicGradient?.(sweepAngle - trail, cx, cy);
  if (grad) {
    grad.addColorStop(0, hexToRgba(PALETTE.system, 0));
    grad.addColorStop(trail / (Math.PI * 2), hexToRgba(PALETTE.system, 0.14));
    grad.addColorStop(trail / (Math.PI * 2) + 0.001, hexToRgba(PALETTE.system, 0));
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
  } else {
    // Fallback für ältere WebViews ohne createConicGradient.
    for (let i = 0; i < 3; i++) {
      const frac = (i + 1) / 3;
      ctx.fillStyle = hexToRgba(PALETTE.system, 0.045 * frac);
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, maxR, sweepAngle - trail * (1 - i / 3), sweepAngle);
      ctx.closePath();
      ctx.fill();
    }
  }

  ctx.strokeStyle = hexToRgba(PALETTE.system, 0.35);
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx + Math.cos(sweepAngle) * maxR, cy + Math.sin(sweepAngle) * maxR);
  ctx.stroke();
}

/** Langsamer, belebter Radarschirm hinter dem Startbildschirm. */
export function renderStartScreen(dtMs) {
  const { ctx, width: w, height: h } = world;
  if (!ctx || !w || !h) return;

  sweepAngle = (sweepAngle + (dtMs / (SWEEP_PERIOD_MS * 1.4)) * Math.PI * 2) % (Math.PI * 2);
  drawBackground(ctx);

  const cx = w / 2;
  const cy = h / 2;
  const span = Math.min(w, h);

  for (const b of AMBIENT_BLIPS) {
    const diff = ((sweepAngle - b.angle) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2);
    const glow = Math.max(0.08, 1 - diff / 2.2);
    const x = cx + Math.cos(b.angle) * span * b.dist;
    const y = cy + Math.sin(b.angle) * span * b.dist;
    ctx.fillStyle = hexToRgba(PALETTE.contact, glow * 0.55);
    ctx.beginPath();
    ctx.arc(x, y, 3.5, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** Roter Randpuls, wenn der Rumpf kritisch steht. */
function drawDamageVignette(ctx, player) {
  const ratio = player.hp / player.maxHp;
  if (ratio > 0.35) return;

  const intensity = (1 - ratio / 0.35) * (0.35 + 0.15 * Math.sin(performance.now() / 220));
  const { width: w, height: h } = world;
  const vig = ensureVignetteCache(w, h);
  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(0.6, intensity));
  ctx.drawImage(vig, 0, 0, w, h);
  ctx.restore();
}

/** Rand-Peilpfeile für Bosse, Leitschiffe oder aufladende Rammer außerhalb des Blickfelds. */
function drawEdgeIndicators(ctx) {
  const { width: w, height: h } = world;
  const margin = 16;

  for (const e of world.enemies) {
    if (e.dead) continue;
    if (!e.isBoss && !e.isElite && e.chargeState !== 'laden') continue;
    if (e.x >= 0 && e.x <= w && e.y >= 0 && e.y <= h) continue;

    const cx = w / 2;
    const cy = h / 2;
    const angle = Math.atan2(e.y - cy, e.x - cx);
    const x = Math.max(margin, Math.min(w - margin, e.x));
    const y = Math.max(margin + 46, Math.min(h - margin, e.y));

    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.fillStyle = PALETTE.alarm;
    ctx.globalAlpha = 0.85;
    const s = e.isBoss ? 9 : 6;
    ctx.beginPath();
    ctx.moveTo(s, 0);
    ctx.lineTo(-s * 0.7, s * 0.65);
    ctx.lineTo(-s * 0.7, -s * 0.65);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
}

function drawBanner(ctx) {
  const b = state.banner;
  if (!b) return;
  const left = b.until - performance.now();
  if (left <= 0) {
    state.banner = null;
    return;
  }

  const alpha = Math.min(1, left / 450);
  const { width: w } = world;
  const y = state.boss ? 114 : 96;

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.textAlign = 'center';
  ctx.font = `700 12px ${FONT_UI}`;
  ctx.fillStyle = b.color ?? PALETTE.system;
  ctx.fillText(b.title, w / 2, y);

  if (b.detail) {
    ctx.font = `500 10px ${FONT_UI}`;
    ctx.fillStyle = PALETTE.salvage;
    ctx.fillText(b.detail, w / 2, y + 15);
  }
  ctx.restore();
}

export function render() {
  const { ctx, player } = world;
  if (!ctx) return;

  drawBackground(ctx);

  pushCamera(ctx);

  drawEvents(ctx);
  for (const z of world.zones) z.draw(ctx);
  drawParticles(ctx);
  for (const o of world.orbs) o.draw(ctx);

  // Allokationsfreies Sichtbudget: bei vielen Kontakten tragen nur nahe Ziele
  // (≤ 360 px) sowie Bosse/Elites/Konvoi ihre Merkmale.
  const sparse = world.enemies.length <= TRAIT_DRAW_BUDGET;
  const nearR2 = 360 * 360;
  for (const e of world.enemies) {
    if (sparse || !player || e.isBoss || e.isElite || e.isConvoy) {
      e.draw(ctx, true);
    } else {
      const dx = e.x - player.x;
      const dy = e.y - player.y;
      e.draw(ctx, dx * dx + dy * dy <= nearR2);
    }
  }

  drawLoadout(ctx);
  for (const b of world.enemyBullets) b.draw(ctx);
  for (const b of world.bullets) b.draw(ctx);

  if (player && player.hp > 0) player.draw(ctx);

  drawRings(ctx);
  drawPopups(ctx);

  popCamera(ctx);

  drawEdgeIndicators(ctx);
  drawSparks(ctx);
  if (player && player.hp > 0) drawDamageVignette(ctx, player);
  drawFlashes(ctx);

  if (state.combo > 1.4) drawCombo(ctx);
  drawBanner(ctx);
}

function drawCombo(ctx) {
  const { width: w } = world;
  ctx.save();
  ctx.textAlign = 'center';
  const y = state.boss ? 94 : 80;
  const strength = Math.min(1, (state.combo - 1) / 3);
  ctx.font = `700 ${13 + strength * 5}px ${FONT_UI}`;
  ctx.fillStyle = hexToRgba(PALETTE.salvage, 0.35 + strength * 0.65);
  ctx.fillText(`FOLGE ×${state.combo.toFixed(1)}`, w / 2, y);
  ctx.restore();
}
