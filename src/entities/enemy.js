import { world } from '../core/world.js';
import { clock } from '../core/clock.js';
import { state, addScore } from '../core/state.js';
import { PALETTE, SWEEP_MIN_ALPHA } from '../config/theme.js';
import { drawGlow } from '../render/glow.js';
import { spawnParticles, spawnDamageNumber, spawnLabel } from './fx.js';
import { Orb, spawnZone } from './orb.js';
import { EnemyBullet } from './bullet.js';
import { EnemyMine } from './allies.js';
import { hitStop, shake, ring, flash } from '../render/juice.js';
import { sfxKill, sfxKillElite, sfxComboStep } from '../audio/sfx.js';
import { vibrate } from '../core/settings.js';
import { enemyGrid } from '../systems/spatial.js';
import { resolveCorrosionTick } from '../systems/combat.js';
import { noteDealt, noteKill } from '../systems/ledger.js';
import {
  ENEMY_TYPES, BEHAVIOR, SHAPE, TRAITS, TRAIT_LIST, traitCountFor,
  ELITE_CHANCE, ELITE_HP_MULT, ELITE_SIZE_MULT, ELITE_XP_MULT, ELITE_TRAIT_MINUTE,
  enemySpeedFactor, CONTACT_COOLDOWN_FRAMES, CONTACT_KNOCKBACK,
  RANK_INTERVAL_S, MAX_RANK, rankSpeedMult, rankDamageMult, rankArmor,
  rankFireMult, rankXpMult, MAX_ENEMY_SHOTS,
} from '../config/enemies.js';
import { VEREISUNG_SLOW, KORROSION_TICK_FRAMES } from '../config/weapons.js';

const nearbyBuf = [];
let onBossDefeated = null;

export function setBossDefeatedHandler(fn) {
  onBossDefeated = fn;
}

/** Sublineare Schadensskalierung: verhindert frustrierende Spätspiel-One-Shots. */
function enemyDamageScale(mult) {
  return Math.pow(Math.max(1, mult), 0.72);
}

export class Enemy {
  constructor(typeId, spawnAt = null, generation = 0, customDef = null) {
    const def = customDef ?? ENEMY_TYPES[typeId] ?? ENEMY_TYPES.kontakt;
    this.def = def;
    this.type = def.id;
    this.behavior = def.behavior;
    this.shape = def.shape;
    this.generation = generation;
    this.isBoss = def.behavior === BEHAVIOR.BOSS;
    this.isConvoy = false;
    this.convoyTarget = null;
    this.enteredScreen = false;

    if (spawnAt) {
      this.x = spawnAt.x;
      this.y = spawnAt.y;
    } else {
      const edge = Math.floor(Math.random() * 4);
      const m = this.isBoss ? 48 : 34;
      if (edge === 0) { this.x = Math.random() * world.width; this.y = -m; }
      else if (edge === 1) { this.x = world.width + m; this.y = Math.random() * world.height; }
      else if (edge === 2) { this.x = Math.random() * world.width; this.y = world.height + m; }
      else { this.x = -m; this.y = Math.random() * world.height; }
    }

    const mult = state.difficultyMultiplier;
    const minutes = state.elapsedTime / 60;
    const genScale = Math.pow(0.55, generation);
    const dmgScale = enemyDamageScale(mult);

    this.maxHp = def.hp * (this.isBoss ? Math.pow(mult, 0.85) : mult) * genScale;
    this.hp = this.maxHp;
    this.baseSpeed = def.speed * enemySpeedFactor(mult);
    this.damage = def.damage * dmgScale;
    this.xpValue = this.isBoss
      ? Math.floor(90 * mult)
      : Math.floor(10 * mult * genScale);
    this.radius = this.isBoss
      ? def.size
      : def.size * Math.min(1.5, 1 + (mult - 1) * 0.08) * Math.pow(0.7, generation);

    this.isElite = !this.isBoss && generation === 0 && Math.random() < ELITE_CHANCE;
    if (this.isElite) {
      this.hp *= ELITE_HP_MULT;
      this.maxHp *= ELITE_HP_MULT;
      this.radius *= ELITE_SIZE_MULT;
      this.xpValue = Math.floor(this.xpValue * ELITE_XP_MULT);
    }

    this.traits = [];
    if (!this.isBoss && generation === 0 && (!this.isElite || minutes >= ELITE_TRAIT_MINUTE)) {
      this.assignTraits(minutes);
    }

    this.dead = false;
    this.freezeTimer = 0;
    this.corrosionTimer = 0;
    this.corrosionTick = 0;
    this.corrosionDamage = 0;
    this.contactCd = 0;

    this.ageS = 0;
    this.rank = 0;

    this.phase = Math.random() * Math.PI * 2;
    this.orbitDir = Math.random() < 0.5 ? 1 : -1;
    this.orbitRadius = def.orbitRadius ?? 0;
    this.lastShotAt = clock.now + (this.isBoss ? 1400 : Math.random() * 1200);
    this.lastActionAt = clock.now + (this.isBoss ? 4000 : Math.random() * 900);
    this.bossStep = 0;
    this.spin = 0;
    this.heading = 0;
    this.paint = 1;
    this.dragged = 0;
    this.revealed = 0;
    this.partner = null;
    this.chargeState = 'ruhe';
    // Verzögerter Start verhindert, dass Rammer außerhalb des Bildschirms aufladen.
    this.chargeUntil = clock.now + 1300;
    this.chargeVector = null;
    this.phased = false;
    /** Für visuelle Heillinien des Bergungsschiffs. */
    this.mendLinks = [];
  }

