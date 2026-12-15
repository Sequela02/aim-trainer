// The page around the Accord rules: drawing, input, randomness and timing.
// Every change to the round goes through the generated, proved `Round` machine.
import { start, spawn, shoot, tick, nextHitPoints } from "./generated/round.js";

const ARENA_W = 1000;
const ARENA_H = 625;
const HUD_SPACE = 92;
const MIN_GAP = 140; // units between consecutive targets, so the next one makes you move

const SIZES = { small: 16, medium: 24, large: 36 };

const canvas = document.getElementById("arena");
const ctx = canvas.getContext("2d");
const body = document.body;
const els = {
  menu: document.getElementById("menu"),
  form: document.getElementById("settings"),
  best: document.getElementById("menu-best"),
  countdown: document.getElementById("countdown"),
  count: document.getElementById("count"),
  hud: document.getElementById("hud"),
  time: document.getElementById("hud-time"),
  score: document.getElementById("hud-score"),
  accuracy: document.getElementById("hud-accuracy"),
  streak: document.getElementById("hud-streak"),
  results: document.getElementById("results"),
  resScore: document.getElementById("res-score"),
  resRecord: document.getElementById("res-record"),
  resHits: document.getElementById("res-hits"),
  resAccuracy: document.getElementById("res-accuracy"),
  resStreak: document.getElementById("res-streak"),
  resPace: document.getElementById("res-pace"),
  resPrev: document.getElementById("res-prev"),
  again: document.getElementById("again"),
  change: document.getElementById("change"),
};

let screen = "menu"; // menu | countdown | playing | results
let round = null;
let settings = readSettings();
let view = { s: 1, ox: 0, oy: 0, w: 0, h: 0, dpr: 1 };
let pointer = { x: -1, y: -1, inside: false };
let last = 0;
let carry = 0;
let countdownEnds = 0;
let spawnedAt = 0;
let hitTimes = [];
let effects = [];
let prev = null;

// ---------- settings and records ----------

function readSettings() {
  const data = new FormData(els.form);
  const size = String(data.get("size"));
  return { size, radius: SIZES[size], seconds: Number(data.get("seconds")) };
}

function recordKey(s) {
  return `aim-trainer:best:${s.size}:${s.seconds}`;
}

function readRecord(s) {
  try {
    const value = Number(localStorage.getItem(recordKey(s)));
    return Number.isInteger(value) && value > 0 ? value : 0;
  } catch {
    return 0;
  }
}

function writeRecord(s, score) {
  try {
    localStorage.setItem(recordKey(s), String(score));
  } catch {
    // Storage blocked: the record lasts for this visit only.
  }
}

function showMenuRecord() {
  const best = readRecord(settings);
  els.best.textContent = best > 0 ? `Best at this setting: ${best.toLocaleString()}` : "No score at this setting yet";
}

// ---------- screens ----------

function show(next) {
  screen = next;
  body.dataset.screen = next;
  els.menu.hidden = next !== "menu";
  els.countdown.hidden = next !== "countdown";
  els.hud.hidden = !(next === "playing" || next === "countdown");
  els.results.hidden = next !== "results";
  if (next === "menu") {
    showMenuRecord();
    els.form.querySelector("button[type=submit]").focus({ preventScroll: true });
  }
  if (next === "results") els.again.focus({ preventScroll: true });
}

function beginCountdown() {
  settings = readSettings();
  round = start(settings.radius, settings.seconds);
  hitTimes = [];
  effects = [];
  prev = null;
  carry = 0;
  countdownEnds = performance.now() + 2400;
  renderHud();
  show("countdown");
}

function beginPlay() {
  last = performance.now();
  placeTarget(last);
  show("playing");
}

function finish() {
  const before = readRecord(settings);
  const isRecord = round.score > before;
  if (isRecord) writeRecord(settings, round.score);

  els.resScore.textContent = round.score.toLocaleString();
  els.resRecord.hidden = !isRecord;
  els.resHits.textContent = `${round.hits} / ${round.shots}`;
  els.resAccuracy.textContent = accuracyText();
  els.resStreak.textContent = String(round.bestStreak);
  els.resPace.textContent = hitTimes.length
    ? `${Math.round(hitTimes.reduce((a, b) => a + b, 0) / hitTimes.length)} ms`
    : "—";
  els.resPrev.textContent = isRecord
    ? before > 0 ? `Previous best ${before.toLocaleString()}` : "First score at this setting"
    : `Best ${before.toLocaleString()}`;
  show("results");
}

