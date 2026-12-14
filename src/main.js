import { Battle, gear, gun, clamp, modes } from "./game.js";
import { Renderer } from "./render.js";
import { Sound } from "./audio.js";
import { menu, dialog, $ } from "./ui.js";
import { message, marker, controls, size, display } from "./hud.js";
const core = new WebAssembly.Instance(
  new WebAssembly.Module(Uint8Array.from(atob(WASM), (x) => x.charCodeAt(0))),
).exports;
const opts = {
  map: 0,
  level: 1,
  mode: 0,
  agent: 0,
  suit: 2,
  skin: 6,
  blade: 6,
  weapon: 0,
  slot: 0,
  knife: 1,
  show: 1,
  quality: 1,
  sens: 100,
  sound: 1,
  fps: 120,
};
try {
  Object.assign(opts, JSON.parse(localStorage.getItem("rift3")));
} catch {}
const audio = new Sound(),
  keys = new Set(),
  pointers = new Map();
let tab = 0,
  game = null,
  r = null,
  modal = "",
  input = {},
  rotation = 0,
  last = 0,
  frames = 0,
  sample = 0,
  fps = 0,
  lastStep = 0,
  lastHud = 0;
function init() {
  if (r) return true;
  try {
    r = new Renderer($("view"));
    return true;
  } catch (e) {
    alert("Для игры нужен WebGL 2. Откройте в Safari.");
    return false;
  }
}
function save() {
  try {
    localStorage.setItem("rift3", JSON.stringify(opts));
  } catch {}
}
function lobby() {
  game = null;
  audio.motor(null);
  rotation = 0;
  $("menu").hidden = false;
  $("hud").hidden = true;
  $("art").hidden = false;
  if (tab && init()) r.preview(tab, opts);
  else r?.reset();
  menu(opts, tab);
}
function reset() {
  keys.clear();
  pointers.clear();
  input = { x: 0, z: 0 };
  $("stick").firstChild.style.transform = "";
}
function show(type) {
  modal = type;
  reset();
  audio.motor(null);
  document.exitPointerLock?.();
  dialog(opts, type, game);
}
function hide() {
  $("dialog").hidden = true;
  modal = "";
  last = 0;
  if (game) {
    game.opts.quality = opts.quality;
    game.opts.level = opts.level;
    r.resize(opts.quality ? 1.95 : 1.55);
  }
}
function event(type, a, b, head) {
  let m = game.me,
    t = game.time;
  if (type === "destroy") {
    r.collapse(a);
    audio.play(
      360,
      36,
      Math.min(0.7, 12 / Math.hypot(a.x - m.x, a.z - m.z)),
      0.82,
      true,
    );
  }
  if (type === "shot") {
    r.shot(a, b, head);
    audio.shot(a, m, opts.map === 1);
  }
  if (type === "hit") {
    if (a === m) {
      window.webkit?.messageHandlers?.impact?.postMessage(1);
      marker(t, !b.hp);
      audio.play(b.hp ? 950 : 1600, 370, 0.19, 0.11);
      if (!b.hp)
        message(
          (head ? "В голову" : "Устранение") + "  ·  " + b.name + "  +100",
          t,
          1.3,
        );
    }
    if (b === m) {
      audio.play(150, 47, 0.74, 0.36, true);
      if (!b.hp) message(a.name + "  /  " + gear[gun(a)][0], t, 3);
    }
    if (!b.hp && b.mode) r.burst({ x: b.x, y: b.y + 1, z: b.z }, 14, true);
  }
  if (type === "capture") {
    message("Сектор " + a.name + (a.owner ? " потерян" : " захвачен"), t);
    audio.play(430, a.owner ? 220 : 880, 0.17, 0.42);
  }
  if (a === m) {
    if (type === "reload") {
      audio.play(4700, 450, 0.4, 0.21, true);
      audio.play(2200, 800, 0.36, 0.19, true, m.reload * 0.67);
    }
    if (type === "loaded" || type === "switch" || type === "exit") audio.pop();
    if (["switch", "exit", "spawn"].includes(type)) {
      controls(m);
      if (type !== "switch") reset();
    }
    if (type === "slide") audio.play(1600, 250, 0.5, 0.61, true);
    if (type === "jump") audio.play(520, 115, 0.36, 0.32, true);
  }
  if (type === "end") show("end");
}
function start() {
  if (!init()) return;
  hide();
  reset();
  size();
  lastStep = 0;
  fps = 0;
  frames = 0;
  sample = 0;
  lastHud = 0;
  game = new Battle(core, opts, event);
  r.start(game, opts);
  r.third = !!game.me.mode;
  controls(game.me);
  marker(-1, false);
  $("art").hidden = true;
  $("menu").hidden = true;
  $("hud").hidden = false;
  message(
    game.me.mode
      ? "Камера  /  Выход из техники"
      : "Захватите и удерживайте точки",
    0,
    3.4,
  );
}
document.addEventListener("click", (e) => {
  let button = e.target.closest("[data-k]");
  if (!button) return;
  let { k, v } = button.dataset;
  v = +v;
  if (window.AudioContext) audio.start();
  audio.level(opts.sound);
  audio.pop();
  if (k === "start") {
    start();
    return;
  }
  if (k === "config" || k === "deploy") {
    show(k);
    return;
  }
  if (k === "full") {
    if (document.fullscreenElement) document.exitFullscreen();
    else if (document.documentElement.requestFullscreen)
      document.documentElement.requestFullscreen().catch(() => show("config"));
    else
      alert(
        "Для полного экрана откройте меню «Поделиться» в Safari и выберите «На экран Домой».",
      );
    return;
  }
  if (k === "ok" || k === "home") {
    hide();
    if (k === "home") {
      tab = 0;
      lobby();
    } else if (!game) lobby();
    return;
  }
  if (k === "tab") tab = v;
  else if (k === "gun") {
    opts.slot = +(v === 3);
    if (v !== 3) opts.weapon = v;
  } else if (k === "apply") {
    if (tab === 3) {
      if (!modes(opts.map).includes(opts.show)) opts.map = 0;
      opts.mode = opts.show;
    } else opts.mode = 0;
    tab = 0;
  } else if (k === "mute") opts.sound = +!opts.sound;
  else {
    opts[k] = v;
    if (k === "map" && !modes(v).includes(opts.mode)) opts.mode = 0;
    if (k === "suit") opts.agent = 3;
  }
  save();
  audio.level(opts.sound);
  if (modal) dialog(opts, modal, game);
  else lobby();
});
document.addEventListener("input", (e) => {
  if (e.target.id === "sense") {
    opts.sens = +e.target.value;
    e.target.previousElementSibling.textContent =
      "Чувствительность · " + opts.sens + "%";
    save();
  }
});
function look(dx, dy, mouse) {
  if (!game || modal || !game.me.hp) return;
  let m = game.me,
    s =
      (opts.sens * 0.01 * (mouse ? 0.0024 : 2.33 / innerHeight)) /
      (m.aim ? gear[gun(m)][6] : 1);
  m.yaw += dx * s;
  m.pitch = clamp(m.pitch - dy * s, -1.56, 1.19);
}
function stick(x, y, p) {
  let len = Math.max(innerHeight * 0.091, Math.hypot(x - p.cx, y - p.cy));
  input.x = (x - p.cx) / len;
  input.z = (p.cy - y) / len;
  $("stick").firstChild.style.transform =
    "translate(" + input.x * 7 + "vh," + -input.z * 7 + "vh)";
}
function action(id) {
  if (!game || modal) return;
  switch (id) {
    case "pause":
      show("pause");
      break;
    case "aim":
      input.aim = !input.aim;
      break;
    case "reload":
      if (game.me.hp) game.reload(game.me);
      break;
    case "switch":
      input.aim = false;
      game.toggle();
      break;
    case "camera":
      r.third = !r.third;
      break;
    case "fire":
    case "duck":
    case "jump":
      input[id] = true;
      input[id + "Tap"] = true;
      break;
  }
}
document.oncontextmenu = (e) => e.preventDefault();
document.onpointerdown = (e) => {
  if (modal) return;
  if (!game && e.target.id !== "spin") return;
  let x = e.clientX,
    y = e.clientY,
    id = e.target.closest("button")?.id || e.target.id;
  if (!game) id = "spin";
  else if (
    e.pointerType === "mouse" &&
    (id === "hud" || document.pointerLockElement)
  ) {
    if (!document.pointerLockElement)
      $("hud")
        .requestPointerLock?.()
        ?.catch(() => {});
    id = e.button === 2 ? "aim" : "fire";
  } else if (id === "hud")
    id = x < innerWidth * 0.36 && y > innerHeight * 0.32 ? "move" : "look";
  if (e.target.closest("#stick")) id = "move";
  let p = { id, x, y, cx: x, cy: y };
  pointers.set(e.pointerId, p);
  if (id === "move") {
    let rect = $("stick").getBoundingClientRect();
    if (e.target.closest("#stick")) {
      p.cx = rect.x + rect.width / 2;
      p.cy = rect.y + rect.height / 2;
    }
    stick(x, y, p);
  } else action(id);
};
document.onpointermove = (e) => {
  if (document.pointerLockElement) {
    look(e.movementX, e.movementY, true);
    return;
  }
  let p = pointers.get(e.pointerId);
  if (!p) return;
  let x = e.clientX,
    y = e.clientY;
  if (p.id === "spin") rotation += (x - p.x) * 0.012;
  if (p.id === "move") stick(x, y, p);
  if (p.id === "look" || p.id === "fire") look(x - p.x, y - p.y, false);
  p.x = x;
  p.y = y;
};
document.onpointerup = document.onpointercancel = (e) => {
  let p = pointers.get(e.pointerId);
  if (!p) return;
  pointers.delete(e.pointerId);
  if (p.id === "move") {
    input.x = input.z = 0;
    $("stick").firstChild.style.transform = "";
  }
  if (["fire", "jump", "duck"].includes(p.id)) input[p.id] = false;
};
document.addEventListener("mousedown", (e) => {
  if (document.pointerLockElement && e.button === 2) input.aim = true;
});
document.addEventListener("mouseup", (e) => {
  if (e.button === 2) input.aim = false;
});
document.onkeydown = (e) => {
  if (!game || e.repeat) return;
  if (modal) {
    if (e.code === "Escape" && modal === "pause") hide();
    return;
  }
  keys.add(e.code);
  action(
    {
      KeyR: "reload",
      KeyQ: "switch",
      KeyV: "camera",
      KeyC: "duck",
      Space: "jump",
      Escape: "pause",
      KeyP: "pause",
    }[e.code],
  );
};
document.onkeyup = (e) => {
  keys.delete(e.code);
  if (e.code === "Space") input.jump = false;
  if (e.code === "KeyC") input.duck = false;
};
window.onblur = () => {
  if (game && !modal) show("pause");
};
window.onresize = () => {
  size();
  r?.resize();
};
let cadence = 0;
function frame(now) {
  requestAnimationFrame(frame);
  if (modal || (!game && !tab)) return;
  let delta = now - last;
  const interval = 1000 / (game ? opts.fps : 60);
  if (delta + cadence < interval - 0.8) return;
  cadence = clamp(delta + cadence - interval, 0, Math.max(0, interval - 2));
  if (delta > interval * 1.9) cadence = 0;
  let dt = Math.min(0.09, delta / 1000);
  last = now;
  if (!game) {
    r?.showroom(now * 0.001, rotation);
    rotation = 0;
    return;
  }
  if (!sample) sample = now;
  frames++;
  if (now - sample > 1000) {
    fps = Math.round((frames * 1000) / (now - sample));
    sample = now;
    frames = 0;
    let bound = opts.quality ? 1.95 : 1.55,
      target = opts.fps > 60 && fps >= 52 && fps <= 62 ? 60 : opts.fps;
    let scale = clamp(
      Math.min(r.scale, devicePixelRatio || 1) +
        (fps < target * 0.84 ? -0.13 : fps >= target * 0.96 ? 0.055 : 0),
      opts.quality ? 0.96 : 0.61,
      bound,
    );
    if (Math.abs(r.scale - scale) > 0.01) r.resize(scale);
  }
  let cmd = {
    ...input,
    x: input.x + keys.has("KeyD") - keys.has("KeyA"),
    z: input.z + keys.has("KeyW") - keys.has("KeyS"),
    sprint: keys.has("ShiftLeft"),
  };
  for (let key of ["fire", "jump", "duck"]) {
    cmd[key] = input[key] || input[key + "Tap"];
    input[key + "Tap"] = false;
  }
  let n = Math.max(1, Math.ceil(dt * 60));
  for (let i = 0; i < n; i++) game.tick(dt / n, cmd);
  let m = game.me;
  if (!modal) audio.motor(m);
  if (
    !m.mode &&
    m.hp &&
    m.moving > 2 &&
    m.vy === 0 &&
    m.phase - lastStep > 3.9
  ) {
    audio.play(410, 90, 0.18, 0.155, true);
    lastStep = m.phase;
  }
  if (m.phase < lastStep) lastStep = 0;
  r.draw(dt);
  if (now - lastHud >= 15) {
    display(game, r.camera, fps);
    lastHud = now;
  }
}
lobby();
requestAnimationFrame(frame);
