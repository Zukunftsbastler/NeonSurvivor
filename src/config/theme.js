/**
 * Art Direction — Hafenradar.
 *
 * Das Spiel zeigt einen Radarschirm der Hafenwache. Der Spieler ist ein Signal,
 * Gegner sind Kontakte. Daraus leiten sich Palette, Formen und Vokabular ab —
 * alles hier an einer Stelle, damit die Festlegung durchgehalten wird.
 *
 * Die Palette hat genau fünf Rollen. Volle Sättigung ist ALARM vorbehalten;
 * dadurch trägt sie Bedeutung, statt nur laut zu sein.
 */

const STANDARD_PALETTE = {
  /** Schirmhintergrund. */
  screen: '#02070a',
  /** Rasterringe und Peilstriche. */
  grid: '#0c2a24',
  /** Helle Rasterlinien (jeder vierte Ring). */
  gridMajor: '#12463a',
  /** Eigenes Signal, Systemtext, Aufbauten. */
  system: '#3dfb87',
  /** Fremde Kontakte. Gefahr, aber neutral. */
  contact: '#ffb000',
  /** Aufgefasste Signale (XP), Belohnung. */
  salvage: '#d8fff0',
  /** Nur für unmittelbare Bedrohung: Rumpfschaden, Leitschiffe. */
  alarm: '#ff3b30',
  /** Gedämpftes Grün für UI-Rahmen und Sekundärtext. */
  chrome: '#5f8f7c',
};

const COLORBLIND_PALETTE = {
  screen: '#02070d',
  grid: '#0d2638',
  gridMajor: '#18425e',
  system: '#4de8ff',
  contact: '#ffd166',
  salvage: '#e8faff',
  alarm: '#ff4d94',
  chrome: '#739bb5',
};

export const PALETTE = { ...STANDARD_PALETTE };

export function applyColorblindPalette(enabled) {
  Object.assign(PALETTE, enabled ? COLORBLIND_PALETTE : STANDARD_PALETTE);
  if (typeof document !== 'undefined') {
    document.body?.classList.toggle('is-colorblind', !!enabled);
  }
}

/** Anzeigename. Eine Zeile — bewusst leicht austauschbar. */
export const TITLE = 'SEEGANG';
export const SUBTITLE = 'Radarwache — Hafenrevier';

/**
 * Schriften. Bewusst systemeigen: kein externer Font-Request, also
 * keine Drittlandübermittlung und kein blockierender Ladepfad auf Mobilfunk.
 */
export const FONT_UI =
  'ui-monospace, SFMono-Regular, "SF Mono", Menlo, Consolas, "Liberation Mono", monospace';

/** Radar-Sweep: Umlaufdauer in Millisekunden. */
export const SWEEP_PERIOD_MS = 3400;

/**
 * Kontakte außerhalb des Sweeps bleiben sichtbar, nur gedämpft.
 */
export const SWEEP_MIN_ALPHA = 0.42;
