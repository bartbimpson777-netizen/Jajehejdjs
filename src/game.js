import { maps, layout } from "./maps.js";
export const gear = [
  // Name, class, capacity, interval, power, reload, zoom, angular dispersion
  ["AX-17", "Автомат", 32, 0.096, 27, 1.69, 1.6, 0.02],
  ["VOLT 9", "Пистолет-пулемёт", 42, 0.066, 19, 1.38, 1.42, 0.03],
  ["ORION", "Марксман", 12, 0.32, 66, 2.1, 2.7, 0.009],
  ["K-01", "Нож", 1, 0.42, 115, 0, 1, 0],
  ["Бастион", "Танк", 6, 0.78, 138, 2.9, 2.2, 0.005],
  ["Стриж", "Истребитель", 48, 0.07, 36, 2, 1.7, 0.014],
  ["Буря", "Багги", 60, 0.088, 21, 2.3, 1.55, 0.026],
  ["Титан", "Бронемашина", 18, 0.22, 50, 2.7, 1.9, 0.016],
  ["Оса", "Вертолёт", 24, 0.15, 40, 2.5, 2, 0.012],
  ["Рысь", "Квадроцикл", 32, 0.096, 24, 1.8, 1.5, 0.018],
];
export const agents = [
  ["Вектор", "Штурмовик", 100, 6.6, "Быстрая перезарядка"],
  ["Барс", "Тяжёлый", 140, 5.6, "Усиленная броня"],
  ["Иней", "Разведчик", 90, 8, "Высокая скорость"],
  ["Фантом", "Кастомный", 110, 6.5, "Быстрое лечение"],
];
export const skins = [
  ["Графит", 0x444e54],
  ["Ледник", 0xc6e3e6],
  ["Магма", 0xf0571a],
  ["Кобальт", 0x2479df],
  ["Спектр", 0x9264db],
  ["Лайм", 0xbad34a],
  ["Регалия", 0xe8b349],
  ["Импульс", 0xf018de],
];
export const clamp = (n, min, max) => Math.max(min, Math.min(max, n));
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
export const angle = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const dir = (a, b) => Math.atan2(b.x - a.x, a.z - b.z);
const rand = () => Math.random() - 0.5;
const names = [
  "Вы",
  "Frost",
  "Kite",
  "Rune",
  "Iris",
  "Rex",
  "Nova",
  "Zen",
  "Vega",
  "Ash",
  "Mars",
  "Haze",
  "Storm",
  "Leon",
  "Talon",
  "Echo",
];
export const vehicles = [
  [0, 0],
  [420, 11],
  [195, 31],
  [170, 21],
  [295, 15],
  [225, 15],
  [125, 23],
];
export const modes = (map) =>
  map === 0 ? [0, 1, 2, 3, 4, 5, 6] : map === 2 ? [0, 1, 3, 4, 6] : [0];
export const air = (a) => a.mode === 2 || a.mode === 5;
export const base = (a) => a.y + (air(a) ? 0 : a.floor);
export const eye = (a) =>
  base(a) +
  (air(a)
    ? 0
    : a.mode
      ? [0, 2.45, 0, 1.85, 2.35, 0, 1.72][a.mode]
      : a.duck
        ? 1.05
        : 1.62);
