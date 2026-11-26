/**
 * Kartenangebot.
 *
 * Fünf Kartenarten:
 *   WAFFE        — Signalgeber auf einen der drei Plätze
 *   WERT         — klassische Kennwerte (Rumpf, Fahrt, Schlagzahl, …)
 *   VERSTAERKER  — hebt eine MARKE, also alles, was diese Marke trägt
 *   SYSTEM       — neues System oder Ausbau eines vorhandenen
 *   KOPPLUNG     — leitet eine Marke in eine andere um
 */

import { rollRarity } from './rarities.js';
import { WEAPONS, EFFECTS } from './weapons.js';
import { TAG, TAG_INFO } from './tags.js';
import { SYSTEM_LIST, maxLevelOf, MAX_SYSTEM_SLOTS } from './systems.js';
import { COUPLINGS } from './couplings.js';

export const CARD_KIND = {
  WAFFE: 'waffe',
  WERT: 'wert',
  VERSTAERKER: 'verstaerker',
  SYSTEM: 'system',
  KOPPLUNG: 'kopplung',
};

export const KIND_LABEL = {
  [CARD_KIND.WAFFE]: 'Signalgeber',
  [CARD_KIND.WERT]: 'Ausrüstung',
  [CARD_KIND.VERSTAERKER]: 'Verstärker',
  [CARD_KIND.SYSTEM]: 'System',
  [CARD_KIND.KOPPLUNG]: 'Kopplung',
};

/** Eigene Seltenheits-Kennzeichnung für Kopplungen, damit sie keinen Mahlstrom-Roll „fressen". */
export const COUPLING_RARITY = {
  id: 4,
  name: 'Kopplung',
  color: '#9fe8ff',
  glow: '#2b7a94',
  mult: 1,
};

/** Einheitliche Konstante für die Schleppnetz-Druckwelle (identisch in player.js). */
export const NOVA_EVERY = 30;

/** Klassische Kennwerte — alles, was keine Marke ist. */
export const VALUE_CARDS = [
  {
    id: 'salve',
    name: 'Salve',
    baseVal: 1,
    format: (v) => `+${v} Projektil${v === 1 ? '' : 'e'}`,
    detail: () => 'Breitere Streuung pro Projektil',
    apply: (p, v) => p.addProjectiles(v),
    quantize: (mult) => Math.max(1, Math.round(Math.sqrt(mult) * 1.2)),
  },
  {
    id: 'taktfrequenz',
    name: 'Taktfrequenz',
    baseVal: 0.1,
    format: (v) => `+${Math.round(v * 100)} % Schlagzahl`,
    detail: () => 'Kürzere Pause zwischen Salven',
    apply: (p, v) => p.addHaste(v),
  },
  {
    id: 'ruderanlage',
    name: 'Ruderanlage',
    baseVal: 0.1,
    format: (v) => `+${Math.round(v * 100)} % Fahrt`,
    detail: () => 'Bei voller Fahrt bis +30 % Schaden',
    apply: (p, v) => p.addSpeed(v),
  },
  {
    id: 'rumpfschott',
    name: 'Rumpfschott',
    baseVal: 20,
    format: (v) => `+${Math.round(v)} Rumpf, repariert`,
    detail: () => 'Je 100 fehlende Rumpfpunkte +8 % Schaden',
    apply: (p, v) => p.addHull(v),
  },
  {
    id: 'schleppnetz',
    name: 'Schleppnetz',
    baseVal: 0.25,
    format: (v) => `+${Math.round(v * 100)} % Fassreichweite`,
    detail: () => `Jedes ${NOVA_EVERY}. Signal löst eine Druckwelle aus`,
    apply: (p, v) => p.addMagnet(v),
  },
  {
    id: 'sturmjaeger',
    name: 'Sturmjäger',
    baseVal: 0.4,
    format: (v) => `+${Math.round(v * 100)} % Sturmneigung`,
    detail: () => 'Seltenere Karten werden wahrscheinlicher',
    apply: (p, v) => p.addLuck(v),
  },
  {
    id: 'notmanoever',
    name: 'Notmanöver',
    baseVal: 0.15,
    format: (v) => `+${Math.round(v * 100)} % Manöverrate`,
    detail: () => 'Durchfahrt schädigt und vereist Kontakte',
    apply: (p, v) => p.addDash(v),
  },
];

