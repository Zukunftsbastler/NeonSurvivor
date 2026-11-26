/**
 * Start-, Pausen- und Abschlussbildschirm inkl. Fahrzeugauswahl.
 */

import { state, SCREEN } from '../core/state.js';
import {
  recordScore, sanitizeName, loadNickname, saveNickname,
  loadShipId, saveShipId, loadShipRecords,
} from '../core/storage.js';
import { SHIPS, DEFAULT_SHIP_ID, shipById } from '../config/ships.js';
import { resetInput } from '../core/input.js';
import { refreshLogbook } from './logbook.js';
import { sfxUiTick } from '../audio/sfx.js';

let el = null;
let onStart = null;
let onResume = null;
let onQuit = null;
let selectedShipId = DEFAULT_SHIP_ID;

function renderShipPicker() {
  if (!el?.shipPicker) return;
  const records = loadShipRecords();

  el.shipPicker.innerHTML = SHIPS.map((ship) => {
    const active = ship.id === selectedShipId;
    const best = records[ship.id];
    return `
      <button
        type="button"
        class="ship-card${active ? ' is-selected' : ''}"
        role="radio"
        aria-checked="${active}"
        data-ship="${ship.id}"
      >
        <span class="ship-head">
          <span class="ship-name">${escapeHtml(ship.name)}</span>
          <span class="ship-role">${escapeHtml(ship.role)}</span>
        </span>
        <span class="ship-summary">${escapeHtml(ship.summary)}</span>
        ${best ? `<span class="ship-best">Rekord: ${best.toLocaleString('de-DE')}</span>` : ''}
      </button>`;
  }).join('');
}

export function initScreens(handlers) {
  onStart = handlers.onStart;
  onResume = handlers.onResume;
  onQuit = handlers.onQuit;

  selectedShipId = loadShipId(DEFAULT_SHIP_ID);

  el = {
    start: document.getElementById('startScreen'),
    pause: document.getElementById('pauseScreen'),
    over: document.getElementById('gameOverScreen'),
    shipPicker: document.getElementById('shipPicker'),
    nickname: document.getElementById('nicknameInput'),
    finalScore: document.getElementById('finalScore'),
    finalTime: document.getElementById('finalTime'),
    finalLevel: document.getElementById('finalLevel'),
    finalKills: document.getElementById('finalKills'),
    finalPacts: document.getElementById('finalPacts'),
    board: document.getElementById('leaderboardList'),
    boardNote: document.getElementById('boardNote'),
  };

  el.nickname.value = loadNickname();
  renderShipPicker();

  el.shipPicker?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-ship]');
    if (!btn) return;
    selectedShipId = btn.dataset.ship;
    saveShipId(selectedShipId);
    sfxUiTick();
    renderShipPicker();
  });

  el.nickname.addEventListener('input', () => {
    el.nickname.value = el.nickname.value.toUpperCase();
  });

  const launch = () => {
    const name = sanitizeName(el.nickname.value);
    saveNickname(name);
    el.start.classList.add('hidden');
    el.over.classList.add('hidden');
    onStart?.(name, shipById(selectedShipId));
  };

  document.getElementById('startBtn').addEventListener('click', launch);
  document.getElementById('quickRestartBtn')?.addEventListener('click', launch);

  document.getElementById('pauseBtn').addEventListener('click', () => showPause());
  document.getElementById('resumeBtn').addEventListener('click', () => {
    hidePause();
    onResume?.();
  });
  document.getElementById('quitBtn').addEventListener('click', () => {
    hidePause();
    renderShipPicker();
    onQuit?.();
  });

  document.getElementById('restartBtn').addEventListener('click', () => {
    el.over.classList.add('hidden');
    renderShipPicker();
    onQuit?.();
  });
}

export function showPause() {
  if (state.screen !== SCREEN.PLAY || state.dyingUntil > 0) return;
  state.screen = SCREEN.PAUSE;
  state.paused = true;
  resetInput();
  refreshLogbook();
  el.pause.classList.remove('hidden');
}

export function hidePause() {
  el.pause.classList.add('hidden');
}

export function isPauseVisible() {
  return el && !el.pause.classList.contains('hidden');
}

function renderLeaderboard(entries, currentTs) {
  if (!entries.length) {
    el.board.innerHTML = '<li class="board-empty">Noch keine Einträge.</li>';
    return;
  }

  el.board.innerHTML = entries
    .map((entry, i) => {
      const classes = ['board-row'];
      if (i === 0) classes.push('is-first');
      if (entry.ts === currentTs) classes.push('is-current');
      const shipName = entry.ship ? shipById(entry.ship).name : null;
      const metaParts = [shipName, entry.time, entry.level ? `St.${entry.level}` : null].filter(Boolean);
      const meta = metaParts.length
        ? `<span class="board-meta">${escapeHtml(metaParts.join(' · '))}</span>`
        : '';
      return `
        <li class="${classes.join(' ')}">
          <span class="board-rank">${String(i + 1).padStart(2, '0')}</span>
          <span class="board-name">${escapeHtml(entry.name)}${meta}</span>
          <span class="board-score">${Number(entry.score).toLocaleString('de-DE')}</span>
        </li>`;
    })
    .join('');
}

function rankNote(rank, total) {
  if (!rank) return '';
  if (rank === 1) return total > 1 ? 'Neuer Rekord auf diesem Gerät!' : 'Deine erste Fahrt auf diesem Gerät.';
  if (rank <= 10) return `Platz ${rank} auf diesem Gerät.`;
  return 'Diesmal nicht unter den besten zehn.';
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[c]);
}

export function showGameOver(stats) {
  el.over.classList.remove('hidden');
  el.finalScore.textContent = Math.floor(state.score).toLocaleString('de-DE');
  el.finalTime.textContent = stats.time;
  el.finalLevel.textContent = String(stats.level);
  el.finalKills.textContent = String(stats.kills);
  el.finalPacts.textContent = String(state.activePacts.length);

  const { entries, rank, ts } = recordScore(state.nickname, state.score, {
    ship: state.shipId,
    time: stats.time,
    level: stats.level,
  });
  renderLeaderboard(entries, ts);
  el.boardNote.textContent = rankNote(rank, entries.length);
}
