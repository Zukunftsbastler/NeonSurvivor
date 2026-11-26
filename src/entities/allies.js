/**
 * Eigene Einheiten und Auslagen: Geleitboote, Bordflieger, Seeminen, Funkfeuer
 * sowie gegnerische Seeminen.
 */

import { world } from '../core/world.js';
import { clock } from '../core/clock.js';
import { PALETTE } from '../config/theme.js';
import { TAG } from '../config/tags.js';
import { drawGlow } from '../render/glow.js';
import { spawnParticles } from './fx.js';
import { dealDamage, areaDamage, nearestOther } from '../systems/damage.js';
import { systemPower } from '../systems/power.js';
import { sfxShoot, sfxDetonate } from '../audio/sfx.js';

/** Begleitboot: kreist um den Spieler und feuert selbständig. */
export class Escort {
  constructor(index, total) {
    this.index = index;
    this.total = total;
    this.angle = (index / Math.max(1, total)) * Math.PI * 2;
    this.radius = 66;
    this.x = 0;
    this.y = 0;
    this.lastShot = 0;
    this.dead = false;
  }

  update(dtMs, level) {
    const p = world.player;
    if (!p) return;

    const boosted = clock.now < (p.escortBoostUntil ?? 0);
    this.angle += (dtMs / 1000) * (boosted ? 1.55 : 1.25);
    this.radius = 60 + level * 5;
    this.x = p.x + Math.cos(this.angle) * this.radius;
    this.y = p.y + Math.sin(this.angle) * this.radius;

    const interval = (900 - level * 90) / (boosted ? 1.3 : 1);
    if (clock.now - this.lastShot < interval) return;

    const target = nearestOther(this.x, this.y, 340, null);
    if (!target) return;

    this.lastShot = clock.now;

    const bonus = boosted ? 1.45 : 1;
    dealDamage(target, systemPower(p, 0.35 + level * 0.24) * bonus,
      [TAG.GELEIT, TAG.IMPULS], boosted ? '#ff9e9e' : PALETTE.salvage, 'Geleitboot');
    spawnParticles(target.x, target.y, 2, PALETTE.salvage, 0.9);
    this.beamUntil = clock.now + 90;
    this.beamTo = { x: target.x, y: target.y };
    sfxShoot('dauerstrich');
  }

