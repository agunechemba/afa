'use strict';

const button = document.getElementById('toss');
const flight = document.getElementById('flight');
const coin = document.getElementById('coin');
const result = document.getElementById('result');
const secure = Boolean(window.crypto && crypto.getRandomValues);

let busy = false;
let angle = 0;
let idle = null; // slow spin before the first toss
const IDLE_MS = 6000; // one full turn

// Random number from min (inclusive) to max (exclusive).
const between = (min, max) =>
  min + crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32 * (max - min);
// The slight tilt keeps the coin's edge in view.
const turn = (degrees) => `rotateX(12deg) rotateY(${degrees}deg)`;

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
  if (busy) return;
  if (!secure) {
    result.textContent = 'Secure randomness unavailable';
    return;
  }
  busy = true;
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
  if (coin.animate) animateToss(from, angle, duration);

  setTimeout(() => {
    result.textContent = yes ? 'Yes' : 'No';
    busy = false;
    if (navigator.vibrate) navigator.vibrate(30);
  }, duration);
}

if (secure) {
  angle = between(0, 1) < 0.5 ? 0 : 180;
  coin.style.transform = turn(angle);
  if (coin.animate) {
    idle = coin.animate(
      [{ transform: turn(angle) }, { transform: turn(angle + 360) }],
      { duration: IDLE_MS, iterations: Infinity }
    );
  }
}
button.addEventListener('click', toss);

// Offline support needs https or localhost.
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js')
      .catch((error) => console.warn('Offline support unavailable:', error));
  });
}