  assignTraits(minutes) {
    const want = traitCountFor(minutes);
    if (!want) return;

    const pool = TRAIT_LIST.filter((t) => minutes >= t.minute);
    if (!pool.length) return;

    let total = 0;
    for (const t of pool) total += t.weight;

    for (let i = 0; i < want; i++) {
      let roll = Math.random() * total;
      for (const t of pool) {
        roll -= t.weight;
        if (roll <= 0) {
          if (!this.traits.includes(t)) this.traits.push(t);
          break;
        }
      }
    }

    for (const t of this.traits) {
      if (t.speedMult) this.baseSpeed *= t.speedMult;
    }
  }

  hasTrait(id) {
    return this.traits.some((t) => t.id === id);
  }

  get frozen() {
    return this.freezeTimer > 0;
  }

  isOnScreen(pad = 12) {
    return (
      this.x >= pad &&
      this.x <= world.width - pad &&
      this.y >= pad &&
      this.y <= world.height - pad
    );
  }

  /** Hält Standoff-Gegner und Bosse im sichtbaren Spielfeld (wichtig auf Smartphones). */
  clampInsideViewport(pad = 22) {
    if (!this.enteredScreen) {
      if (this.isOnScreen(pad)) this.enteredScreen = true;
      return;
    }
    this.x = Math.max(pad, Math.min(world.width - pad, this.x));
    this.y = Math.max(pad, Math.min(world.height - pad, this.y));
  }

  resistance(tags) {
    if (this.phased) return 0.15;

    let factor = 1 - rankArmor(this.rank);
    for (const t of this.traits) {
      if (t.resist) factor *= t.resist(tags, this);
    }
    return Math.max(0.25, factor);
  }

  /** Zielpunkt: nächstgelegenes Funkfeuer schlägt den Spieler, Nebelwand streut. */
  targetPoint() {
    const p = world.player;
    if (world.beacons.length) {
      let best = null;
      let bestD = Infinity;
      for (const b of world.beacons) {
        if (b.dead) continue;
        const d = Math.hypot(b.x - this.x, b.y - this.y);
        if (d < b.radius && d < bestD) {
          bestD = d;
          best = b;
        }
      }
      if (best) return best;
    }
    if (clock.now < world.smokeUntil) {
      return { x: p.x + Math.cos(this.phase) * 220, y: p.y + Math.sin(this.phase) * 220 };
    }
    return p;
  }

  update(ts, dtMs) {
    const p = world.player;
    if (!p) return;

    if (!this.isBoss && !this.isConvoy) {
      this.ageS += dtMs / 1000;
      const wantRank = Math.min(MAX_RANK, Math.floor(this.ageS / RANK_INTERVAL_S));
      if (wantRank > this.rank) this.promote(wantRank);
    }

    let speed = this.baseSpeed * state.mods.enemySpeed * rankSpeedMult(this.rank);

    if (this.freezeTimer > 0) {
      this.freezeTimer -= ts;
      speed *= this.isBoss ? 0.7 : VEREISUNG_SLOW;
      if (Math.random() < 0.06) spawnParticles(this.x, this.y, 1, '#9fe8ff', 0.4);
    }
    if (this.dragged > 0) {
      this.dragged -= ts;
      speed *= this.isBoss ? 0.78 : 0.55;
    }
    if (this.revealed > 0) this.revealed -= ts;

    if (this.corrosionTimer > 0) {
      this.corrosionTimer -= ts;
      this.corrosionTick += ts;
      if (this.corrosionTick >= KORROSION_TICK_FRAMES) {
        this.corrosionTick = 0;
        resolveCorrosionTick(this);
        if (this.dead) return;
      }
    }

    this.spin += ts * 0.06;
    this.phase += ts * 0.04;
    if (this.mendLinks.length) this.mendLinks.length = 0;

    this.runBehavior(this.targetPoint(), speed, ts, dtMs);

    if (this.hasTrait('magnetisch')) this.pullPlayer(p, dtMs);

    if (this.contactCd > 0) this.contactCd -= ts;
    this.checkContact(p);
  }

