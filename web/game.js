// The page around the Accord rules: the 3D view, mouse look, randomness and timing.
// Every change to the round goes through the generated, proved `Round` machine,
// which decides each hit from the shot's direction.
import * as THREE from "three";
import { start, spawn, shoot, tick, nextHitPoints } from "./generated/round.ts";

const SIZES = { small: 150, medium: 220, large: 300 }; // target radius, mm
const EYE_HEIGHT = 1.6; // metres above the floor
const H_FOV = 103; // degrees, horizontal
const MIN_GAP = 0.16; // radians between consecutive targets, so the next one makes you turn
const YAW_LIMIT = (75 * Math.PI) / 180;
const PITCH_LIMIT = (60 * Math.PI) / 180;
const SENS_KEY = "aim-trainer:sensitivity";

const canvas = document.getElementById("arena");
const body = document.body;
const els = {
  menu: document.getElementById("menu"),
  form: document.getElementById("settings"),
  best: document.getElementById("menu-best"),
  sens: document.getElementById("sens"),
  sensValue: document.getElementById("sens-value"),
  countdown: document.getElementById("countdown"),
  count: document.getElementById("count"),
  hud: document.getElementById("hud"),
  time: document.getElementById("hud-time"),
  score: document.getElementById("hud-score"),
  accuracy: document.getElementById("hud-accuracy"),
  streak: document.getElementById("hud-streak"),
  crosshair: document.getElementById("crosshair"),
  floaters: document.getElementById("floaters"),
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
let yaw = 0;
let pitch = 0;
let locked = false;
let last = 0;
let carry = 0;
let countdownEnds = 0;
let spawnedAt = 0;
let hitTimes = [];
let effects = [];
let prevAngle = null;

// ---------- the scene ----------

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
renderer.setClearColor(0x0a0c0f);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(70, 1, 0.05, 60);
camera.rotation.order = "YXZ";

// A plain range: the eye at the origin, the floor 1.6 m below it, the back wall 10.5 m away.
const ROOM = { w: 9, h: 4.2, d: 12, back: -10.5 };
const room = new THREE.Mesh(
  new THREE.BoxGeometry(ROOM.w, ROOM.h, ROOM.d),
  new THREE.MeshStandardMaterial({ color: 0x1a1f27, roughness: 0.95, side: THREE.BackSide }),
);
room.position.set(0, -EYE_HEIGHT + ROOM.h / 2, ROOM.back + ROOM.d / 2);
scene.add(room);
const edges = new THREE.LineSegments(
  new THREE.EdgesGeometry(room.geometry),
  new THREE.LineBasicMaterial({ color: 0x2c3440 }),
);
edges.position.copy(room.position);
scene.add(edges);
const floor = new THREE.Mesh(
  new THREE.PlaneGeometry(ROOM.w, ROOM.d),
  new THREE.MeshStandardMaterial({ color: 0x14181e, roughness: 1 }),
);
floor.rotation.x = -Math.PI / 2;
floor.position.set(0, -EYE_HEIGHT + 0.001, ROOM.back + ROOM.d / 2);
scene.add(floor);

// The ground colour lights faces that look down, so the ceiling reads as a surface.
scene.add(new THREE.HemisphereLight(0xdfe6f0, 0xa8b0bc, 1.6));
const key = new THREE.DirectionalLight(0xffffff, 1.4);
key.position.set(2, 5, 3);
scene.add(key);

const targetMaterial = new THREE.MeshStandardMaterial({ color: 0xff5b2e, emissive: 0x5a1400, roughness: 0.45 });
const sphere = new THREE.SphereGeometry(1, 40, 24);
const target = new THREE.Mesh(sphere, targetMaterial);
target.visible = false;
scene.add(target);

// ---------- settings and records ----------

function readSensitivity() {
  try {
    const value = Number(localStorage.getItem(SENS_KEY));
    return value >= 0.02 && value <= 0.3 ? value : null;
  } catch {
    return null;
  }
}

function readSettings() {
  const data = new FormData(els.form);
  const size = String(data.get("size"));
  return {
    size,
    radius: SIZES[size],
    seconds: Number(data.get("seconds")),
    sens: Number(els.sens.value),
  };
}

function showSensitivity() {
  els.sensValue.textContent = Number(els.sens.value).toFixed(3);
}

function recordKey(s) {
  return `aim-trainer:best3d:${s.size}:${s.seconds}`;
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
  els.crosshair.hidden = !(next === "playing" || next === "countdown");
  els.results.hidden = next !== "results";
  if (next === "menu") {
    showMenuRecord();
    els.form.querySelector("button[type=submit]").focus({ preventScroll: true });
  }
  if (next === "results") els.again.focus({ preventScroll: true });
  if ((next === "menu" || next === "results") && document.pointerLockElement) document.exitPointerLock();
}

function lockPointer() {
  // Called from a click or a key press, as browsers require. Without the lock the
  // round still plays, steered by the mouse's movement inside the window.
  const request = canvas.requestPointerLock?.({ unadjustedMovement: true });
  if (request && typeof request.catch === "function") request.catch(() => canvas.requestPointerLock()?.catch?.(() => {}));
}

function beginCountdown() {
  settings = readSettings();
  try {
    localStorage.setItem(SENS_KEY, String(settings.sens));
  } catch {
    // Storage blocked: the sensitivity lasts for this visit only.
  }
  round = start(settings.radius, settings.seconds);
  hitTimes = [];
  clearEffects();
  prevAngle = null;
  carry = 0;
  yaw = 0;
  pitch = 0;
  target.visible = false;
  countdownEnds = performance.now() + 2400;
  lockPointer();
  renderHud();
  show("countdown");
}

function beginPlay() {
  last = performance.now();
  placeTarget(last);
  show("playing");
}

function finish() {
  target.visible = false;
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

function quit() {
  round = null;
  target.visible = false;
  clearEffects();
  show("menu");
}

// ---------- the round ----------

function randomInt(low, high) {
  return low + Math.floor(Math.random() * (high - low + 1));
}

function directionTo(x, y, z) {
  const length = Math.hypot(x, y, z);
  return { x: x / length, y: y / length, z: z / length };
}

function placeTarget(now) {
  let dm = null;
  for (let attempt = 0; attempt < 16; attempt++) {
    dm = { x: randomInt(-25, 25), y: randomInt(-12, 12), z: randomInt(-90, -60) };
    if (!prevAngle) break;
    const d = directionTo(dm.x, dm.y, dm.z);
    const angle = Math.acos(Math.min(1, d.x * prevAngle.x + d.y * prevAngle.y + d.z * prevAngle.z));
    if (angle >= MIN_GAP) break;
  }
  round = spawn(round, dm.x, dm.y, dm.z);
  prevAngle = directionTo(dm.x, dm.y, dm.z);
  target.position.set(round.targetX / 1000, round.targetY / 1000, round.targetZ / 1000);
  target.visible = true;
  spawnedAt = now;
}

/**
 * The view's direction as `shoot` takes it: (dx, dy) across for 500 forward.
 * A view past the range `shoot` covers (about 31° sideways, 21° up or down) is
 * held at its edge, which is still well outside every target, so it stays a miss.
 */
function aimVector() {
  const cp = Math.cos(pitch);
  const f = { x: -Math.sin(yaw) * cp, y: Math.sin(pitch), z: -Math.cos(yaw) * cp };
  const k = 500 / -f.z; // f.z < 0: yaw and pitch are limited to less than 90°
  const clamp = (v, limit) => Math.min(limit, Math.max(-limit, Math.round(v)));
  return { x: clamp(f.x * k, 300), y: clamp(f.y * k, 200) };
}

function fire(now) {
  if (round.phase !== "running" || round.shots >= 1000000) return;
  const before = round;
  const worth = nextHitPoints(round);
  const d = aimVector();
  round = shoot(round, d.x, d.y);
  if (round.hits > before.hits) {
    hitTimes.push(now - spawnedAt);
    els.crosshair.dataset.hit = "true";
    effects.push({ kind: "hit", at: now, floater: floater(`+${worth}`) });
    placeTarget(now);
  } else {
    els.crosshair.dataset.miss = "true";
    effects.push({ kind: "miss", at: now });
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

function floater(text) {
  const el = document.createElement("div");
  el.className = "floater num";
  el.textContent = text;
  els.floaters.append(el);
  return el;
}

function clearEffects() {
  for (const e of effects) {
    e.floater?.remove();
  }
  effects = [];
  delete els.crosshair.dataset.miss;
  delete els.crosshair.dataset.hit;
}

function resize() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  const half = Math.tan(((H_FOV / 2) * Math.PI) / 180);
  camera.fov = (2 * Math.atan(half / camera.aspect) * 180) / Math.PI;
  camera.updateProjectionMatrix();
}

function draw(now) {
  camera.rotation.set(pitch, yaw, 0);

  if (target.visible) target.scale.setScalar((round.radius / 1000) * (0.72 + 0.28 * easeOut((now - spawnedAt) / 140)));

  effects = effects.filter((e) => {
    const t = (now - e.at) / (e.kind === "hit" ? 260 : 160);
    if (e.kind === "miss") {
      if (t >= 1) delete els.crosshair.dataset.miss;
      return t < 1;
    }
    if (t >= 1 && e === effects.findLast((f) => f.kind === "hit")) delete els.crosshair.dataset.hit;
    const lt = (now - e.at) / 600;
    e.floater.style.opacity = String(1 - lt);
    e.floater.style.transform = `translate(-50%, ${-54 - 26 * easeOut(lt)}px)`;
    if (lt >= 1) e.floater.remove();
    return lt < 1;
  });

  renderer.render(scene, camera);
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

window.addEventListener("mousemove", (event) => {
  if (screen !== "playing" && screen !== "countdown") return;
  const step = (settings.sens * Math.PI) / 180;
  yaw = Math.min(YAW_LIMIT, Math.max(-YAW_LIMIT, yaw - event.movementX * step));
  pitch = Math.min(PITCH_LIMIT, Math.max(-PITCH_LIMIT, pitch - event.movementY * step));
});

window.addEventListener("mousedown", (event) => {
  if (screen !== "playing" || event.button !== 0) return;
  event.preventDefault();
  if (!locked) lockPointer();
  fire(performance.now());
});

document.addEventListener("pointerlockchange", () => {
  const now = document.pointerLockElement === canvas;
  // Esc releases the lock before the page sees the key, so losing it ends the round.
  if (locked && !now && (screen === "playing" || screen === "countdown")) quit();
  locked = now;
});

canvas.addEventListener("contextmenu", (event) => event.preventDefault());

els.form.addEventListener("submit", (event) => {
  event.preventDefault();
  beginCountdown();
});
els.form.addEventListener("input", () => {
  settings = readSettings();
  showSensitivity();
  showMenuRecord();
});
els.again.addEventListener("click", beginCountdown);
els.change.addEventListener("click", () => show("menu"));

window.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && (screen === "playing" || screen === "countdown")) {
    quit();
  } else if (event.key === " " && screen === "results" && document.activeElement === document.body) {
    event.preventDefault();
    beginCountdown();
  }
});

const savedSens = readSensitivity();
if (savedSens !== null) els.sens.value = String(savedSens);
settings = readSettings();
showSensitivity();
window.addEventListener("resize", resize);
resize();
show("menu");
requestAnimationFrame(frame);