// ---------- the round ----------

function randomInt(low, high) {
  return low + Math.floor(Math.random() * (high - low + 1));
}

function placeTarget(now) {
  const r = round.radius;
  let x = 0;
  let y = 0;
  for (let attempt = 0; attempt < 12; attempt++) {
    x = randomInt(r, ARENA_W - r);
    y = randomInt(r, ARENA_H - r);
    if (!prev || Math.hypot(x - prev.x, y - prev.y) >= MIN_GAP) break;
  }
  round = spawn(round, x, y);
  prev = { x, y };
  spawnedAt = now;
}

function fire(ux, uy, now) {
  if (round.phase !== "running" || round.shots >= 1000000) return;
  const before = round;
  const worth = nextHitPoints(round);
  round = shoot(round, ux, uy);
  if (round.hits > before.hits) {
    hitTimes.push(now - spawnedAt);
    effects.push({ kind: "hit", x: before.targetX, y: before.targetY, r: before.radius, at: now, points: worth });
    placeTarget(now);
  } else {
    effects.push({ kind: "miss", x: ux, y: uy, at: now });
  }
  renderHud();
}

function advance(now) {
  // A hidden tab stops frames; capping each frame's step pauses the round instead of skipping it.
  const dt = Math.min(now - last, 100);
  last = now;
  carry += dt;
  while (carry >= 1 && round.phase === "running") {
    const step = Math.min(1000, Math.floor(carry));
    round = tick(round, step);
    carry -= step;
  }
  if (round.phase === "over") finish();
}

function accuracyText() {
  return round.shots === 0 ? "—" : `${Math.round((round.hits / round.shots) * 100)}%`;
}

function renderHud() {
  const seconds = round.timeLeftMs / 1000;
  els.time.textContent = seconds >= 10 ? seconds.toFixed(0) : seconds.toFixed(1);
  els.time.dataset.low = String(round.timeLeftMs <= 5000 && screen === "playing");
  els.score.textContent = round.score.toLocaleString();
  els.accuracy.textContent = accuracyText();
  els.streak.textContent = String(round.streak);
}

// ---------- drawing ----------

const easeOut = (t) => 1 - Math.pow(2, -10 * Math.min(Math.max(t, 0), 1));

function resize() {
  const dpr = window.devicePixelRatio || 1;
  const w = window.innerWidth;
  const h = window.innerHeight;
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  const availH = h - HUD_SPACE - 28;
  const s = Math.max(0.2, Math.min((w - 48) / ARENA_W, availH / ARENA_H));
  view = { s, ox: (w - ARENA_W * s) / 2, oy: HUD_SPACE + (availH - ARENA_H * s) / 2, w, h, dpr };
}

function toUnits(clientX, clientY) {
  return { x: (clientX - view.ox) / view.s, y: (clientY - view.oy) / view.s };
}

