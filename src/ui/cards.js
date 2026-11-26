/**
 * Auswahlbildschirme: Ausrüstung (Level-Up) und Wagnisse.
 *
 * Neuauswurf und Streichung haben eigene Kontingente; Streichen ersetzt nur
 * die eine gestrichene Karte statt drei Gratiskarten zu würfeln, und jeder
 * Bildschirm ist gegen Doppelklicks während der Auswahlanimation geschützt.
 */

import { state, SCREEN } from '../core/state.js';
import { world } from '../core/world.js';
import {
  generateUpgradeCards, generateSingleUpgradeCard, countAvailableTypes,
} from '../config/upgrades.js';
import { PACTS } from '../config/pacts.js';
import { PALETTE } from '../config/theme.js';
import { ring, flash, shake } from '../render/juice.js';
import { vibrate } from '../core/settings.js';
import { spawnParticles } from '../entities/fx.js';
import { sfxCardSelect, sfxBanish, sfxReroll, sfxUiTick, sfxPact } from '../audio/sfx.js';
import { refreshLogbook } from './logbook.js';

let cardsEl, levelUpEl, levelUpHeadingEl, rerollBtn, banishBtn, banishHintEl, pactEl, pactListEl, pactSkipBtn;
let currentCards = [];
let currentMinRarity = 0;
let banishMode = false;
let resolving = false;

/** Muss zur Dauer von .is-chosen / .is-dismissed in styles.css passen. */
const CHOICE_ANIM_MS = 320;
let onChosen = null;

export function initCards() {
  levelUpEl = document.getElementById('levelUpScreen');
  levelUpHeadingEl = document.getElementById('levelUpHeading');
  cardsEl = document.getElementById('cardsContainer');
  rerollBtn = document.getElementById('rerollBtn');
  banishBtn = document.getElementById('banishBtn');
  banishHintEl = document.getElementById('banishHint');
  pactEl = document.getElementById('pactScreen');
  pactListEl = document.getElementById('pactList');
  pactSkipBtn = document.getElementById('pactSkipBtn');

  rerollBtn.addEventListener('click', triggerReroll);
  banishBtn.addEventListener('click', toggleBanishMode);
}

function triggerReroll() {
  if (resolving || state.rerolls <= 0) return;
  state.rerolls--;
  banishMode = false;
  sfxReroll();
  currentCards = generateUpgradeCards(world.player, state.banished, 3, currentMinRarity);
  renderCards();
}

function toggleBanishMode() {
  if (resolving || state.banishes <= 0) return;
  if (countAvailableTypes(world.player, state.banished) <= 3) return;
  banishMode = !banishMode;
  sfxUiTick();
  renderCards();
}

function rarityStyle(rarity) {
  return `--rarity:${rarity.color}; --rarity-glow:${rarity.glow};`;
}

function renderCards() {
  cardsEl.innerHTML = '';
  const canBanish =
    state.banishes > 0 && countAvailableTypes(world.player, state.banished) > 3;

  if (!canBanish) banishMode = false;

  banishHintEl.textContent = banishMode
    ? 'Tippe eine Karte, um ihren Typ dauerhaft zu streichen (ersetzt nur diesen Platz).'
    : '';
  banishHintEl.classList.toggle('is-visible', banishMode);

  rerollBtn.disabled = state.rerolls <= 0;
  rerollBtn.querySelector('.count').textContent = String(state.rerolls);

  banishBtn.disabled = !canBanish;
  banishBtn.querySelector('.count').textContent = String(state.banishes);

  currentCards.forEach((card, index) => {
    const node = document.createElement('button');
    node.type = 'button';
    node.className = 'boon-card';
    if (card.rarity.id === 7) node.classList.add('rarity-mahlstrom');
    if (banishMode) node.classList.add('is-banishing');
    node.setAttribute('style', rarityStyle(card.rarity));

    node.classList.add(`kind-${card.kind}`);
    node.innerHTML = `
      <span class="boon-head">
        <span class="boon-kind">${card.kindLabel ?? ''}</span>
        <span class="boon-rarity">${card.rarity.name} <span class="key-hint">${index + 1}</span></span>
      </span>
      <span class="boon-name">${card.name}</span>
      <span class="boon-value">${card.desc}</span>
      <span class="boon-detail">${card.detail ?? ''}</span>
    `;

    node.addEventListener('click', () => {
      if (resolving) return;

      if (banishMode) {
        if (state.banishes <= 0) return;
        state.banishes--;
        state.banished.add(card.id);
        banishMode = false;
        sfxBanish();

        // Nur den einen gestrichenen Platz neu ziehen — keine Gratis-Rerolls.
        const used = new Set(state.banished);
        currentCards.forEach((c, i) => {
          if (i !== index) {
            used.add(c.id);
            if (c.group) used.add(c.group);
          }
        });
        currentCards[index] = generateSingleUpgradeCard(world.player, used, index);
        renderCards();
        return;
      }

      resolving = true;

      card.apply(world.player);
      sfxCardSelect();
      vibrate(14);

      node.classList.add('is-chosen');
      for (const other of cardsEl.children) {
        if (other !== node) other.classList.add('is-dismissed');
      }

      const p = world.player;
      ring(p.x, p.y, 10, 150, card.rarity.color, 620, 3);
      ring(p.x, p.y, 10, 96, PALETTE.salvage, 420, 2);
      flash(card.rarity.color, card.rarity.id >= 5 ? 0.3 : 0.16, 260);
      spawnParticles(p.x, p.y, card.rarity.id >= 5 ? 22 : 12, card.rarity.color, 1.8);
      if (card.rarity.id >= 4) shake(6);

      setTimeout(() => {
        hideLevelUp();
        resolving = false;
        onChosen?.();
      }, CHOICE_ANIM_MS);
    });

    cardsEl.appendChild(node);
  });
}

