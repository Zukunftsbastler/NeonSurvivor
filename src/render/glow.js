/**
 * Vorgerendertes Leuchten mit LRU-Cache und Größen-Deckel.
 *
 * Große Zonen-Halos (z. B. 190 px Schleppnetz-Nova) skalieren ein kompaktes
 * 48-px-Sprite statt riesige Offscreen-Canvases anzulegen. Bei vollem Cache
 * wird nur der älteste Eintrag verdrängt statt alles auf einmal zu leeren.
 */

const cache = new Map();
const MAX_ENTRIES = 160;
const MAX_SPRITE_RADIUS = 48;

function quantize(radius) {
  return Math.max(2, Math.min(MAX_SPRITE_RADIUS, Math.round(radius / 2) * 2));
}

export function getGlow(color, radius) {
  const r = quantize(radius);
  const key = `${color}|${r}`;

  const hit = cache.get(key);
  if (hit) {
    // LRU auffrischen.
    cache.delete(key);
    cache.set(key, hit);
    return hit;
  }

  const size = r * 4;
  const sprite = document.createElement('canvas');
  sprite.width = size;
  sprite.height = size;

  const g = sprite.getContext('2d');
  const half = size / 2;
  const grad = g.createRadialGradient(half, half, 0, half, half, half);

  grad.addColorStop(0.0, color);
  grad.addColorStop(0.22, color);
  grad.addColorStop(0.45, hexToRgba(color, 0.45));
  grad.addColorStop(1.0, hexToRgba(color, 0));

  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);

  if (cache.size >= MAX_ENTRIES) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(key, sprite);
  return sprite;
}

/** Zeichnet den Halo mittig um (x, y). Skaliert weich für sehr große Radien. */
export function drawGlow(ctx, color, radius, x, y, alpha = 1) {
  const sprite = getGlow(color, radius);
  const scaled = radius > MAX_SPRITE_RADIUS;
  const drawSize = scaled ? radius * 4 : sprite.width;
  const half = drawSize / 2;

  if (alpha !== 1) {
    const prev = ctx.globalAlpha;
    ctx.globalAlpha = prev * alpha;
    if (scaled) ctx.drawImage(sprite, x - half, y - half, drawSize, drawSize);
    else ctx.drawImage(sprite, x - half, y - half);
    ctx.globalAlpha = prev;
    return;
  }
  if (scaled) ctx.drawImage(sprite, x - half, y - half, drawSize, drawSize);
  else ctx.drawImage(sprite, x - half, y - half);
}

export function hexToRgba(hex, alpha) {
  let h = hex.replace('#', '');
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  const n = parseInt(h, 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

export function clearGlowCache() {
  cache.clear();
}
