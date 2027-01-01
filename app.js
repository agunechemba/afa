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
let frame = 0; // current animation frame request
const IDLE_MS = 6000; // one full turn while waiting

// Random number from min (inclusive) to max (exclusive).
const between = (min, max) =>
  min + crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32 * (max - min);
// The coin is drawn with flat 2D transforms. Stacked 3D layers flicker on many phones.
const faces = coin.querySelectorAll('.face');
const edges = [];
const LAYERS = 24;
for (let i = 0; i < LAYERS; i++) {
  const edge = document.createElement('span');
  edge.className = 'edge';
  coin.append(edge);
  edges.push(edge);
}

function render(degrees) {
  const radians = degrees * Math.PI / 180;
  const sin = Math.sin(radians);
  const cos = Math.cos(radians);
  const depth = coin.offsetWidth * 0.1;
  // Never thinner than a sliver, so the edge stays solid side-on.
  const width = (cos < 0 ? -1 : 1) * Math.max(Math.abs(cos), 0.02);
  edges.forEach((edge, i) => {
    const x = (i / (LAYERS - 1) - 0.5) * depth * sin;
    edge.style.transform = `translateX(${x}px) scaleX(${width})`;
  });
  faces.forEach((face, i) => {
    const side = i === 0 ? 1 : -1;
    face.style.visibility = cos * side > 0 ? 'visible' : 'hidden';
    face.style.transform = `translateX(${side * sin * depth / 2}px) scaleX(${Math.abs(cos)})`;
  });
}

// Run draw(elapsed) on every screen refresh for as long as it returns true.
function spin(draw) {
  cancelAnimationFrame(frame);
  let start = null;
  const tick = (now) => {
    if (start === null) start = now;
    if (draw(now - start)) frame = requestAnimationFrame(tick);
  };
  frame = requestAnimationFrame(tick);
}

window.addEventListener('resize', () => render(angle));

// Throw the coin into the air.
function animateThrow(duration) {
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
  const from = angle;
  const duration = between(2200, 3400);
  // Few enough turns that a phone screen can show each one smoothly.
  const target = Math.ceil(from / 360) * 360 + 360 * Math.floor(between(3, 7)) + (yes ? 0 : 180);
  const curve = between(0.85, 1.15); // varies where the spin is fastest
  angle = target;
  spin((elapsed) => {
    const p = Math.min(elapsed / duration, 1);
    const eased = (1 - Math.cos(Math.PI * p ** curve)) / 2;
    render(p < 1 ? from + (target - from) * eased : target);
    return p < 1;
  });
  if (flight.animate) animateThrow(duration);
  // Saved at once, so closing or reloading does not skip the rest.
  const until = Date.now() + duration + REST_MS;
  try {
    localStorage.setItem(STORE, JSON.stringify({ yes, until }));
  } catch (error) { /* storage blocked: the rest lasts until reload */ }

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
  const from = angle;
  spin((elapsed) => {
    angle = from + 360 * elapsed / IDLE_MS;
    render(angle);
    return true;
  });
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
  render(angle);
  result.textContent = saved.yes ? 'Yes' : 'No';
  rest(saved.until);
} else if (secure) {
  angle = between(0, 1) < 0.5 ? 0 : 180;
  render(angle);
  startIdle();
}

// Offline support needs https or localhost.
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js')
      .catch((error) => console.warn('Offline support unavailable:', error));
  });
}