  draw(ctx) {
    const boosted = clock.now < (world.player?.escortBoostUntil ?? 0);
    const col = boosted ? '#ff9e9e' : PALETTE.salvage;

    if (this.beamUntil > clock.now && this.beamTo) {
      ctx.strokeStyle = col;
      ctx.globalAlpha = boosted ? 0.65 : 0.45;
      ctx.lineWidth = boosted ? 1.8 : 1.2;
      ctx.beginPath();
      ctx.moveTo(this.x, this.y);
      ctx.lineTo(this.beamTo.x, this.beamTo.y);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    drawGlow(ctx, col, boosted ? 16 : 13, this.x, this.y, boosted ? 0.95 : 0.75);
    ctx.save();
    ctx.translate(this.x, this.y);
    ctx.rotate(this.angle + Math.PI / 2);
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.moveTo(0, -6);
    ctx.lineTo(4, 5);
    ctx.lineTo(-4, 5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
}

/** Bordflieger: sucht sich ein Ziel, rammt es und zerlegt sich dabei. */
export class Drone {
  constructor(x, y, damage) {
    this.x = x;
    this.y = y;
    this.vx = (Math.random() - 0.5) * 4;
    this.vy = (Math.random() - 0.5) * 4;
    this.damage = damage;
    this.life = 9000;
    this.dead = false;
    this.target = null;
  }

  update(dtMs, ts) {
    this.life -= dtMs;
    if (this.life <= 0) {
      this.dead = true;
      return;
    }

    if (!this.target || this.target.dead) this.target = nearestOther(this.x, this.y, 520, null);

    const boosted = clock.now < (world.player?.escortBoostUntil ?? 0);

    if (this.target) {
      const dx = this.target.x - this.x;
      const dy = this.target.y - this.y;
      const d = Math.hypot(dx, dy) || 1;
      this.vx += (dx / d) * (boosted ? 0.7 : 0.55) * ts;
      this.vy += (dy / d) * (boosted ? 0.7 : 0.55) * ts;

      const speed = Math.hypot(this.vx, this.vy);
      const cap = boosted ? 9 : 7.5;
      if (speed > cap) {
        this.vx = (this.vx / speed) * cap;
        this.vy = (this.vy / speed) * cap;
      }

      if (d < this.target.radius + 7) {
        const dmg = this.damage * (boosted ? 1.45 : 1);
        dealDamage(this.target, dmg, [TAG.GELEIT, TAG.IMPULS], boosted ? '#ff9e9e' : PALETTE.salvage, 'Bordflieger');
        spawnParticles(this.x, this.y, 6, PALETTE.salvage, 1.4);
        this.dead = true;
        return;
      }
    }

    this.x += this.vx * ts;
    this.y += this.vy * ts;
  }

  draw(ctx) {
    const boosted = clock.now < (world.player?.escortBoostUntil ?? 0);
    const col = boosted ? '#ff9e9e' : PALETTE.salvage;
    drawGlow(ctx, col, 9, this.x, this.y, boosted ? 0.9 : 0.7);
    ctx.save();
    ctx.translate(this.x, this.y);
    ctx.rotate(Math.atan2(this.vy, this.vx));
    ctx.strokeStyle = col;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(5, 0);
    ctx.lineTo(-4, 3);
    ctx.moveTo(5, 0);
    ctx.lineTo(-4, -3);
    ctx.stroke();
    ctx.restore();
  }
}

/** Eigene Seemine: scharf nach kurzer Verzögerung, zündet bei Annäherung. */
export class Mine {
  constructor(x, y, damage) {
    this.x = x;
    this.y = y;
    this.damage = damage;
    this.armIn = 700;
    this.life = 14000;
    this.dead = false;
    this.phase = Math.random() * Math.PI * 2;
  }

  update(dtMs) {
    this.armIn -= dtMs;
    this.life -= dtMs;
    this.phase += dtMs / 260;

    if (this.life <= 0) {
      this.dead = true;
      return;
    }
    if (this.armIn > 0) return;

    const near = nearestOther(this.x, this.y, 34, null);
    if (near) this.detonate();
  }

  detonate() {
    if (this.dead) return;
    this.dead = true;
    areaDamage(this.x, this.y, this.damage, 84, [TAG.DRUCKWELLE, TAG.ZONE], PALETTE.contact, null, 'Seemine');
    spawnParticles(this.x, this.y, 10, PALETTE.contact, 1.6);
    sfxDetonate();
  }

  draw(ctx) {
    const armed = this.armIn <= 0;
    const pulse = armed ? 0.6 + Math.sin(this.phase) * 0.4 : 0.25;
    drawGlow(ctx, PALETTE.contact, 14, this.x, this.y, pulse * 0.7);

    ctx.strokeStyle = PALETTE.contact;
    ctx.globalAlpha = armed ? 0.9 : 0.4;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(this.x, this.y, 6, 0, Math.PI * 2);
    ctx.stroke();

    for (let i = 0; i < 4; i++) {
      const a = this.phase * 0.2 + (i / 4) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(this.x + Math.cos(a) * 6, this.y + Math.sin(a) * 6);
      ctx.lineTo(this.x + Math.cos(a) * 10, this.y + Math.sin(a) * 10);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }
}

/** Gegnerische Seemine: wird jeden Frame geprüft und zeigt ihren wahren Auslöseradius. */
export class EnemyMine {
  constructor(x, y, triggerRadius, damage) {
    this.x = x;
    this.y = y;
    this.radius = triggerRadius;
    this.damage = damage;
    this.armIn = 550;
    this.life = 5500;
    this.dead = false;
    this.phase = Math.random() * Math.PI * 2;
  }

  update(dtMs, player) {
    this.armIn -= dtMs;
    this.life -= dtMs;
    this.phase += dtMs / 210;
    if (this.life <= 0) {
      this.dead = true;
      return;
    }
    if (this.armIn > 0 || !player || player.invulnerable) return;

    const dx = player.x - this.x;
    const dy = player.y - this.y;
    const hitR = this.radius + player.radius * 0.6;
    if (dx * dx + dy * dy <= hitR * hitR) {
      this.dead = true;
      player.takeDamage(this.damage, 'Seemine (Kontakt)');
      spawnParticles(this.x, this.y, 12, PALETTE.alarm, 1.7);
      sfxDetonate();
    }
  }

  draw(ctx) {
    const armed = this.armIn <= 0;
    const blink = armed ? 0.55 + 0.45 * Math.sin(this.phase * 1.4) : 0.25;
    const fade = Math.min(1, this.life / 800);

    // Wahrer Auslöseradius als feiner gestrichelter Warnkreis.
    ctx.save();
    ctx.strokeStyle = PALETTE.alarm;
    ctx.globalAlpha = (armed ? 0.28 : 0.14) * fade;
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.arc(this.x, this.y, this.radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    drawGlow(ctx, PALETTE.alarm, 12, this.x, this.y, blink * 0.65 * fade);

    ctx.globalAlpha = (armed ? 0.9 : 0.45) * fade;
    ctx.fillStyle = PALETTE.alarm;
    ctx.beginPath();
    ctx.arc(this.x, this.y, 4.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.lineWidth = 1.4;
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + this.phase * 0.15;
      ctx.beginPath();
      ctx.moveTo(this.x + Math.cos(a) * 4.5, this.y + Math.sin(a) * 4.5);
      ctx.lineTo(this.x + Math.cos(a) * 9, this.y + Math.sin(a) * 9);
      ctx.stroke();
    }
    ctx.restore();
  }
}

/** Funkfeuer: bindet Kontakte an sich, statt sie auf den Spieler zu lassen. */
export class Beacon {
  constructor(x, y, lifeMs, radius = 260) {
    this.x = x;
    this.y = y;
    this.life = lifeMs;
    this.maxLife = lifeMs;
    this.radius = radius;
    this.dead = false;
    this.phase = 0;
  }

  update(dtMs) {
    this.life -= dtMs;
    this.phase += dtMs / 400;
    if (this.life <= 0) this.dead = true;
  }

  draw(ctx) {
    const t = this.life / this.maxLife;
    drawGlow(ctx, PALETTE.system, 18, this.x, this.y, 0.7 * t + 0.2);

    ctx.strokeStyle = PALETTE.system;
    ctx.globalAlpha = 0.35 * t;
    ctx.lineWidth = 1;
    for (let i = 0; i < 2; i++) {
      const r = ((this.phase + i * 0.5) % 1) * this.radius;
      ctx.beginPath();
      ctx.arc(this.x, this.y, r, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.globalAlpha = 0.9 * t;
    ctx.fillStyle = PALETTE.system;
    ctx.beginPath();
    ctx.arc(this.x, this.y, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }
}
