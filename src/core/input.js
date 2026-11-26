/**
 * Eingabe für Touch (führend) und Tastatur (Zweitweg).
 *
 * Floating Joystick: Wandert der Daumen über den Maximalradius hinaus, zieht
 * der Anker sanft nach — schnelle Kehrtwenden brauchen dadurch keinen langen
 * Rückweg über den Bildschirm.
 */

import { state, SCREEN } from './state.js';

export const input = {
  keys: Object.create(null),
  joystick: { active: false, x: 0, y: 0, originX: 0, originY: 0, id: null },
  dash: false,
};

const JOY_MAX_DIST = 48;

let controlsEl = null;
let stickBase = null;
let stickKnob = null;

/** Normierter Bewegungsvektor, Länge ≤ 1. */
export function getMoveVector() {
  if (input.joystick.active) {
    return { x: input.joystick.x, y: input.joystick.y };
  }

  let x = 0;
  let y = 0;
  if (input.keys.w || input.keys.arrowup) y -= 1;
  if (input.keys.s || input.keys.arrowdown) y += 1;
  if (input.keys.a || input.keys.arrowleft) x -= 1;
  if (input.keys.d || input.keys.arrowright) x += 1;

  const len = Math.hypot(x, y);
  if (len > 1) {
    x /= len;
    y /= len;
  }
  return { x, y };
}

export function resetInput() {
  input.keys = Object.create(null);
  input.dash = false;
  input.joystick.active = false;
  input.joystick.id = null;
  input.joystick.x = 0;
  input.joystick.y = 0;
  removeJoystickVisual();
}

function createJoystickVisual(x, y) {
  removeJoystickVisual();

  stickBase = document.createElement('div');
  stickBase.className = 'joystick-base joystick-part';
  stickBase.style.left = `${x}px`;
  stickBase.style.top = `${y}px`;

  stickKnob = document.createElement('div');
  stickKnob.className = 'joystick-knob joystick-part';
  stickKnob.style.left = `${x}px`;
  stickKnob.style.top = `${y}px`;

  controlsEl.append(stickBase, stickKnob);
}

function removeJoystickVisual() {
  stickBase = null;
  stickKnob = null;
  document.querySelectorAll('.joystick-part').forEach((el) => el.remove());
}

function updateJoystickVector(cx, cy) {
  let dx = cx - input.joystick.originX;
  let dy = cy - input.joystick.originY;
  const dist = Math.hypot(dx, dy);

  if (dist > JOY_MAX_DIST) {
    // Floating Joystick: Anker zieht nach, damit Richtungswechsel sofort greifen.
    const nx = dx / dist;
    const ny = dy / dist;
    input.joystick.originX = cx - nx * JOY_MAX_DIST;
    input.joystick.originY = cy - ny * JOY_MAX_DIST;
    dx = nx * JOY_MAX_DIST;
    dy = ny * JOY_MAX_DIST;
    if (stickBase) {
      stickBase.style.left = `${input.joystick.originX}px`;
      stickBase.style.top = `${input.joystick.originY}px`;
    }
    if (stickKnob) {
      stickKnob.style.left = `${input.joystick.originX}px`;
      stickKnob.style.top = `${input.joystick.originY}px`;
    }
  }

  input.joystick.x = dx / JOY_MAX_DIST;
  input.joystick.y = dy / JOY_MAX_DIST;
  if (stickKnob) stickKnob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
}

function releaseJoystick() {
  input.joystick.active = false;
  input.joystick.id = null;
  input.joystick.x = 0;
  input.joystick.y = 0;
  removeJoystickVisual();
}

function isTypingTarget(target) {
  if (!target) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || target.isContentEditable;
}

export function initInput({ controls, dashButton, pauseButton, onPause, onKeyShortcut }) {
  controlsEl = controls;

  pauseButton?.addEventListener('touchstart', (e) => e.stopPropagation(), { passive: true });

  window.addEventListener('keydown', (e) => {
    const key = e.key.toLowerCase();

    // In Textfeldern (z. B. Rufzeichen) darf die Spielsteuerung keine Tasten schlucken.
    if (isTypingTarget(e.target)) return;

    if (state.screen === SCREEN.PLAY && !state.paused) {
      input.keys[key] = true;
      if (e.code === 'Space') {
        input.dash = true;
        e.preventDefault();
      }
      if (!e.repeat && (key === 'escape' || key === 'p')) {
        onPause?.();
      }
      return;
    }

    if (state.screen === SCREEN.PAUSE && !e.repeat && (key === 'escape' || key === 'p')) {
      onPause?.();
      return;
    }

    if (!e.repeat) onKeyShortcut?.(key, e);
  });

  window.addEventListener('keyup', (e) => {
    input.keys[e.key.toLowerCase()] = false;
    if (e.code === 'Space') input.dash = false;
  });

  // Verliert das Fenster den Fokus, bleiben sonst Tasten "gedrückt".
  window.addEventListener('blur', resetInput);

  const pressDash = (e) => {
    e.preventDefault();
    e.stopPropagation();
    input.dash = true;
  };
  const releaseDash = (e) => {
    e.preventDefault();
    e.stopPropagation();
    input.dash = false;
  };

  dashButton.addEventListener('touchstart', pressDash, { passive: false });
  dashButton.addEventListener('touchend', releaseDash, { passive: false });
  dashButton.addEventListener('touchcancel', releaseDash, { passive: false });
  dashButton.addEventListener('mousedown', pressDash);
  dashButton.addEventListener('mouseup', releaseDash);
  dashButton.addEventListener('mouseleave', releaseDash);

  controls.addEventListener(
    'touchstart',
    (e) => {
      // Überall außerhalb des Manöver-Knopfs darf der Joystick ansetzen —
      // damit funktioniert Einhand-, Zweihand- und Linkshänder-Bedienung gleich gut.
      for (const t of e.changedTouches) {
        if (!input.joystick.active) {
          input.joystick.id = t.identifier;
          input.joystick.active = true;
          input.joystick.originX = t.clientX;
          input.joystick.originY = t.clientY;
          input.joystick.x = 0;
          input.joystick.y = 0;
          createJoystickVisual(t.clientX, t.clientY);
        }
      }
    },
    { passive: false },
  );

  controls.addEventListener(
    'touchmove',
    (e) => {
      e.preventDefault();
      for (const t of e.changedTouches) {
        if (t.identifier === input.joystick.id) updateJoystickVector(t.clientX, t.clientY);
      }
    },
    { passive: false },
  );

  const endTouch = (e) => {
    for (const t of e.changedTouches) {
      if (t.identifier === input.joystick.id) releaseJoystick();
    }
  };

  controls.addEventListener('touchend', endTouch);
  controls.addEventListener('touchcancel', endTouch);
}