export function gun(a) {
  return a.mode ? a.mode + 3 : a.knife ? 3 : a.weapon;
}
export class Battle {
  constructor(core, opts, event = () => {}) {
    this.c = core;
    this.opts = { ...opts };
    this.event = event;
    this.map = maps[opts.map];
    this.size = this.map.size;
    this.score = [0, 0];
    this.goal = 150;
    this.time = 0;
    this.done = false;

    this.walls = layout(opts.map);
    this.height = opts.map === 0 ? core.elevation : () => 0;
    for (let b of this.walls) b.y = this.height(b.x, b.z);
    this.points = this.map.points.map(([x, z], i) => ({
      x,
      z,
      id: i,
      name: "ABC"[i],
      value: 0,
      owner: -1,
    }));
    for (let p of this.points) p.y = this.height(p.x, p.z);
    this.rebuild();
    this.actors = names.map((name, i) => ({
      name,
      i,
      team: +(i >= 8),
      kills: 0,
      deaths: 0,
      respawn: 0,
      vehicleReady: 0,
      agent: i ? i % 4 : opts.agent,
      weapon: i ? i % 3 : opts.weapon,
    }));
    this.me = this.actors[0];
    for (let a of this.actors) this.spawn(a);
  }
  rebuild() {
    const c = this.c;
    c.reset(this.size);
    for (let b of this.walls)
      if (!b.dead) c.wall(b.x, b.z, b.w, b.h + b.y, b.d);
    for (let r of [0.72, 2.05])
      for (const p of this.points) c.bake(p.x, p.z, r);
  }
  impact(end, power, splash = 0) {
    let broken = [];
    for (let b of this.walls) {
      if (!b.health || b.dead) continue;
      let d = Math.hypot(
        Math.max(0, Math.abs(b.x - end.x) - b.w / 2),
        Math.max(0, Math.abs(b.z - end.z) - b.d / 2),
        Math.max(0, end.y - b.y - b.h, b.y - end.y),
      );
      if (d > splash + 0.035) continue;
      b.health -= power / (1 + d);
      if (b.health <= 0) {
        b.dead = true;
        broken.push(b);
      }
    }
    if (broken.length) {
      this.rebuild();
      for (let b of broken) this.event("destroy", b);
    }
  }
  trace(x, y, z, dx, dy, dz, max) {
    let limit = this.c.trace(x, y, z, dx, dy, dz, max);
    if (this.opts.map !== 0) return dy < 0 ? Math.min(limit, -y / dy) : limit;
    for (let d = 1; d < limit + 1; d += 1.75) {
      if (y + d * dy < this.height(x + d * dx, z + d * dz)) {
        let lo = Math.max(0, d - 1.75),
          hi = d;
        for (let j = 0; j < 5; j++) {
          let v = (lo + hi) * 0.5;
          if (y + v * dy < this.height(x + v * dx, z + v * dz)) hi = v;
          else lo = v;
        }
        return Math.min(limit, hi);
      }
    }
    return limit;
  }
  spawn(a) {
    let side = a.team ? -1 : 1,
      slot = a.i % 8;
    let mode =
      a === this.me
        ? this.opts.mode
        : slot === 1
          ? [1, 4][a.deaths % 2]
          : slot === 2 && this.opts.map === 0
            ? [2, 5][a.deaths % 2]
            : slot === 3
              ? [3, 6][a.deaths % 2]
              : 0;
    if (!modes(this.opts.map).includes(mode) || this.time < a.vehicleReady)
      mode = 0;
    let hp = mode ? vehicles[mode][0] : agents[a.agent][2];
    let x = side * [0, -12, 13, 9, 4, -8, 6, -4][slot],
      z = side * (this.opts.map === 1 ? 25 : mode ? this.size - 9 : 82);
    if (this.opts.map === 1) x = side * [0, -6, 6, -3, 3, -9, 9, 12][slot];
    if (a.deaths && !mode && this.opts.map !== 1) {
      const p = this.points.find(
        (pt) =>
          pt.owner === a.team && Math.abs(pt.value) > 0.98 && pt.z * side > 0,
      );
      if (p && this.c.clear(p.x, p.z + side * 4, 0.6, -25)) {
        x = p.x;
        z = p.z + side * 4;
      }
    }
    Object.assign(a, {
      x,
      z,
      heading: a.team ? Math.PI : 0,
      throttle: 0,
      floor: this.height(x, z),
      y: mode === 2 || mode === 5 ? 34 : 0,
      vy: 0,
      yaw: a.team ? Math.PI : 0,
      pitch: mode === 2 || mode === 5 ? -0.31 : 0,
      hp,
      max: hp,
      mode,
      knife: false,
      cool: 0,
      reload: 0,
      immune: this.time + 1.6,
      last: -10,
      think: 0,
      enemy: null,
      aim: false,
      duck: false,
      moving: 0,
      phase: 0,
      point: slot % 3,
      decide: 0,
      bank: 0,
      chute: false,
      sprint: false,
      slide: 0,
      slideReady: 0,
      vx: 0,
      vz: 0,
      burst: 0,
      flash: 0,
    });
    a.ammo = gear[gun(a)][2];
  }
  active(a) {
    return a.hp > 0;
  }
  reload(a) {
    let g = gear[gun(a)];
    if (!a.reload && a.ammo < g[2] && !a.knife) {
      a.reload = g[5] * (a.agent === 0 && !a.mode ? 0.78 : 1);
      a.reloadMax = a.reload;
      this.event("reload", a);
    }
  }
  toggle() {
    let a = this.me;
    if (a.hp <= 0) return;
    if (a.mode) {
      this.exit(a);
      return;
    }
    a.knife = !a.knife;
    a.reload = 0;
    a.cool = 0.2;
    a.aim = false;
    this.event("switch", a);
  }
  exit(a) {
    if (!a.mode) return;
    a.chute = air(a);
    if (a.chute) {
      a.x = clamp(a.x, -this.size + 2, this.size - 2);
      a.z = clamp(a.z, -this.size + 2, this.size - 2);
    }
    a.floor = this.height(a.x, a.z);
    if (a.chute) a.y -= a.floor;
    a.vx = 0;
    a.vz = 0;
    a.mode = 0;
    a.vehicleReady = this.time + 20;
    a.max = agents[a.agent][2];
    a.hp = a.max;
    a.ammo = gear[a.weapon][2];
    a.reload = 0;
    a.cool = 0.25;
    a.bank = 0;
    this.event("exit", a);
  }
  move(a, dx, dz, dt) {
    let r = a.mode ? 1.65 : 0.41;
    const ok = (x, z) => this.c.clear(x, z, r, a.y === 0 ? -25 : base(a));
    let ox = a.x,
      oz = a.z;
    if (ok(a.x + dx, a.z)) a.x += dx;
    if (ok(a.x, a.z + dz)) a.z += dz;
    let floor = this.height(a.x, a.z);
    if (!air(a) && a.y > 0) a.y = Math.max(0, a.y + a.floor - floor);
    a.floor = floor;
    if (!air(a) && (a.y > 0 || a.vy !== 0)) {
      a.vy = Math.max(a.chute ? -4 : -22, a.vy - 19 * dt);
      let next = Math.max(0, a.y + a.vy * dt);
      if (this.c.clear(a.x, a.z, r, next + a.floor)) a.y = next;
      else {
        a.y = this.walls.reduce(
          (y, b) =>
            Math.max(
              y,
              !b.dead &&
                Math.hypot(
                  Math.max(0, Math.abs(a.x - b.x) - b.w / 2),
                  Math.max(0, Math.abs(a.z - b.z) - b.d / 2),
                ) < r
                ? b.h + b.y - a.floor
                : 0,
            ),
          0,
        );
        a.vy = 0;
        a.chute = false;
      }
      if (!a.y) {
        a.vy = 0;
        a.chute = false;
      }
    }
    a.moving = Math.hypot(a.x - ox, a.z - oz) / dt;
    a.phase += a.moving * dt * 1.95;
  }
  fly(a, dt, thrust) {
    const s = 31 + thrust * 12;
    a.x += Math.sin(a.yaw) * s * dt;
    a.z -= Math.cos(a.yaw) * s * dt;
    a.y = clamp(
      a.y + Math.sin(a.pitch) * s * dt,
      Math.max(19, this.height(a.x, a.z) + 14),
      74,
    );
    let limit = this.size + 14;
    if (Math.max(Math.abs(a.x), Math.abs(a.z)) > limit) {
      let home = Math.atan2(-a.x, a.z);
      a.yaw += clamp(angle(home - a.yaw), -4.8 * dt, 4.8 * dt);
      if (Math.max(Math.abs(a.x), Math.abs(a.z)) > limit + 9) a.yaw = home;
    }
    a.moving = s;
  }
  human(a, dt, input) {
    let {
      x = 0,
      z = 0,
      fire = false,
      aim = false,
      duck = false,
      jump = false,
    } = input;
    a.aim = aim && !a.knife;
    if (
      !a.mode &&
      duck &&
      !a.duck &&
      a.sprint &&
      a.vy === 0 &&
      this.time >= a.slideReady
    ) {
      a.slide = 0.62;
      a.slideReady = this.time + 1.6;
      this.event("slide", a);
    }
    a.slide = Math.max(0, a.slide - dt);
    a.duck = (duck || a.slide > 0) && !a.mode;
    a.sprint =
      !a.duck && !a.mode && !a.aim && !fire && (z > 0.85 || input.sprint);

    if (a.mode === 2) {
      a.yaw += x * 1.55 * dt;
      a.bank += (clamp(x, -1, 1) - a.bank) * dt * 4;
      this.fly(a, dt, z);
    } else {
      if (jump && !a.mode && a.vy === 0 && !a.chute) {
        a.vy = 7.6;
        a.slide = 0;
        this.event("jump", a);
      }
      let speed =
        ((a.mode ? vehicles[a.mode][1] : agents[a.agent][3]) *
          (a.duck
            ? 0.45
            : a.aim
              ? 0.61
              : a.knife
                ? 1.18
                : a.sprint
                  ? 1.36
                  : 1)) /
        Math.max(1, Math.hypot(x, z));
      let c = Math.cos(a.yaw),
        s = Math.sin(a.yaw);
      let blend =
        1 - Math.exp(-dt * (a.mode === 5 ? 3 : a.mode ? 4 : a.vy ? 5 : 18));
      if (a.slide) {
        a.vx *= Math.exp(-dt * 1.25);
        a.vz *= Math.exp(-dt * 1.25);
      } else {
        a.vx += ((c * x + s * z) * speed - a.vx) * blend;
        a.vz += ((s * x - c * z) * speed - a.vz) * blend;
      }
      if (a.mode && !air(a)) {
        const tracked = a.mode === 1 || a.mode === 4;
        let force = Math.min(1, Math.hypot(x, z)),
          delta = angle(a.yaw + Math.atan2(x, z) - a.heading);
        let reverse = Math.abs(delta) > 2.14;
        if (reverse) delta = angle(delta + Math.PI);
        let steer = tracked ? 1.95 : 2.92;
        if (force > 0.06) a.heading += clamp(delta, -steer * dt, steer * dt);
        const desired =
          vehicles[a.mode][1] *
          force *
          (reverse ? -0.58 : 1) *
          Math.max(0, Math.cos(delta));
        let brake =
          !force ||
          a.throttle * desired < 0 ||
          Math.abs(desired) < Math.abs(a.throttle);
        a.throttle += clamp(
          desired - a.throttle,
          -dt * (brake ? 27 : 13),
          dt * (brake ? 27 : 13),
        );
        a.vx = Math.sin(a.heading) * a.throttle;
        a.vz = -Math.cos(a.heading) * a.throttle;
      }
      if (a.mode === 5) {
        a.y = clamp(
          a.y + (jump ? 7 : duck ? -7 : 0) * dt,
          Math.max(17, a.floor + 12),
          61,
        );
        a.bank += (x - a.bank) * blend;
      }
      this.move(a, a.vx * dt, a.vz * dt, dt);
      if (a.mode && !air(a) && a.moving < 0.15 && Math.abs(a.throttle) > 1)
        a.throttle = 0;
    }
    if (fire) this.shoot(a);
  }
  visible(a, b) {
    const dx = b.x - a.x,
      dy = eye(b) - eye(a) - 0.18,
      dz = b.z - a.z,
      l = Math.hypot(dx, dy, dz) || 0.01;
    return this.trace(a.x, eye(a), a.z, dx / l, dy / l, dz / l, l) >= l - 0.05;
  }
  bot(a, dt) {
    let hard = this.opts.level,
      t = this.time,
      jet = air(a);
    if (t >= a.think) {
      a.think = t + 0.14 + Math.random() * 0.09;
      let best = Infinity,
        enemy = null;
      for (let b of this.actors) {
        if (b.team === a.team || !this.active(b) || b.immune > t) continue;
        let r = dist(a, b);
        if (r > (jet ? 123 : 51 + hard * 8) || (!a.mode && air(b) && r > 25))
          continue;
        if (
          (jet || r > 13) &&
          Math.abs(angle(dir(a, b) - a.yaw)) > (jet ? 1.26 : 1.94)
        )
          continue;
        let v = this.c.priority(
          r,
          b === a.enemy,
          !!b.mode,
          this.points.some((p) => dist(p, b) < 6),
          !!a.mode,
        );
        if (v < best && this.visible(a, b)) {
          enemy = b;
          best = v;
        }
      }
      if (a.enemy !== enemy) {
        a.ready = t + 0.48 - 0.12 * hard + Math.random() * 0.15;
        a.burst = 0;
      }
      a.enemy = enemy;
    }
    if (t >= a.decide) {
      a.decide = t + 2.6 + Math.random() * 1.8;
      let best = Infinity;
      for (let p of this.points) {
        let r = dist(a, p),
          friendly = p.owner === a.team,
          threat = friendly && Math.abs(p.value) < 0.97;
        let score =
          r * 0.18 +
          (friendly && !threat ? 26 : 0) +
          (p.id === a.i % 3 ? -10 : 0) +
          (threat ? -8 : 0) +
          Math.random() * 5;
        if (score < best) {
          best = score;
          a.point = p.id;
        }
      }
    }
    let p = this.points[a.point],
      b = a.enemy;
    if (b && !this.active(b)) {
      b = null;
      a.enemy = null;
    }
    let r = b ? dist(a, b) : 999;
    let path = jet
      ? dir(a, p)
      : this.c.steer(a.point + (a.mode ? 3 : 0), a.x, a.z);
    if (jet && !b && dist(a, p) < 14) a.point = (a.point + 1) % 3;
    let face = b
      ? dir(a, b)
      : jet
        ? path
        : dist(a, p) < 4
          ? a.team
            ? Math.PI
            : 0
          : path;
    let diff = angle(face - a.yaw),
      turn = jet ? 1.25 : 5 + hard;
    a.yaw += clamp(diff, -turn * dt, turn * dt);
    a.pitch = b
      ? Math.atan2(eye(b) - 0.32 - eye(a), r)
      : jet
        ? clamp((34 - a.y) * 0.04, -0.35, 0.35)
        : 0;
    if (jet) {
      a.bank = clamp(diff, -1, 1);
      if (a.mode === 2) this.fly(a, dt, 0);
      else this.move(a, Math.sin(path) * dt * 6, -Math.cos(path) * dt * 6, dt);
    } else {
      let step = (a.mode ? vehicles[a.mode][1] * 0.82 : 4.7 + hard * 0.48) * dt,
        d = dist(a, p),
        walk = path;
      if (d < 4.2 || (b && (r < 10 || a.hp < 32 || a.reload))) {
        walk =
          a.yaw +
          Math.sign(Math.sin(t * 2 + a.i)) * 1.57 +
          (a.reload ? 0.8 : 0);
        step *= b ? 0.63 : 0.22;
      } else if (b) step *= 0.65;
      let dx = Math.sin(walk) * step,
        dz = -Math.cos(walk) * step;
      for (let other of this.actors) {
        if (a === other || !this.active(other) || air(other)) continue;
        let len = dist(a, other),
          min =
            a.mode && other.mode
              ? 4.7
              : a.mode || other.mode
                ? 3.4
                : other === this.me
                  ? 2.3
                  : 1.24;
        if (len < min && len > 0.001) {
          dx += ((a.x - other.x) / len) * dt * 5;
          dz += ((a.z - other.z) / len) * dt * 5;
        }
      }
      if (a.team === 0 && this.me.hp && !air(this.me)) {
        const gap = a.mode || this.me.mode ? 3.25 : 1.47;
        let x = a.x + dx - this.me.x,
          z = a.z + dz - this.me.z,
          d = Math.hypot(x, z);
        if (d < gap && d > 0.001) {
          dx += x * (gap / d - 1);
          dz += z * (gap / d - 1);
        }
      }
      if (a.mode && Math.hypot(dx, dz) > 0.002)
        a.heading += clamp(
          angle(Math.atan2(dx, -dz) - a.heading),
          -2.45 * dt,
          2.45 * dt,
        );
      this.move(a, dx, dz, dt);
    }
    if (
      b &&
      t >= a.ready &&
      Math.abs(diff) < 0.14 &&
      a.cool <= 0 &&
      !a.reload
    ) {
      this.shoot(a);
      if (++a.burst >= (jet ? 10 : 4 + hard)) {
        a.ready = t + 0.6 - 0.12 * hard;
        a.burst = 0;
      }
    }
    if (!b && a.mode && !jet && a.moving < 0.9 && dist(a, p) > 6 && !a.cool) {
      const obstruction = this.walls.find(
        (w) =>
          w.health > 0 &&
          Math.hypot(w.x - a.x, w.z - a.z) < Math.max(w.w, w.d) / 2 + 4,
      );
      if (obstruction) {
        a.yaw = dir(a, obstruction);
        a.pitch = Math.atan2(
          obstruction.y + 0.45 - eye(a),
          dist(a, obstruction),
        );
        this.shoot(a);
      }
    }
    if (!b && a.ammo < gear[gun(a)][2] * 0.55) this.reload(a);
  }
  shoot(a) {
    if (a.cool > 0 || a.reload) return;
    let id = gun(a),
      g = gear[id];
    if (!a.knife && !a.ammo) {
      this.reload(a);
      return;
    }
    if (!a.knife) a.ammo--;
    a.cool = g[3];
    a.flash = 0.055;
    let human = a === this.me;
    let spread = human
      ? g[7] *
        (a.aim ? 0.18 : 1) *
        (a.duck ? 0.6 : 1) *
        (a.moving > 2 ? 1.25 : 1)
      : (0.122 - 0.038 * this.opts.level) * (a.mode ? 0.75 : 1);
    let yaw = a.yaw + rand() * spread,
      pitch = a.pitch + rand() * spread;
    let dx = Math.sin(yaw) * Math.cos(pitch),
      dy = Math.sin(pitch),
      dz = -Math.cos(yaw) * Math.cos(pitch);
    let y = eye(a),
      limit = this.trace(a.x, y, a.z, dx, dy, dz, a.knife ? 2.65 : 160);

    let hit = null,
      head = false;
    for (let b of this.actors) {
      if (b.team === a.team || b.hp <= 0 || b.immune > this.time) continue;
      let x = b.x - a.x,
        z = b.z - a.z,
        h = eye(b) - y;
      let radius = air(b)
        ? 2.3
        : b.mode
          ? 1.58
          : a.knife
            ? 0.86
            : human
              ? 0.56
              : 0.41;
      let proj = x * dx + z * dz + (h - (air(b) ? 0 : b.mode ? 1 : 0.62)) * dy;
      if (proj <= 0 || proj > limit) continue;
      let off = h - proj * dy;
      if (
        (x - dx * proj) ** 2 + (z - dz * proj) ** 2 <= radius ** 2 &&
        off > -(air(b) ? 1.2 : 0.26) &&
        off < (air(b) ? 1.2 : eye(b) - base(b) + 0.1)
      ) {
        limit = proj;
        hit = b;
        head = !b.mode && off < 0.22;
      }
    }
    let end = { x: a.x + dx * limit, y: y + dy * limit, z: a.z + dz * limit };
    this.event("shot", a, end, hit);
    if (!hit && !a.knife && limit < 159.99)
      this.impact(
        end,
        g[4] * (a.mode ? 2 : 1),
        a.mode === 1 ? 4 : a.mode ? 1 : 0,
      );
    if (hit) {
      let amount =
        g[4] *
        (head ? 1.55 : 1) *
        (hit.mode && !a.mode ? 0.8 : 1) *
        (human ? 1 : 0.56 + 0.14 * this.opts.level);
      this.damage(hit, a, amount, head);
    }
    if (a.mode && !hit && limit < 145)
      for (let b of this.actors)
        if (
          b.team !== a.team &&
          b.hp > 0 &&
          b.immune <= this.time &&
          Math.hypot(b.x - end.x, b.z - end.z, eye(b) - 0.8 - end.y) < 3 &&
          this.visible(a, b)
        )
          this.damage(b, a, g[4] * 0.46, false);
    if (!a.knife && !a.ammo) this.reload(a);
  }
  damage(b, a, n, head) {
    b.hp = Math.max(0, b.hp - n);
    b.last = this.time;
    if (!b.hp) {
      b.deaths++;
      a.kills++;
      b.respawn = this.time + 3.5;
      if (b.mode) b.vehicleReady = this.time + 20;
      this.score[a.team] += 1;
    }
    this.event("hit", a, b, head);
  }
  tick(dt, input = {}) {
    if (this.done) return;
    this.time += dt;
    for (let a of this.actors) {
      if (!a.hp) {
        if (this.time >= a.respawn) {
          this.spawn(a);
          this.event("spawn", a);
        }
        continue;
      }
      a.cool = Math.max(0, a.cool - dt);
      a.flash = Math.max(0, a.flash - dt);
      if (a.reload > 0) {
        a.reload = Math.max(0, a.reload - dt);
        if (!a.reload) {
          a.ammo = gear[gun(a)][2];
          this.event("loaded", a);
        }
      }
      if (this.time - a.last > (a.agent === 3 ? 2.7 : 5))
        a.hp = Math.min(a.max, a.hp + dt * (a.mode ? 5 : 12));
      if (a === this.me) this.human(a, dt, input);
      else this.bot(a, dt);
    }
    for (let p of this.points) {
      let count = [0, 0];
      for (let a of this.actors)
        if (a.hp && a.y < 3 && dist(a, p) < 5.5) count[a.team]++;
      let old = p.value;
      p.value = this.c.capture(p.value, ...count, dt);
      if (old * p.value <= 0 && old !== p.value) p.owner = -1;
      if (Math.abs(p.value) === 1 && p.owner === -1) {
        p.owner = p.value > 0 ? 0 : 1;
        this.event("capture", p);
      }
      if (p.owner >= 0) this.score[p.owner] += dt * 0.54;
    }
    if (Math.max(...this.score) >= this.goal || this.time >= 360) {
      this.done = true;
      this.event("end");
    }
  }
}