export function showLevelUp(onDone, opts = {}) {
  onChosen = onDone;
  banishMode = false;
  resolving = false;
  currentMinRarity = opts.minRarityId ?? 0;
  if (levelUpHeadingEl) {
    levelUpHeadingEl.textContent = opts.title ?? 'Neue Ausrüstung';
  }
  refreshLogbook();
  currentCards = generateUpgradeCards(world.player, state.banished, 3, currentMinRarity);
  renderCards();
  levelUpEl.classList.remove('hidden');
}

function hideLevelUp() {
  levelUpEl.classList.add('hidden');
}

// --- Wagnisse ------------------------------------------------------------

/** Fisher-Yates ohne Sortier-Verzerrung. */
function shuffle(list) {
  const arr = [...list];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function showPactOffer(onDone) {
  const available = PACTS.filter((p) => !state.activePacts.includes(p.id));
  if (!available.length) {
    onDone?.();
    return;
  }

  resolving = false;
  refreshLogbook();
  const offer = shuffle(available).slice(0, 3);
  pactListEl.innerHTML = '';

  offer.forEach((pact, index) => {
    const node = document.createElement('button');
    node.type = 'button';
    node.className = 'pact-card';
    node.innerHTML = `
      <span class="boon-head">
        <span class="pact-name">${pact.name}</span>
        <span class="key-hint">${index + 1}</span>
      </span>
      <span class="pact-cost">− ${pact.cost}</span>
      <span class="pact-gain">+ ${pact.gain}</span>
    `;
    node.addEventListener('click', () => {
      if (resolving) return;
      resolving = true;

      state.activePacts.push(pact.id);
      sfxPact();
      vibrate([18, 40, 60]);

      const p = world.player;
      ring(p.x, p.y, 10, 210, PALETTE.contact, 760, 4);
      flash(PALETTE.contact, 0.26, 380);
      shake(9);

      node.classList.add('is-chosen');
      for (const other of pactListEl.children) {
        if (other !== node) other.classList.add('is-dismissed');
      }

      setTimeout(() => {
        hidePact();
        resolving = false;
        onDone?.();
      }, CHOICE_ANIM_MS);
    });
    pactListEl.appendChild(node);
  });

  pactSkipBtn.onclick = () => {
    if (resolving) return;
    resolving = true;
    sfxUiTick();
    hidePact();
    resolving = false;
    onDone?.();
  };

  pactEl.classList.remove('hidden');
}

function hidePact() {
  pactEl.classList.add('hidden');
}

export function hideAllCardScreens() {
  resolving = false;
  hideLevelUp();
  hidePact();
}

/** Tastatur-Kürzel für Desktop-Spieler: 1–3 für Karten/Wagnisse, R/B/Esc. */
export function handleCardShortcut(key) {
  if (resolving) return;

  if (state.screen === SCREEN.LEVELUP) {
    if (key === '1' || key === '2' || key === '3') {
      const btn = cardsEl?.children[Number(key) - 1];
      btn?.click();
    } else if (key === 'r') {
      triggerReroll();
    } else if (key === 'b') {
      toggleBanishMode();
    }
    return;
  }

  if (state.screen === SCREEN.PACT) {
    if (key === '1' || key === '2' || key === '3') {
      const btn = pactListEl?.children[Number(key) - 1];
      btn?.click();
    } else if (key === 'escape') {
      pactSkipBtn?.click();
    }
  }
}