  promote(rank) {
    const before = rankXpMult(this.rank);
    this.rank = rank;
    this.xpValue = Math.max(1, Math.floor((this.xpValue * rankXpMult(rank)) / before));
    spawnParticles(this.x, this.y, 3, PALETTE.contact, 0.8);
  }

  runBehavior(target, speed, ts, dtMs) {
    switch (this.behavior) {
      case BEHAVIOR.BOSS:
        this.runBoss(target, speed, ts);
        break;
      case BEHAVIOR.KONVOI:
        this.runConvoy(speed, ts);
        break;
      case BEHAVIOR.SCHUETZE:
        this.moveStandoff(target, speed, ts, this.def.standoff);
        this.tryShoot(target);
        break;
      case BEHAVIOR.KREISER:
        this.moveOrbit(target, speed, ts, dtMs);
        break;
      case BEHAVIOR.FELD:
        this.moveChase(target, speed * 0.85, ts);
        this.applyField();
        break;
      case BEHAVIOR.LEGER:
        this.moveStandoff(target, speed, ts, this.def.standoff);
        this.tryLayMine();
        break;
      case BEHAVIOR.TRAEGER:
        this.moveStandoff(target, speed, ts, this.def.standoff);
        this.tryLaunch();
        break;
      case BEHAVIOR.RAMMER:
        this.runCharge(target, speed, ts);
        break;
      case BEHAVIOR.STOERER:
        this.moveChase(target, speed, ts);
        this.applyJam();
        break;
      case BEHAVIOR.SANITAETER:
        this.moveStandoff(target, speed, ts, 300);
        this.mendNearby(dtMs);
        break;
      case BEHAVIOR.GEIST:
        this.movePhase(target, speed, ts);
        break;
      default:
        this.moveChase(target, speed, ts);
    }
  }

  // --- Bewegungsmuster ----------------------------------------------------

