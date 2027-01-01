'use strict';

const button = document.getElementById('toss');
const flight = document.getElementById('flight');
const coin = document.getElementById('coin');
const result = document.getElementById('result');
const fill = document.getElementById('fill');
const secure = Boolean(window.crypto && crypto.getRandomValues);

const HOLD_MS = 800;
const REST_MS = 3 * 60 * 1000;
const STORE = 'ifa-rest';

let busy = false; // casting or resting
let heldSince = null;
let holdTimer = null;
let angle = 0;
let idle = null; // slow spin before the first toss
const IDLE_MS = 6000; // one full turn

// Random number from min (inclusive) to max (exclusive).
const between = (min, max) =>
  min + crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32 * (max - min);
const turn = (degrees) => `rotateY(${degrees}deg)`;

// Thin discs stacked between the two faces make the coin's thickness.
const LAYERS = 24;
for (let i = 0; i < LAYERS; i++) {
  const layer = document.createElement('span');
  layer.className = 'edge';
  layer.style.transform = `translateZ(calc(var(--depth) * ${i / (LAYERS - 1) - 0.5}))`;
  coin.append(layer);
}
coin.style.transform = turn(0);

// Spin the coin at an uneven pace and throw it into the air.
function animateToss(from, to, duration) {
  const steps = Array.from({ length: 8 }, (_, i) => between(0.2, 1.8) * (1 - i / 10));
  const total = steps.reduce((sum, step) => sum + step, 0);
  let done = 0;
  const frames = [{ transform: turn(from), offset: 0 }];
  steps.forEach((step, i) => {
    done += step;
    const degrees = i === steps.length - 1 ? to : from + (to - from) * done / total;
    frames.push({ transform: turn(degrees), offset: (i + 1) / steps.length });
  });
  coin.animate(frames, { duration });

  const rest = 'translate(0, 0) rotate(0deg) scale(1)';
  const peak = `translate(${between(-10, 10)}vw, ${-between(8, 22)}vh) ` +
    `rotate(${between(-30, 30)}deg) scale(${between(1.05, 1.25)})`;
  flight.animate([
    { transform: rest, easing: 'ease-out' },
    { transform: peak, offset: between(0.4, 0.6), easing: 'ease-in' },
    { transform: rest, offset: 0.86 },
    { transform: `translateY(${-between(1, 4)}vh)`, offset: 0.93 },
    { transform: 'translate(0, 0)' }
  ], { duration });
}

function toss() {
  if (!secure) {
    result.textContent = 'Secure randomness unavailable';
    return;
  }
  busy = true;
  show('casting');
  result.textContent = '';

  const yes = (crypto.getRandomValues(new Uint8Array(1))[0] & 1) === 1;
  // Carry on from wherever the slow spin has reached.
  if (idle) {
    angle += 360 * ((idle.currentTime || 0) % IDLE_MS) / IDLE_MS;
    idle.cancel();
    idle = null;
  }
  const from = angle;
  const duration = coin.animate ? between(1400, 3400) : 0;
  angle = Math.ceil(angle / 360) * 360 + 360 * Math.floor(between(4, 13)) + (yes ? 0 : 180);
  coin.style.transform = turn(angle);
  // Saved at once, so closing or reloading does not skip the rest.
  const until = Date.now() + duration + REST_MS;
  try {
    localStorage.setItem(STORE, JSON.stringify({ yes, until }));
  } catch (error) { /* storage blocked: the rest lasts until reload */ }
  if (coin.animate) animateToss(from, angle, duration);

  setTimeout(() => {
    result.textContent = yes ? 'Yes' : 'No';
    rest(until);
    if (navigator.vibrate) navigator.vibrate(30);
  }, duration);
}

// The picture cue under the coin follows this state.
function show(state) {
  document.body.dataset.state = state;
}

// Slow spin while waiting for a question.
function startIdle() {
  if (!coin.animate) return;
  idle = coin.animate(
    [{ transform: turn(angle) }, { transform: turn(angle + 360) }],
    { duration: IDLE_MS, iterations: Infinity }
  );
}

// Count down, then wake the coin for the next question.
function rest(until) {
  const left = Math.ceil(Math.min(until - Date.now(), REST_MS) / 1000);
  if (left <= 0) {
    busy = false;
    result.textContent = '';
    show('ready');
    startIdle();
    return;
  }
  show('resting');
  fill.style.transform = `scaleX(${Math.min(1, (until - Date.now()) / REST_MS)})`;
  setTimeout(() => rest(until), 500);
}

function startHold() {
  if (busy || heldSince !== null) return;
  heldSince = performance.now();
  button.classList.add('holding');
  fill.style.transform = '';
  show('holding');
  holdTimer = setTimeout(() => show('release'), HOLD_MS);
}

// A release casts the coin only after a full hold.
function endHold(cast) {
  if (heldSince === null) return;
  const held = performance.now() - heldSince;
  heldSince = null;
  clearTimeout(holdTimer);
  button.classList.remove('holding');
  if (cast && held >= HOLD_MS) toss();
  else show('ready');
}

const isCastKey = (event) => event.key === 'Enter' || event.key === ' ';

button.addEventListener('pointerdown', (event) => {
  if (event.button !== 0) return;
  button.setPointerCapture(event.pointerId);
  startHold();
});
button.addEventListener('pointerup', () => endHold(true));
button.addEventListener('pointercancel', () => endHold(false));
button.addEventListener('blur', () => endHold(false));
button.addEventListener('contextmenu', (event) => event.preventDefault());
button.addEventListener('keydown', (event) => {
  if (!isCastKey(event)) return;
  event.preventDefault();
  if (!event.repeat) startHold();
});
button.addEventListener('keyup', (event) => {
  if (isCastKey(event)) endHold(true);
});

let saved = null;
try {
  saved = JSON.parse(localStorage.getItem(STORE));
} catch (error) { /* nothing saved */ }
const left = saved ? saved.until - Date.now() : 0;

if (left > 0 && left <= REST_MS + 5000) {
  busy = true;
  angle = saved.yes ? 0 : 180;
  coin.style.transform = turn(angle);
  result.textContent = saved.yes ? 'Yes' : 'No';
  rest(saved.until);
} else if (secure) {
  angle = between(0, 1) < 0.5 ? 0 : 180;
  coin.style.transform = turn(angle);
  startIdle();
}

// Offline support needs https or localhost.
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js')
      .catch((error) => console.warn('Offline support unavailable:', error));
  });
}
