/**
 * Spielbare Fahrzeuge der Hafenwache (Start-Loadouts).
 *
 * Jedes Schiff nutzt ausschließlich bestehende Waffen, Systeme und Marken —
 * kein gesonderter Sonderregel-Ballast, aber sofort ein anderer Spielrhythmus
 * ab Sekunde eins.
 */

import { TAG } from './tags.js';

export const SHIPS = [
  {
    id: 'wachboot',
    name: 'Wachboot',
    role: 'Allrounder',
    summary: 'Taktgeber · 100 Rumpf · 3 Auswürfe',
    weaponId: 'taktgeber',
    weaponEffect: null,
    systemId: null,
    systemLevel: 0,
    maxHp: 100,
    speedStack: 0,
    rerolls: 3,
    banishes: 2,
    amp: {},
  },
  {
    id: 'kutter',
    name: 'Brandungskutter',
    role: 'Nahkampf',
    summary: 'Brandungsfächer · 125 Rumpf · +20 % Nahbereich',
    weaponId: 'brandungsfaecher',
    weaponEffect: null,
    systemId: null,
    systemLevel: 0,
    maxHp: 125,
    speedStack: 0,
    rerolls: 3,
    banishes: 2,
    amp: { [TAG.NAHBEREICH]: 0.2 },
  },
  {
    id: 'peilboot',
    name: 'Peilboot',
    role: 'Präzision',
    summary: 'Peilstrahl · Suchscheinwerfer St. 2 · 85 Rumpf',
    weaponId: 'peilstrahl',
    weaponEffect: null,
    systemId: 'suchscheinwerfer',
    systemLevel: 2,
    maxHp: 85,
    speedStack: 0,
    rerolls: 3,
    banishes: 2,
    amp: { [TAG.FERNBEREICH]: 0.15 },
  },
  {
    id: 'minensucher',
    name: 'Minensucher',
    role: 'Revierkontrolle',
    summary: 'Echolot · Minenleger St. 2 · +12 % Fahrt · 90 Rumpf',
    weaponId: 'echolot',
    weaponEffect: null,
    systemId: 'minenleger',
    systemLevel: 2,
    maxHp: 90,
    speedStack: 0.15,
    rerolls: 3,
    banishes: 2,
    amp: { [TAG.ZONE]: 0.15 },
  },
  {
    id: 'schlepper',
    name: 'Bergungsschlepper',
    role: 'Ausdauer',
    summary: 'Störsender (Bergung) · Lenzpumpe St. 2 · 110 Rumpf',
    weaponId: 'stoersender',
    weaponEffect: 'bergung',
    systemId: 'lenzpumpe',
    systemLevel: 2,
    maxHp: 110,
    speedStack: 0,
    rerolls: 3,
    banishes: 2,
    amp: { [TAG.BERGUNG]: 0.2 },
  },
];

export const DEFAULT_SHIP_ID = SHIPS[0].id;

export function shipById(id) {
  return SHIPS.find((s) => s.id === id) ?? SHIPS[0];
}