  runConvoy(speed, ts) {
    if (!this.convoyTarget) {
      this.dead = true;
      return;
    }
    const dx = this.convoyTarget.x - this.x;
    const dy = this.convoyTarget.y - this.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 18) {
      // Unabgefangen entkommen — kein Tod mit Beute, einfach weg.
      this.escaped = true;
      this.dead = true;
      return;
    }
    this.heading = Math.atan2(dy, dx);
    this.x += (dx / dist) * speed * ts;
    this.y += (dy / dist) * speed * ts;
  }

  runBoss(target, speed, ts) {
    const want = Math.min(230, Math.min(world.width, world.height) * 0.38);
    this.moveStandoff(target, speed, ts, want);
    this.clampInsideViewport(this.radius + 14);

    const now = clock.now;
    const d = this.def;
    const dmgScale = enemyDamageScale(state.difficultyMultiplier);

    // Wechsel zwischen Fächer-Salve und gezieltem Dreifachstoß.
    if (now - this.lastShotAt >= d.fireIntervalMs) {
      this.lastShotAt = now;
      this.bossStep++;

      const base = Math.atan2(target.y - this.y, target.x - this.x);
      const shotDmg = d.shotDamage * dmgScale;

      if (this.bossStep % 2 === 1) {
        const n = d.radialCount;
        const twist = (this.bossStep * 0.35) % (Math.PI * 2);
        for (let i = 0; i < n; i++) {
          if (world.enemyBullets.length >= MAX_ENEMY_SHOTS + 16) break;
          const a = twist + (i / n) * Math.PI * 2;
          world.enemyBullets.push(new EnemyBullet(this.x, this.y, a, d.shotSpeed, shotDmg));
        }
      } else {
        for (let i = -2; i <= 2; i++) {
          if (world.enemyBullets.length >= MAX_ENEMY_SHOTS + 16) break;
          world.enemyBullets.push(
            new EnemyBullet(this.x, this.y, base + i * 0.14, d.shotSpeed * 1.15, shotDmg),
          );
        }
      }
    }

    // Eskorte & Minen in größeren Abständen.
    if (now - this.lastActionAt >= d.escortIntervalMs) {
      this.lastActionAt = now;
      if (world.enemies.length < 95) {
        for (let i = 0; i < d.escortCount; i++) {
          const a = Math.random() * Math.PI * 2;
          world.enemies.push(
            new Enemy(d.escortType, {
              x: this.x + Math.cos(a) * (this.radius + 16),
              y: this.y + Math.sin(a) * (this.radius + 16),
            }, 1),
          );
        }
      }
      if (d.dropsMines && world.enemyMines.length < 18) {
        for (let i = 0; i < 2; i++) {
          const a = Math.random() * Math.PI * 2;
          world.enemyMines.push(
            new EnemyMine(this.x + Math.cos(a) * 48, this.y + Math.sin(a) * 48, 34, 16 * dmgScale),
          );
        }
      }
    }
  }

  moveChase(target, speed, ts) {
    const angle = Math.atan2(target.y - this.y, target.x - this.x);
    this.heading = angle;

    const wobble = this.hasTrait('flink') ? Math.sin(this.phase * 3) * 0.5 : 0;
    this.x += Math.cos(angle + wobble) * speed * ts;
    this.y += Math.sin(angle + wobble) * speed * ts;
  }

  moveStandoff(target, speed, ts, want) {
    // Abstand auf kleinen Smartphone-Bildschirmen sanft begrenzen.
    const maxWant = Math.min(want, Math.min(world.width, world.height) * 0.44);
    const dx = target.x - this.x;
    const dy = target.y - this.y;
    const dist = Math.hypot(dx, dy) || 1;
    this.heading = Math.atan2(dy, dx);

    let dir = 0;
    if (dist > maxWant + 28) dir = 1;
    else if (dist < maxWant - 28) dir = -1;

    this.x += (dx / dist) * speed * dir * ts;
    this.y += (dy / dist) * speed * dir * ts;
    this.x += (-dy / dist) * speed * 0.35 * this.orbitDir * ts;
    this.y += (dx / dist) * speed * 0.35 * this.orbitDir * ts;
    this.clampInsideViewport(18);
  }

  moveOrbit(target, speed, ts, dtMs) {
    this.orbitRadius = Math.max(38, this.orbitRadius - (this.def.closeRate * dtMs) / 1000);

    const dx = this.x - target.x;
    const dy = this.y - target.y;
    const dist = Math.hypot(dx, dy) || 1;
    const angle = Math.atan2(dy, dx) + ((speed * this.orbitDir) / Math.max(60, dist)) * ts;

    const wantX = target.x + Math.cos(angle) * this.orbitRadius;
    const wantY = target.y + Math.sin(angle) * this.orbitRadius;
    const toX = wantX - this.x;
    const toY = wantY - this.y;
    const toLen = Math.hypot(toX, toY);
    const step = speed * 1.35 * ts;

    if (toLen <= step) {
      this.x = wantX;
      this.y = wantY;
    } else {
      this.x += (toX / toLen) * step;
      this.y += (toY / toLen) * step;
    }
    this.heading = Math.atan2(toY, toX);
  }

  /** Rammer: lädt erst im sichtbaren Bereich auf, stürmt, erholt sich. */
  runCharge(target, speed, ts) {
    const d = this.def;

    if (this.chargeState === 'ruhe') {
      this.moveChase(target, speed * 0.75, ts);
      if (clock.now > this.chargeUntil && this.isOnScreen(20)) {
        this.chargeState = 'laden';
        this.chargeUntil = clock.now + d.windupMs;
      }
      return;
    }

    if (this.chargeState === 'laden') {
      this.heading = Math.atan2(target.y - this.y, target.x - this.x);
      if (clock.now > this.chargeUntil) {
        this.chargeState = 'sturm';
        this.chargeUntil = clock.now + d.chargeMs;
        this.chargeVector = { x: Math.cos(this.heading), y: Math.sin(this.heading) };
      }
      return;
    }

    this.x += this.chargeVector.x * d.chargeSpeed * ts;
    this.y += this.chargeVector.y * d.chargeSpeed * ts;
    if (Math.random() < 0.4) spawnParticles(this.x, this.y, 1, PALETTE.alarm, 0.6);
    if (clock.now > this.chargeUntil) {
      this.chargeState = 'ruhe';
      this.chargeUntil = clock.now + d.restMs;
    }
  }

  movePhase(target, speed, ts) {
    const d = this.def;
    const cycle = d.phaseMs + d.solidMs;
    this.phased = (clock.now + this.lastActionAt) % cycle > d.solidMs;
    this.moveChase(target, speed * (this.phased ? 1.25 : 1), ts);
  }

  applyField() {
    const p = world.player;
    if (Math.hypot(p.x - this.x, p.y - this.y) < this.def.fieldRadius) {
      p.slowFactor = Math.min(p.slowFactor, this.def.fieldSlow);
    }
  }

  applyJam() {
    const p = world.player;
    if (Math.hypot(p.x - this.x, p.y - this.y) < this.def.jamRadius) world.jammed = 3;
  }

  pullPlayer(p, dtMs) {
    const dx = this.x - p.x;
    const dy = this.y - p.y;
    const d = Math.hypot(dx, dy) || 1;
    if (d > 260 || d < this.radius + p.radius) return;
    const f = (TRAITS.magnetisch.pull * dtMs) / 1000;
    p.x += (dx / d) * f;
    p.y += (dy / d) * f;
    p.clampToBounds();
  }

  mendNearby(dtMs) {
    const rate = this.def.mendPerSecond * (dtMs / 1000);
    const r = this.def.mendRadius;
    const r2 = r * r;
    const list = enemyGrid.query(this.x, this.y, r, nearbyBuf);
    for (const e of list) {
      if (e === this || e.dead || e.hp >= e.maxHp) continue;
      const dx = e.x - this.x;
      const dy = e.y - this.y;
      if (dx * dx + dy * dy > r2) continue;
      e.hp = Math.min(e.maxHp, e.hp + e.maxHp * rate);
      if (this.mendLinks.length < 4) this.mendLinks.push(e);
    }
  }

  tryShoot(target) {
    const now = clock.now;
    if (now - this.lastShotAt < this.def.fireIntervalMs * rankFireMult(this.rank)) return;
    if (this.frozen) return;

    if (world.enemyBullets.length >= MAX_ENEMY_SHOTS) {
      const oldest = world.enemyBullets.find((b) => !b.dead && !b.reflected);
      if (oldest) oldest.dead = true;
      else return;
    }

    this.lastShotAt = now;
    const angle = Math.atan2(target.y - this.y, target.x - this.x);
    world.enemyBullets.push(
      new EnemyBullet(
        this.x, this.y, angle, this.def.shotSpeed,
        this.def.shotDamage * enemyDamageScale(state.difficultyMultiplier) * rankDamageMult(this.rank),
      ),
    );
  }

  tryLayMine() {
    const now = clock.now;
    if (now - this.lastActionAt < this.def.layIntervalMs * rankFireMult(this.rank)) return;
    if (this.frozen) return;
    this.lastActionAt = now;

    if (world.enemyMines.length >= 20) world.enemyMines.shift();
    const damage = this.def.mineDamage * enemyDamageScale(state.difficultyMultiplier);
    world.enemyMines.push(new EnemyMine(this.x, this.y, this.def.mineRadius * 0.55, damage));
  }

  tryLaunch() {
    const now = clock.now;
    if (now - this.lastActionAt < this.def.launchIntervalMs || this.frozen) return;
    this.lastActionAt = now;
    if (world.enemies.length > 100) return;

    for (let i = 0; i < this.def.broodSize; i++) {
      const a = Math.random() * Math.PI * 2;
      world.enemies.push(
        new Enemy('schnellboot', { x: this.x + Math.cos(a) * 20, y: this.y + Math.sin(a) * 20 }, 1),
      );
    }
  }

  checkContact(p) {
    const dist = Math.hypot(p.x - this.x, p.y - this.y);
    if (dist >= this.radius + p.radius) return;
    if (this.contactCd > 0) return;

    this.contactCd = CONTACT_COOLDOWN_FRAMES;

    if (!this.isBoss && !this.hasTrait('schwer')) {
      const angle = Math.atan2(this.y - p.y, this.x - p.x);
      this.x += Math.cos(angle) * CONTACT_KNOCKBACK;
      this.y += Math.sin(angle) * CONTACT_KNOCKBACK;
    }

    if (!p.invulnerable) p.takeDamage(this.damage * rankDamageMult(this.rank), this.def.name);

    if (this.chargeState === 'sturm') {
      this.chargeState = 'ruhe';
      this.chargeUntil = clock.now + this.def.restMs;
    }
  }

  takeDamage(amount, tint = PALETTE.salvage) {
    if (this.dead) return;

    this.hp -= amount;
    if (amount > 0) spawnDamageNumber(this.x, this.y - this.radius - 4, amount, tint, this);

    const coupled = this.traits.find((t) => t.id === 'gekoppelt');
    if (coupled && this.partner && !this.partner.dead && amount > 0) {
      const shared = amount * coupled.shareRatio;
      const before = this.partner.hp;
      this.partner.hp -= shared;
      spawnDamageNumber(this.partner.x, this.partner.y - this.partner.radius - 4, shared, tint, this.partner);
      noteDealt('Gekoppelt', Math.min(shared, Math.max(0, before)));
      if (this.partner.hp <= 0) {
        noteKill('Gekoppelt');
        this.partner.die();
      }
    }

    if (this.hp <= 0) this.die();
  }

  die() {
    if (this.dead) return;
    this.dead = true;

    if (this.isBoss) {
      spawnParticles(this.x, this.y, 32, PALETTE.alarm, 2.5);
      spawnParticles(this.x, this.y, 20, PALETTE.salvage, 2.2);
      hitStop(120);
      shake(16);
      ring(this.x, this.y, this.radius, this.radius + 260, PALETTE.alarm, 720, 5);
      ring(this.x, this.y, this.radius, this.radius + 170, PALETTE.salvage, 560, 3);
      flash(PALETTE.salvage, 0.28, 280);
      sfxKillElite();
      vibrate([30, 50, 70]);

      // Streut mehrere reiche Signale statt eines einzelnen Orbs.
      const piece = Math.max(12, Math.floor(this.xpValue / 6));
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        world.orbs.push(new Orb(this.x + Math.cos(a) * 24, this.y + Math.sin(a) * 24, piece));
      }

      if (state.boss === this) state.boss = null;
      onBossDefeated?.(this);
    } else if (this.isElite) {
      spawnParticles(this.x, this.y, 14, PALETTE.alarm, 1.8);
      hitStop(85);
      shake(9);
      ring(this.x, this.y, this.radius, this.radius + 130, PALETTE.alarm, 480, 4);
      flash(PALETTE.alarm, 0.14, 130);
      sfxKillElite();
      vibrate(35);
      world.orbs.push(new Orb(this.x, this.y, this.xpValue));
    } else {
      spawnParticles(this.x, this.y, 5, this.color(), 1);
      ring(this.x, this.y, this.radius * 0.6, this.radius + 16, this.color(), 210, 2);
      sfxKill();
      world.orbs.push(new Orb(this.x, this.y, this.xpValue));
    }

    if (this.hasTrait('verstrahlt')) {
      const dmg = this.maxHp * 0.08;
      spawnZone(this.x, this.y, 70, 150, '#b6ff5c', (zone) => {
        const near = enemyGrid.query(zone.x, zone.y, zone.radius, nearbyBuf);
        const r2 = zone.radius * zone.radius;
        for (const e of near) {
          if (e.dead) continue;
          const dx = e.x - zone.x;
          const dy = e.y - zone.y;
          if (dx * dx + dy * dy > r2) continue;
          e.corrosionTimer = Math.max(e.corrosionTimer, 90);
          e.corrosionDamage = Math.max(e.corrosionDamage, dmg);
        }
      });
    }

    const before = Math.floor(state.combo);
    state.combo = Math.min(10, state.combo + (this.isBoss ? 1.0 : 0.08));
    const after = Math.floor(state.combo);
    if (after > before && after >= 2 && world.player) {
      spawnLabel(world.player.x, world.player.y - 46, `FOLGE ×${after}`, PALETTE.salvage);
      ring(world.player.x, world.player.y, 18, 60 + after * 8, PALETTE.salvage, 340, 2);
      sfxComboStep(after);
    }

    state.lastKillAt = state.elapsedTime;
    addScore(this.xpValue);
    state.enemiesKilledRecent++;
    state.enemiesKilledTotal++;

    if (this.def.splitsInto && this.generation < (this.def.splitGeneration ?? 1)) {
      for (let i = 0; i < this.def.splitsInto; i++) {
        const a = Math.random() * Math.PI * 2;
        world.enemies.push(
          new Enemy(this.type, { x: this.x + Math.cos(a) * 16, y: this.y + Math.sin(a) * 16 }, this.generation + 1),
        );
      }
    }
  }

  color() {
    if (this.isBoss || this.isElite) return PALETTE.alarm;
    if (this.isConvoy) return PALETTE.salvage;
    if (this.frozen) return '#9fe8ff';
    if (this.chargeState === 'laden') return PALETTE.alarm;
    return PALETTE.contact;
  }

  draw(ctx, withTraits = true) {
    const submerged = this.hasTrait('getaucht') && this.paint < 0.25 && this.revealed <= 0;
    let alpha = SWEEP_MIN_ALPHA + (1 - SWEEP_MIN_ALPHA) * this.paint;
    if (this.isBoss) alpha = Math.max(0.85, alpha);
    if (submerged) alpha *= 0.35;
    if (this.phased) alpha *= 0.4;

    const col = this.color();

    // Trosse nur EINMAL pro Paar zeichnen (deterministische Ordnung nach Koordinate).
    if (
      withTraits &&
      this.hasTrait('gekoppelt') &&
      this.partner &&
      !this.partner.dead &&
      (this.x < this.partner.x || (this.x === this.partner.x && this.y < this.partner.y))
    ) {
      ctx.strokeStyle = col;
      ctx.globalAlpha = alpha * 0.45;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(this.x, this.y);
      ctx.lineTo(this.partner.x, this.partner.y);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    // Heillinien des Bergungsschiffs.
    if (this.mendLinks.length) {
      ctx.strokeStyle = PALETTE.system;
      ctx.globalAlpha = alpha * 0.38;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      for (const ally of this.mendLinks) {
        if (ally.dead) continue;
        ctx.moveTo(this.x, this.y);
        ctx.lineTo(ally.x, ally.y);
      }
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    ctx.save();
    ctx.translate(this.x, this.y);
    ctx.globalAlpha = alpha;

    // Feld-Telegraphen (Nebelbank, Funkstörer, Bergungsschiff) — sichtbar, bevor sie wirken.
    if (this.behavior === BEHAVIOR.FELD) {
      ctx.save();
      ctx.strokeStyle = PALETTE.chrome;
      ctx.globalAlpha = alpha * 0.24;
      ctx.lineWidth = 1;
      ctx.setLineDash([5, 6]);
      ctx.beginPath();
      ctx.arc(0, 0, this.def.fieldRadius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    } else if (this.behavior === BEHAVIOR.STOERER) {
      ctx.save();
      ctx.strokeStyle = PALETTE.alarm;
      ctx.globalAlpha = alpha * (0.14 + 0.08 * Math.sin(this.phase * 2));
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 5]);
      ctx.beginPath();
      ctx.arc(0, 0, this.def.jamRadius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    } else if (this.behavior === BEHAVIOR.SANITAETER) {
      ctx.save();
      ctx.strokeStyle = PALETTE.system;
      ctx.globalAlpha = alpha * 0.18;
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 6]);
      ctx.beginPath();
      ctx.arc(0, 0, this.def.mendRadius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    drawGlow(ctx, col, this.radius * 1.7, 0, 0, this.isBoss ? 1 : this.isElite ? 0.95 : 0.7);

    ctx.fillStyle = col;
    ctx.strokeStyle = col;
    ctx.lineWidth = 2;

    const oriented =
      this.shape === SHAPE.BUG || this.shape === SHAPE.RUMPF ||
      this.shape === SHAPE.KEIL || this.shape === SHAPE.SPORN ||
      this.shape === SHAPE.LEGER || this.shape === SHAPE.TRAEGER ||
      this.shape === SHAPE.PHANTOM || this.shape === SHAPE.BOSS;

    // save/restore um drawShape, damit interne Rotationen (TURM, SEGMENTE)
    // weder Merkmale noch Wimpel mitdrehen!
    ctx.save();
    if (oriented) ctx.rotate(this.heading ?? 0);
    drawShape(ctx, this.shape, this.radius, this.spin, this.phase, this);
    ctx.restore();

    if (withTraits) {
      for (const t of this.traits) t.draw?.(ctx, this.radius, this);
      if (this.rank > 0) drawPennants(ctx, this.radius, this.rank, col);
    }

    if (this.isElite) {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(0, 0, this.radius + 5, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Kompakte Rumpfleiste für große/wichtige Ziele (Elites, Bosse, Konvoi, Flaggschiffe).
    if ((this.isElite || this.isBoss || this.isConvoy || this.rank >= MAX_RANK) && this.hp < this.maxHp) {
      const bw = Math.max(24, this.radius * 2.1);
      const by = this.radius + 8;
      const ratio = Math.max(0, Math.min(1, this.hp / this.maxHp));
      ctx.fillStyle = 'rgba(2, 7, 10, 0.75)';
      ctx.fillRect(-bw / 2, by, bw, 3.5);
      ctx.fillStyle = this.isConvoy ? PALETTE.salvage : PALETTE.alarm;
      ctx.fillRect(-bw / 2, by, bw * ratio, 3.5);
    }

    if (this.chargeState === 'laden') {
      const t = Math.max(0, Math.min(1, 1 - (this.chargeUntil - clock.now) / this.def.windupMs));
      ctx.strokeStyle = PALETTE.alarm;
      ctx.lineWidth = 2;
      ctx.globalAlpha = alpha * (0.3 + t * 0.7);
      ctx.beginPath();
      ctx.moveTo(Math.cos(this.heading) * this.radius, Math.sin(this.heading) * this.radius);
      ctx.lineTo(
        Math.cos(this.heading) * (this.radius + 64 * t),
        Math.sin(this.heading) * (this.radius + 64 * t),
      );
      ctx.stroke();
    }

    ctx.restore();
    ctx.globalAlpha = 1;
  }
}

function drawPennants(ctx, r, rank, color) {
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 1;

  const mastY = -r - 4;
  ctx.beginPath();
  ctx.moveTo(0, -r);
  ctx.lineTo(0, mastY - rank * 4);
  ctx.stroke();

  for (let i = 0; i < rank; i++) {
    const y = mastY - i * 4;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(5, y + 1.6);
    ctx.lineTo(0, y + 3.2);
    ctx.closePath();
    ctx.fill();
  }
}

function drawShape(ctx, shape, r, spin, phase, enemy) {
  switch (shape) {
    case SHAPE.BOSS: {
      // Großkampfschiff: markante Rumpf-Raute mit Doppelturm und Außenkontur.
      ctx.beginPath();
      ctx.moveTo(r * 1.25, 0);
      ctx.lineTo(r * 0.35, r * 0.65);
      ctx.lineTo(-r * 1.0, r * 0.55);
      ctx.lineTo(-r * 1.15, 0);
      ctx.lineTo(-r * 1.0, -r * 0.55);
      ctx.lineTo(r * 0.35, -r * 0.65);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.6;
      ctx.stroke();

      ctx.fillStyle = PALETTE.screen;
      ctx.beginPath();
      ctx.arc(r * 0.25, 0, r * 0.24, 0, Math.PI * 2);
      ctx.arc(-r * 0.4, 0, r * 0.2, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case SHAPE.RUMPF:
      ctx.fillRect(-r, -r * 0.62, r * 2, r * 1.24);
      ctx.fillRect(-r * 0.3, -r, r * 0.6, r * 0.5);
      break;

    case SHAPE.KEIL:
      ctx.beginPath();
      ctx.moveTo(r * 1.5, 0);
      ctx.lineTo(-r * 0.7, r * 0.55);
      ctx.lineTo(-r * 0.35, 0);
      ctx.lineTo(-r * 0.7, -r * 0.55);
      ctx.closePath();
      ctx.fill();
      break;

    case SHAPE.TURM:
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.62, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.rotate(spin * 0.35);
      for (let i = 0; i < 4; i++) {
        ctx.rotate(Math.PI / 2);
        ctx.beginPath();
        ctx.moveTo(r * 0.7, 0);
        ctx.lineTo(r * 1.25, 0);
        ctx.stroke();
      }
      break;

    case SHAPE.SEGMENTE:
      ctx.rotate(spin);
      ctx.lineWidth = 3;
      for (let i = 0; i < 3; i++) {
        ctx.rotate((Math.PI * 2) / 3);
        ctx.beginPath();
        ctx.arc(0, 0, r, -0.5, 0.5);
        ctx.stroke();
      }
      break;

    case SHAPE.SCHWARM:
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2 + phase;
        const d = r * (0.45 + 0.35 * Math.sin(phase * 3 + i));
        ctx.beginPath();
        ctx.arc(Math.cos(a) * d, Math.sin(a) * d, r * 0.26, 0, Math.PI * 2);
        ctx.fill();
      }
      break;

    case SHAPE.BANK: {
      const pulse = 1 + Math.sin(phase * 1.6) * 0.08;
      ctx.globalAlpha *= 0.55;
      ctx.beginPath();
      ctx.arc(0, 0, r * pulse, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha /= 0.55;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.42, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case SHAPE.LEGER:
      ctx.fillRect(-r * 0.9, -r * 0.5, r * 1.6, r);
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(-r * 0.9, -r * 0.75);
      ctx.lineTo(-r * 1.6, 0);
      ctx.lineTo(-r * 0.9, r * 0.75);
      ctx.stroke();
      break;

    case SHAPE.TRAEGER:
      ctx.fillRect(-r, -r * 0.34, r * 2, r * 0.68);
      ctx.fillRect(r * 0.2, -r * 0.9, r * 0.45, r * 0.6);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(-r, 0);
      ctx.lineTo(r, 0);
      ctx.stroke();
      break;

    case SHAPE.SPORN:
      ctx.beginPath();
      ctx.moveTo(r * 1.8, 0);
      ctx.lineTo(-r * 0.5, r * 0.7);
      ctx.lineTo(-r * 0.8, 0);
      ctx.lineTo(-r * 0.5, -r * 0.7);
      ctx.closePath();
      ctx.fill();
      break;

    case SHAPE.ANTENNE: {
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = 1.4;
      const wob = Math.sin(phase * 2) * 0.25;
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2 + spin * 0.6 + wob;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(a) * r * 1.5, Math.sin(a) * r * 1.5);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(Math.cos(a) * r * 1.5, Math.sin(a) * r * 1.5, 1.8, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }

    case SHAPE.KREUZ:
      ctx.fillRect(-r * 0.28, -r, r * 0.56, r * 2);
      ctx.fillRect(-r, -r * 0.28, r * 2, r * 0.56);
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(0, 0, r * 1.25, 0, Math.PI * 2);
      ctx.stroke();
      break;

    case SHAPE.PHANTOM: {
      ctx.lineWidth = 1.6;
      for (const off of [-1.5, 1.5]) {
        ctx.beginPath();
        ctx.moveTo(r + off, off);
        ctx.lineTo(-r * 0.7 + off, r * 0.8 + off);
        ctx.lineTo(-r * 0.4 + off, off);
        ctx.lineTo(-r * 0.7 + off, -r * 0.8 + off);
        ctx.closePath();
        ctx.stroke();
      }
      if (!enemy.phased) {
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.3, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }

    default:
      ctx.beginPath();
      ctx.moveTo(r, 0);
      ctx.lineTo(-r * 0.75, r * 0.8);
      ctx.lineTo(-r * 0.4, 0);
      ctx.lineTo(-r * 0.75, -r * 0.8);
      ctx.closePath();
      ctx.fill();
  }
}

export function pairCoupled(list) {
  const singles = list.filter(
    (e) => !e.dead && e.hasTrait('gekoppelt') && (!e.partner || e.partner.dead),
  );
  for (let i = 0; i + 1 < singles.length; i += 2) {
    singles[i].partner = singles[i + 1];
    singles[i + 1].partner = singles[i];
  }
}