/** Verstärker — je Marke einer. */
export const AMPLIFIER_CARDS = [
  { id: 'sendeleistung',     name: 'Sendeleistung',     tag: TAG.IMPULS },
  { id: 'sprengkopf',        name: 'Sprengkopf',        tag: TAG.DRUCKWELLE },
  { id: 'kuehlanlage',       name: 'Kühlanlage',        tag: TAG.KAELTE },
  { id: 'beizmittel',        name: 'Beizmittel',        tag: TAG.ZERSETZUNG },
  { id: 'geleitordnung',     name: 'Geleitordnung',     tag: TAG.GELEIT },
  { id: 'revierkenntnis',    name: 'Revierkenntnis',    tag: TAG.ZONE },
  { id: 'rudergaenger',      name: 'Rudergänger',       tag: TAG.MANOEVER },
  { id: 'peilempfaenger',    name: 'Peilempfänger',     tag: TAG.SIGNAL },
  { id: 'enterhaken',        name: 'Enterhaken',        tag: TAG.NAHBEREICH },
  { id: 'entfernungsmesser', name: 'Entfernungsmesser', tag: TAG.FERNBEREICH },
  { id: 'bergungsgeschirr',  name: 'Bergungsgeschirr',  tag: TAG.BERGUNG },
];

const AMP_BASE = 0.13;

function buildWeapon(rarity, player = null) {
  const owned = new Set(player?.weapons.map((w) => w.id) ?? []);
  const all = Object.keys(WEAPONS);
  const fresh = all.filter((k) => !owned.has(k));
  const keys = fresh.length ? fresh : all;
  const template = WEAPONS[keys[Math.floor(Math.random() * keys.length)]];

  const weapon = { ...template, tags: [...(template.tags ?? [])] };
  weapon.rarity = rarity;
  weapon.damage *= 1 + rarity.id * 0.18;

  if (Math.random() < rarity.id * 0.15) {
    const effectKeys = Object.keys(EFFECTS);
    const effect = EFFECTS[effectKeys[Math.floor(Math.random() * effectKeys.length)]];
    weapon.effect = effect.id;
    weapon.name = `${weapon.name} (${effect.name})`;
    weapon.hint = `${weapon.hint} · ${effect.hint}`;
    weapon.tint = effect.color;
    if (effect.tag && !weapon.tags.includes(effect.tag)) weapon.tags.push(effect.tag);
  }

  return weapon;
}

// --- Angebotsbau ----------------------------------------------------------

function weaponOffer(rarity, player = null) {
  const weapon = buildWeapon(rarity, player);
  const replaced = player && player.weapons.length >= 3 ? player.worstWeapon?.() : null;
  const replaceNote = replaced
    ? ` · Ersetzt ${replaced.name} (${replaced.rarity?.name ?? 'Werft'})`
    : '';
  return {
    kind: CARD_KIND.WAFFE,
    kindLabel: KIND_LABEL[CARD_KIND.WAFFE],
    id: `waffe_${weapon.id}`,
    group: 'waffe',
    name: 'Bestückung',
    desc: `${weapon.name} aufschalten`,
    detail: `${weapon.hint}${replaceNote}`,
    tags: weapon.tags,
    rarity,
    apply: (p) => p.equipWeapon(weapon),
  };
}

function valueOffer(def, rarity) {
  const value = def.quantize ? def.quantize(rarity.mult) : def.baseVal * rarity.mult;
  return {
    kind: CARD_KIND.WERT,
    kindLabel: KIND_LABEL[CARD_KIND.WERT],
    id: def.id,
    name: def.name,
    desc: def.format(value),
    detail: def.detail(value),
    tags: [],
    rarity,
    apply: (p) => def.apply(p, value),
  };
}