function draw(now) {
  const { s, ox, oy, dpr } = view;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, view.w, view.h);

  // The range: a slightly lifted floor with a hairline edge.
  ctx.fillStyle = "#11141a";
  ctx.fillRect(ox, oy, ARENA_W * s, ARENA_H * s);
  ctx.strokeStyle = "#232a35";
  ctx.lineWidth = 1;
  ctx.strokeRect(ox + 0.5, oy + 0.5, ARENA_W * s - 1, ARENA_H * s - 1);

  if (!round) return;
  ctx.save();
  ctx.translate(ox, oy);
  ctx.scale(s, s);

  if (screen === "playing" && round.hasTarget) {
    const grow = 0.72 + 0.28 * easeOut((now - spawnedAt) / 140);
    drawTarget(round.targetX, round.targetY, round.radius * grow, 1);
  }

  effects = effects.filter((e) => now - e.at < 600);
  for (const e of effects) {
    const t = (now - e.at) / (e.kind === "hit" ? 260 : 320);
    if (e.kind === "hit") {
      if (t < 1) {
        ctx.strokeStyle = `rgba(255, 122, 77, ${1 - t})`;
        ctx.lineWidth = 3 / s + 2 * (1 - t);
        ctx.beginPath();
        ctx.arc(e.x, e.y, e.r * (1 + 0.7 * easeOut(t)), 0, Math.PI * 2);
        ctx.stroke();
      }
      const lt = (now - e.at) / 600;
      ctx.fillStyle = `rgba(232, 236, 241, ${1 - lt})`;
      ctx.font = `700 ${18}px "Barlow Condensed", sans-serif`;
      ctx.textAlign = "center";
      ctx.fillText(`+${e.points}`, e.x, e.y - e.r - 8 - 22 * easeOut(lt));
    } else if (t < 1) {
      ctx.strokeStyle = `rgba(138, 148, 163, ${0.9 * (1 - t)})`;
      ctx.lineWidth = 1.5 / s;
      const k = 5;
      ctx.beginPath();
      ctx.moveTo(e.x - k, e.y - k);
      ctx.lineTo(e.x + k, e.y + k);
      ctx.moveTo(e.x + k, e.y - k);
      ctx.lineTo(e.x - k, e.y + k);
      ctx.stroke();
    }
  }
  ctx.restore();

  if (screen === "playing" && pointer.inside) drawCrosshair(pointer.x, pointer.y);
}

function drawTarget(x, y, r, alpha) {
  ctx.globalAlpha = alpha;
  ctx.fillStyle = "#ff5b2e";
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#ffb199";
  ctx.lineWidth = Math.max(1.5, r * 0.08);
  ctx.beginPath();
  ctx.arc(x, y, r * 0.62, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = "#ffe3d9";
  ctx.beginPath();
  ctx.arc(x, y, Math.max(2, r * 0.16), 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;
}

function drawCrosshair(x, y) {
  const gap = 5;
  const len = 9;
  const segments = [
    [x - gap - len, y, x - gap, y],
    [x + gap, y, x + gap + len, y],
    [x, y - gap - len, x, y - gap],
    [x, y + gap, x, y + gap + len],
  ];
  ctx.lineCap = "round";
  for (const [color, width] of [["rgba(5, 6, 8, 0.85)", 4], ["#e8ecf1", 2]]) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    for (const [a, b, c, d] of segments) {
      ctx.moveTo(a, b);
      ctx.lineTo(c, d);
    }
    ctx.stroke();
  }
  ctx.fillStyle = "#e8ecf1";
  ctx.fillRect(x - 1, y - 1, 2, 2);
}

function frame(now) {
  if (screen === "countdown") {
    const left = Math.ceil((countdownEnds - now) / 800);
    els.count.textContent = String(Math.max(left, 1));
    if (now >= countdownEnds) beginPlay();
  }
  if (screen === "playing") {
    advance(now);
    if (screen === "playing") renderHud();
  }
  draw(now);
  requestAnimationFrame(frame);
}

// ---------- input ----------

canvas.addEventListener("pointerdown", (event) => {
  if (screen !== "playing" || event.button !== 0) return;
  event.preventDefault();
  const u = toUnits(event.clientX, event.clientY);
  const x = Math.round(u.x);
  const y = Math.round(u.y);
  if (x < 0 || x > ARENA_W || y < 0 || y > ARENA_H) return; // outside the range: not a shot
  fire(x, y, performance.now());
});

window.addEventListener("pointermove", (event) => {
  pointer = { x: event.clientX, y: event.clientY, inside: true };
});
document.addEventListener("pointerleave", () => {
  pointer.inside = false;
});
canvas.addEventListener("contextmenu", (event) => event.preventDefault());

els.form.addEventListener("submit", (event) => {
  event.preventDefault();
  beginCountdown();
});
els.form.addEventListener("change", () => {
  settings = readSettings();
  showMenuRecord();
});
els.again.addEventListener("click", beginCountdown);
els.change.addEventListener("click", () => show("menu"));

window.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && (screen === "playing" || screen === "countdown")) {
    round = null;
    show("menu");
  } else if (event.key === " " && screen === "results" && document.activeElement === document.body) {
    event.preventDefault();
    beginCountdown();
  }
});

window.addEventListener("resize", resize);
resize();
show("menu");
requestAnimationFrame(frame);
