import { icon, $ } from "./ui.js";
import { gun, gear, clamp, eye } from "./game.js";
import { Vector3 } from "three";
const team = ["#57dbff", "#ff6343", "#ffdf9a"];
const ctx = $("overlay").getContext("2d");
export function size() {
  let r = Math.min(devicePixelRatio, 2);
  ctx.canvas.width = innerWidth * r;
  ctx.canvas.height = innerHeight * r;
  ctx.setTransform(r, 0, 0, r, 0, 0);
}
export function controls(a) {
  const button = (name, svg = name) =>
    '<button aria-label="' +
    name +
    '" id="' +
    name +
    '">' +
    icon(svg) +
    "</button>";
  $("tools").innerHTML = button("pause") + (a.mode ? button("camera") : "");
  $("actions").innerHTML =
    button("fire") +
    button("aim") +
    button("reload") +
    button("switch", a.mode ? "leave" : a.knife ? "fire" : "knife") +
    (!a.mode || a.mode === 5 ? button("jump") + button("duck") : "");
}
let notice = "",
  until = 0,
  hit = 0,
  kill = false;
export function message(text, t, duration = 2) {
  notice = text;
  until = t + duration;
}
export function marker(t, dead) {
  hit = t + 0.2;
  kill = dead;
}
const v = new Vector3();
export function display(game, cam, fps) {
  const m = game.me,
    w = innerWidth,
    h = innerHeight,
    u = h / 450,
    c = ctx,
    x = w * 0.5,
    y = h * 0.5,
    t = game.time;
  c.clearRect(0, 0, w, h);
  c.lineWidth = 1.5 * u;
  c.shadowColor = "#081222aa";
  c.shadowBlur = 2 * u;
  function rect(x, y, w, h, color) {
    c.fillStyle = color;
    c.fillRect(x, y, w, h);
  }
  function text(s, x, y, size, color = "#fff") {
    c.fillStyle = color;
    c.font = size * u + "px RF, sans-serif";
    c.textAlign = "center";
    c.fillText(s, x, y);
  }
  function dot(x, y, r, color) {
    c.fillStyle = color;
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    c.fill();
  }
  for (let i = 0; i < 2; i++) {
    let s = i ? 1 : -1;
    rect(x + s * 37 * u, 15 * u, s * 104 * u, 6 * u, "#071522ba");
    rect(
      x + s * 37 * u,
      15 * u,
      s * 104 * u * Math.min(1, game.score[i] / game.goal),
      6 * u,
      team[i],
    );
    text(Math.floor(game.score[i]), x + s * 159 * u, 25 * u, 19, team[i]);
  }
  text(
    Math.floor((360 - t) / 60) +
      ":" +
      String(Math.floor(360 - t) % 60).padStart(2, "0"),
    x,
    24 * u,
    15,
  );
  for (let p of game.points) {
    let d = Math.hypot(m.x - p.x, m.z - p.z),
      color = team[p.owner === -1 ? 2 : p.owner],
      px = x + (p.id - 1) * 25 * u;
    rect(px - 9 * u, 33 * u, 18 * u, 18 * u, "#061222ce");
    text(p.name, px, 47 * u, 13, color);
    rect(
      px - 9 * u,
      51 * u,
      18 * u * Math.abs(p.value),
      2 * u,
      team[p.value < 0 ? 1 : 0],
    );
    v.set(p.x, p.y + 5.62, p.z).project(cam);
    if (v.z < 1 && v.z > 0 && Math.abs(v.x) < 1) {
      let xx = (1 + v.x) * x,
        yy = (1 - v.y) * y;
      if (yy > 67 * u && yy < h * 0.83) {
        c.save();
        c.translate(xx, yy);
        c.rotate(Math.PI / 4);
        rect(-9 * u, -9 * u, 18 * u, 18 * u, "#0e1c29c9");
        c.strokeStyle = color;
        c.strokeRect(-9 * u, -9 * u, 18 * u, 18 * u);
        c.restore();
        text(p.name, xx, yy + 4 * u, 12, color);
        text(Math.round(d) + " м", xx, yy + 24 * u, 10);
      }
    }
    if (d < 5.5 && m.y < 3) {
      text("СЕКТОР " + p.name, x, 75 * u, 13, color);
      rect(x - 43 * u, 81 * u, 86 * u, 3 * u, "#071522a0");
      rect(
        x - 43 * u,
        81 * u,
        86 * u * Math.abs(p.value),
        3 * u,
        team[p.value < 0 ? 1 : 0],
      );
    }
  }
  const side = 91 * u,
    k = side / (game.size * 2),
    lx = w * 0.052,
    ly = 17 * u;
  rect(lx, ly, side, side, "#091625b0");
  for (let b of game.walls)
    rect(
      lx + side / 2 + (b.x - b.w / 2) * k,
      ly + side / 2 + (b.z - b.d / 2) * k,
      b.w * k,
      b.d * k,
      "#97abb880",
    );
  for (let p of game.points)
    text(
      p.name,
      lx + side / 2 + p.x * k,
      ly + side / 2 + p.z * k + 3 * u,
      10,
      team[p.owner === -1 ? 2 : p.owner],
    );
  for (let a of game.actors)
    if (
      a.hp &&
      (!a.team ||
        a.flash ||
        (Math.hypot(m.x - a.x, m.z - a.z) < 14 && game.visible(m, a)))
    ) {
      let xx = lx + side / 2 + a.x * k,
        yy = ly + side / 2 + a.z * k;
      if (a === m) {
        c.save();
        c.translate(xx, yy);
        c.rotate(a.yaw);
        c.fillStyle = "#fff";
        c.beginPath();
        c.moveTo(0, -6 * u);
        c.lineTo(4 * u, 5 * u);
        c.lineTo(0, 3 * u);
        c.lineTo(-4 * u, 5 * u);
        c.fill();
        c.restore();
      } else dot(xx, yy, (a.mode ? 2.45 : 1.55) * u, team[a.team]);
    }
  text(fps + " FPS", lx + side * 0.5, ly + side + 14 * u, 10);
  if (m.hp && m.mode) {
    const col = "#c5ffe1",
      speed = Math.round(m.moving * 3.6);
    text(speed + " КМ/Ч", x - 115 * u, y - 39 * u, 12, col);
    if (m.mode === 2 || m.mode === 5) {
      text(Math.round(m.y) + " М", x + 115 * u, y - 39 * u, 12, col);
      c.save();
      c.translate(x, y);
      c.rotate(-m.bank * 0.32);
      for (let s of [-1, 1]) {
        rect(s * 64 * u, 0, s * 50 * u, u, col);
        rect(s * 64 * u, -4 * u, u, 5 * u, col);
        for (let i = -3; i <= 3; i++)
          rect(
            s * 104 * u,
            i * 10 * u,
            s * (i % 2 ? 7 : 13) * u,
            0.75 * u,
            col,
          );
      }
      c.restore();
    }
  }
  if (m.hp) {
    let gap = (m.flash ? 13 : m.sprint ? 10 : 6) * u;
    if (!m.aim)
      for (let s of [-1, 1]) {
        rect(x + gap * s, y - u * 0.8, 6 * u * s, 1.6 * u, "white");
        rect(x - u * 0.8, y + gap * s, 1.6 * u, 6 * u * s, "white");
      }
    dot(x, y, m.aim ? 2.3 * u : 1.4 * u, m.aim ? "#ff3e1a" : "#fff");
    if (t < hit) {
      c.save();
      c.translate(x, y);
      c.rotate(0.785);
      for (let s of [-1, 1]) {
        rect(s * 7 * u, -u, 8 * u * s, 2 * u, kill ? team[1] : "white");
        rect(-u, s * 7 * u, 2 * u, 8 * u * s, kill ? team[1] : "white");
      }
      c.restore();
    }
    if (m.reload) {
      rect(x - 40 * u, y + 37 * u, 80 * u, 3 * u, "#16212a");
      rect(
        x - 40 * u,
        y + 37 * u,
        80 * u * (1 - m.reload / m.reloadMax),
        3 * u,
        team[0],
      );
    }
  } else {
    rect(0, 0, w, h, "#03091277");
    text("ВОЗРОЖДЕНИЕ   " + Math.ceil(m.respawn - t), x, y, 25);
  }
  $("vignette").style.opacity = clamp(1 - (t - m.last) * 1.6, 0, 1);
  $("msg").textContent = t < until ? notice : "";
  let g = gear[gun(m)];
  let info =
    "<span>✚ " +
    Math.ceil(m.hp) +
    "</span>　" +
    (m.knife
      ? "КЛИНОК"
      : g[0] +
        "　<strong>" +
        String(m.ammo).padStart(2, "0") +
        "</strong> / " +
        g[2]);
  if ($("stats").innerHTML !== info) $("stats").innerHTML = info;
  $("aim").classList.toggle("on", m.aim);
}