function amplifierOffer(def, rarity, player) {
  const value = AMP_BASE * rarity.mult;
  const sources = player ? player.tagSources(def.tag) : 0;
  return {
    kind: CARD_KIND.VERSTAERKER,
    kindLabel: KIND_LABEL[CARD_KIND.VERSTAERKER],
    id: def.id,
    name: def.name,
    desc: `+${Math.round(value * 100)} % ${TAG_INFO[def.tag].name}`,
    detail:
      sources > 0
        ? `Wirkt auf ${sources} deiner Quellen`
        : 'Noch keine Quelle dafür an Bord',
    tags: [def.tag],
    rarity,
    apply: (p) => p.addAmp(def.tag, value),
  };
}

function systemGrant(rarity) {
  return 1 + Math.floor(rarity.id / 2.5);
}

function systemOffer(def, rarity, player) {
  const level = player ? player.systemLevel(def.id) : 0;
  const isNew = level === 0;
  const grant = systemGrant(rarity);
  const cap = maxLevelOf(def);
  const target = Math.min(cap, isNew ? 1 + grant : level + grant);
  return {
    kind: CARD_KIND.SYSTEM,
    kindLabel: `${KIND_LABEL[CARD_KIND.SYSTEM]} · ${def.category === 'ueberleben' ? 'Überleben' : 'Angriff'}`,
    id: `system_${def.id}`,
    name: def.name,
    desc: isNew
      ? `System einbauen${cap > 1 ? ` — Stufe ${target}` : ''}`
      : `Ausbau auf Stufe ${target}`,
    detail: `${def.hint} · ${def.describe(target)}`,
    tags: def.tags,
    rarity,
    apply: (p) => p.addSystem(def, grant),
  };
}

function couplingOffer(def) {
  return {
    kind: CARD_KIND.KOPPLUNG,
    kindLabel: KIND_LABEL[CARD_KIND.KOPPLUNG],
    id: `kopplung_${def.id}`,
    name: def.name,
    desc: 'Kopplung',
    detail: def.hint,
    tags: def.listens,
    rarity: COUPLING_RARITY,
    apply: (p) => p.addCoupling(def.id),
  };
}

/** Notfall-Karte, falls der gesamte Pool gestrichen/ausgeschöpft wurde — verhindert jeden Softlock. */
function fallbackCard(rarity) {
  return {
    kind: CARD_KIND.WERT,
    kindLabel: KIND_LABEL[CARD_KIND.WERT],
    id: 'notreparatur',
    name: 'Not-Reparatur',
    desc: '+25 % Rumpf wiederherstellen',
    detail: 'Notbehelf, wenn alle anderen Typen gestrichen sind',
    tags: [],
    rarity,
    apply: (p) => p.heal(p.maxHp * 0.25),
  };
}

// --- Auswahl je Platz -----------------------------------------------------

const WEIGHT = {
  waffe: 7,
  systemNeu: 4.5,
  systemAusbau: 5,
  verstaerker: 3.2,
  wert: 3,
  kopplung: 1.1,
};

function pickWeighted(entries) {
  if (!entries.length) return null;
  let total = 0;
  for (const e of entries) total += e.weight;
  let roll = Math.random() * total;
  for (const e of entries) {
    roll -= e.weight;
    if (roll <= 0) return e.make();
  }
  return entries[entries.length - 1].make();
}

function deepeningCandidates(player, rarity) {
  const out = [];

  for (const def of SYSTEM_LIST) {
    const lvl = player.systemLevel(def.id);
    if (lvl > 0 && lvl < maxLevelOf(def)) {
      out.push({ id: `system_${def.id}`, weight: WEIGHT.systemAusbau, make: () => systemOffer(def, rarity, player) });
    }
  }

  for (const def of AMPLIFIER_CARDS) {
    const sources = player.tagSources(def.tag);
    if (sources > 0) {
      out.push({
        id: def.id,
        weight: WEIGHT.verstaerker * (1 + Math.min(3, sources) * 0.4),
        make: () => amplifierOffer(def, rarity, player),
      });
    }
  }

  for (const def of VALUE_CARDS) {
    out.push({ id: def.id, weight: WEIGHT.wert, make: () => valueOffer(def, rarity) });
  }

  return out;
}

