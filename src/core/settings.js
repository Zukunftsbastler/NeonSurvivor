/**
 * Spielereinstellungen.
 *
 * Alles hier ist Rückmeldung, die manche Menschen ausdrücklich NICHT wollen:
 * Kameraruckeln bei Bewegungsempfindlichkeit, Bildblitze bei Photosensibilität,
 * Zeitanhalten bei Reisekrankheit — plus Ergonomie (Linkshänder, Lautstärke,
 * Farbfehlsichtigkeit, Schadenszahlen).
 *
 * `prefers-reduced-motion` des Systems setzt die Voreinstellung, die manuelle
 * Wahl sticht sie danach.
 */

import { readLocal, writeLocal } from './storage.js';

const KEY = 'seegang_einstellungen';

const prefersReducedMotion =
  typeof window !== 'undefined' && window.matchMedia
    ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
    : false;

const DEFAULTS = {
  sound: true,
  /** Lautstärke in Stufen (0.3 / 0.55 / 0.85). */
  volume: 0.55,
  /** Wiederkehrender Sonar-Ping pro Radar-Umlauf. */
  radarPing: true,
  /** Kameraruckeln bei Treffern und Detonationen. */
  shake: !prefersReducedMotion,
  /** Bildschirmfüllende Blitze. Für Photosensible der wichtigste Schalter. */
  flashes: !prefersReducedMotion,
  /** Kurzes Anhalten der Zeit beim Einschlag. */
  hitStop: !prefersReducedMotion,
  /** Zeitlupe vor Auswahlbildschirmen. */
  slowMotion: true,
  vibration: true,
  /** Aufsummierte Schadenszahlen im Spiel. */
  damageNumbers: true,
  /** Spiegelt Manöver-Taste nach links für Linkshänder. */
  leftHanded: false,
  /** Kontrastreiche Palette (Cyan/Weiß gegen Orange/Magenta) für Rot-Grün-Schwäche. */
  colorblind: false,
};

export const VOLUME_STEPS = [
  { value: 0.25, label: 'leise' },
  { value: 0.55, label: 'mittel' },
  { value: 0.9, label: 'laut' },
];

export const settings = { ...DEFAULTS, ...readLocal(KEY, {}) };

/** Reihenfolge und Beschriftung der Schalter in der Oberfläche. */
export const SETTING_LABELS = [
  { key: 'sound', label: 'Ton', hint: 'Sonar, Treffer, Signale' },
  { key: 'volume', label: 'Lautstärke', hint: 'Gesamtlautstärke in drei Stufen', kind: 'volume' },
  { key: 'radarPing', label: 'Sonar-Ping', hint: 'Takt-Ping bei jedem Radar-Umlauf' },
  { key: 'shake', label: 'Bildruckeln', hint: 'Kamera zittert bei Einschlägen' },
  { key: 'flashes', label: 'Blitze', hint: 'Helle Bildaufheller bei großen Ereignissen' },
  { key: 'hitStop', label: 'Trefferstopp', hint: 'Zeit hält bei schweren Treffern kurz an' },
  { key: 'slowMotion', label: 'Zeitlupe', hint: 'Welt rollt vor der Auswahl aus' },
  { key: 'vibration', label: 'Vibration', hint: 'Nur auf Geräten, die es können' },
  { key: 'damageNumbers', label: 'Schadenszahlen', hint: 'Trefferwerte über Kontakten anzeigen' },
  { key: 'leftHanded', label: 'Linkshänder', hint: 'Manöver-Taste links, Lenkung rechts' },
  { key: 'colorblind', label: 'Farbkontrast', hint: 'Palette für Rot-Grün-Sehschwäche' },
];

const listeners = new Set();

export function onSettingChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function setSetting(key, value) {
  if (!(key in DEFAULTS)) return;
  if (key === 'volume') {
    settings[key] = Number(value) || DEFAULTS.volume;
  } else {
    settings[key] = !!value;
  }
  writeLocal(KEY, settings);
  for (const fn of listeners) fn(key, settings[key]);
}

export function toggleSetting(key) {
  if (key === 'volume') {
    const idx = VOLUME_STEPS.findIndex((s) => Math.abs(s.value - settings.volume) < 0.05);
    const next = VOLUME_STEPS[(idx + 1) % VOLUME_STEPS.length];
    setSetting('volume', next.value);
    return settings.volume;
  }
  setSetting(key, !settings[key]);
  return settings[key];
}

export function volumeLabel(val) {
  const step = VOLUME_STEPS.find((s) => Math.abs(s.value - val) < 0.08);
  return step ? step.label : `${Math.round(val * 100)} %`;
}

/** Einzige Stelle, an der vibriert wird — respektiert die Einstellung. */
export function vibrate(pattern) {
  if (!settings.vibration) return;
  navigator.vibrate?.(pattern);
}