function breadthCandidates(player, rarity) {
  const out = [];
  const slotsFree = player.systems.length < MAX_SYSTEM_SLOTS;

  for (const def of SYSTEM_LIST) {
    if (player.systemLevel(def.id) > 0 || !slotsFree) continue;
    if ((def.minRarity ?? 0) > rarity.id) continue;
    out.push({ id: `system_${def.id}`, weight: WEIGHT.systemNeu, make: () => systemOffer(def, rarity, player) });
  }

  for (const def of COUPLINGS) {
    if (!player.couplings.has(def.id)) {
      out.push({ id: `kopplung_${def.id}`, weight: WEIGHT.kopplung, make: () => couplingOffer(def) });
    }
  }

  if (player.weapons.length < 3) {
    out.push({ group: 'waffe', weight: WEIGHT.waffe, make: () => weaponOffer(rarity, player) });
  }

  return out;
}

function freeCandidates(player, rarity) {
  const out = [
    ...deepeningCandidates(player, rarity),
    ...breadthCandidates(player, rarity),
  ];
  // Bei vollen 3 Plätzen bleibt eine maßvolle Chance auf ein höherstufiges Upgrade-Angebot.
  if (player.weapons.length >= 3) {
    out.push({ group: 'waffe', weight: WEIGHT.waffe * 0.6, make: () => weaponOffer(rarity, player) });
  }
  return out;
}

function drawFromSources(player, rarity, sources, used) {
  for (const source of sources) {
    const entries = source(player, rarity).filter((e) => {
      if (e.id && used.has(e.id)) return false;
      if (e.group && used.has(e.group)) return false;
      return true;
    });
    if (!entries.length) continue;
    for (let tries = 0; tries < 10; tries++) {
      const candidate = pickWeighted(entries);
      if (!candidate) continue;
      if (used.has(candidate.id)) continue;
      if (candidate.group && used.has(candidate.group)) continue;
      return candidate;
    }
  }
  return null;
}

/** Prüft, ob nach Abzug von `banished` noch mehr als 3 wählbare Typen im Pool liegen. */
export function countAvailableTypes(player, banished = new Set()) {
  const ids = new Set();
  const dummyRarity = rollRarity(player.level, player.luck ?? 0);
  for (const e of freeCandidates(player, { ...dummyRarity, id: 7 })) {
    const key = e.id ?? e.group;
    if (key && !banished.has(key)) ids.add(key);
  }
  return ids.size;
}

/** Ersetzt gezielt einen einzelnen Platz (z. B. nach Streichen einer Karte). */
export function generateSingleUpgradeCard(player, usedIds = new Set(), slotIndex = 2) {
  const builders = [deepeningCandidates, breadthCandidates, freeCandidates];
  const primary = builders[Math.min(slotIndex, builders.length - 1)];
  const rarity = rollRarity(player.level, player.luck ?? 0);
  return drawFromSources(player, rarity, [primary, freeCandidates], usedIds) ?? fallbackCard(rarity);
}

/**
 * Erzeugt das Angebot. `banished` enthält Karten-IDs, die der Spieler
 * dauerhaft aus dem Pool genommen hat.
 */
export function generateUpgradeCards(player, banished = new Set(), count = 3, minRarityId = 0) {
  const level = player.level;
  const builders = [deepeningCandidates, breadthCandidates, freeCandidates];
  const cards = [];
  const used = new Set(banished);
  const luck = player.luck ?? 0;

  for (let i = 0; i < count; i++) {
    let rarity = rollRarity(level, luck);
    if (minRarityId > 0 && rarity.id < minRarityId) {
      // Für Boss-Beute mindestens die gewünschte Seltenheit sichern.
      for (let r = 0; r < 6 && rarity.id < minRarityId; r++) rarity = rollRarity(level + 20, luck + 1.5);
    }

    const primary = builders[Math.min(i, builders.length - 1)];
    const chosen = drawFromSources(player, rarity, [primary, freeCandidates], used);
    if (!chosen) continue;

    used.add(chosen.id);
    if (chosen.group) used.add(chosen.group);
    cards.push(chosen);
  }

  if (!cards.length) cards.push(fallbackCard(rollRarity(level, luck)));
  return cards;
}
