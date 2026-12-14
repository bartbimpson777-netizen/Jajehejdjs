import * as T from "three";
import { Batch } from "./models.js";
export function damaged(b, w, rng) {
  const { x, z, h, d, kind } = w;
  const dark = 0x20232b,
    ash = 0x433f3a;
  if (kind === "pine") {
    b.box(0x443c32, x, h * 0.3, z, 0.41, h * 0.7, 0.43);
    for (let i = 0; i < 6; i++) {
      let k = h * (0.41 - i * 0.052),
        y = h * (0.35 + i * 0.104);
      b.cone(i % 2 ? 0x30494a : 0x263e37, x, y, z, k, h * 0.44, k);
      b.cone(0xdce9ea, x, y + h * 0.06, z, k * 0.83, h * 0.36, k * 0.85);
    }
  } else if (kind === "wreck") {
    let flip = w.w > d;
    let car = new Batch();
    car
      .box(ash, 0, 0.61, 0, 2.1, 0.68, 4.7)
      .box(dark, 0, 1.14, 0.32, 1.88, 0.8, 2.53);
    car.box(0x514b44, 0, 1.59, 0.39, 1.93, 0.143, 2.36, 0.1, 0, 0.12);
    car.box(0x3e3736, 0, 1.02, -1.62, 2.05, 0.11, 1.27, -0.28, 0, 0.1);
    for (let s of [-1, 1]) {
      car.box(0x807566, s * 0.69, 0.69, -2.36, 0.54, 0.24, 0.086);
      for (let j of [-1, 1]) {
        car.cyl(
          0x17181a,
          s * 1.03,
          0.407,
          j * 1.51,
          0.854,
          0.35,
          0.854,
          0,
          0,
          Math.PI / 2,
        );
        car.cyl(
          steel(),
          s * 1.22,
          0.408,
          j * 1.51,
          0.466,
          0.05,
          0.466,
          0,
          0,
          Math.PI / 2,
        );
        car.box(ash, s * 0.96, 1.22, 0.33 + j * 1.07, 0.09, 0.75, 0.12);
      }
      car.box(
        0x322c2a,
        s * 1.17,
        0.92,
        0.35,
        0.17,
        0.74,
        1.07,
        0.24,
        -s * 0.35,
      );
    }
    for (let i = 0; i < car.pos.length; i += 3) {
      let a = car.pos[i],
        c = car.pos[i + 2];
      car.pos[i] = x + (flip ? -c : a);
      car.pos[i + 2] = z + (flip ? a : c);
      if (flip) {
        let n = car.norm[i];
        car.norm[i] = -car.norm[i + 2];
        car.norm[i + 2] = n;
      }
    }
    let offset = b.pos.length / 3;
    b.pos.push(...car.pos);
    b.norm.push(...car.norm);
    b.tint.push(...car.tint);
    b.uv.push(...car.uv);
    for (let i of car.indices) b.indices.push(i + offset);
  } else if (kind === "ruin") {
    const cement = 0x807870;
    for (let j = 0; j < h - 1; j += 3.1) {
      let width = w.w - j * 0.39;
      b.box(j === 0 ? ash : dark, x, j + 1.5, z, width - 0.31, 2.94, d - 0.61);
      b.box(cement, x, j + 0.18, z, width + 0.47, 0.42, d + 0.43, 0, 0, 0.018);
      for (let s of [-1, 1]) {
        for (let i = -width / 2; i <= width / 2; i += 2.6) {
          let height = 2.2 + rng() * 1.5;
          b.box(
            cement,
            x + i,
            j + height / 2,
            z + (s * d) / 2,
            0.67,
            height,
            0.6,
          );
          if (rng() < 0.57)
            b.box(
              ash,
              x + i + 0.9,
              j + 0.55,
              z + (s * d) / 2,
              1.63,
              0.93,
              0.52,
              0.06,
              0,
              rng() * 0.16,
            );
        }
        for (let i = -d / 2; i < d / 2; i += 2.2)
          b.box(cement, x + (s * width) / 2, j + 1.49, z + i, 0.4, 3.1, 0.62);
      }
    }
    for (let i = 0; i < 25; i++) {
      let dx = (rng() - 0.5) * w.w,
        dz = (rng() - 0.5) * d;
      b.box(
        ash,
        x + dx,
        h - 0.53,
        z + dz,
        1 + rng() * 2,
        rng() * 2,
        1.5,
        rng(),
        rng(),
        rng(),
      );
      b.box(
        dark,
        x + dx,
        h,
        z + dz,
        0.066,
        rng() * 4,
        0.063,
        0.12,
        rng(),
        rng() * 0.64,
      );
    }
  }
  function steel() {
    return 0x797470;
  }
}
export function rubble(batch, x, y, z, rng, count, radius) {
  for (let i = 0; i < count; i++) {
    let k = rng() * 0.39 + 0.074;
    batch.box(
      [0x475159, 0x64584d, 0x302d28, 0x9c8b7b][i % 4],
      x + (rng() - 0.5) * radius,
      y + k * 0.095,
      z + (rng() - 0.5) * radius,
      k,
      k * 0.42,
      k * 0.72,
      rng(),
      rng() * 3,
      rng() * 0.49,
    );
  }
}
export function inferno(scene, game, glow) {
  const fires = game.walls.filter((w) => w.kind === "wreck");
  let pool = [],
    count = 15;
  for (let i = 0; i < count; i++) {
    let smoke = i >= 8;
    let m = new T.Sprite(
      new T.SpriteMaterial({
        map: glow,
        transparent: true,
        depthWrite: false,
        blending: smoke ? T.NormalBlending : T.AdditiveBlending,
      }),
    );
    m.material.color.set(smoke ? 0x292a31 : i % 2 ? 0xff3704 : 0xffae22);
    scene.add(m);
    pool.push(m);
  }
  let light = new T.PointLight(0xff5d1a, 14, 9);
  scene.add(light);
  return (t, camera) => {
    let best = 86,
      source;
    for (let f of fires) {
      if (f.dead) continue;
      let dist = Math.hypot(camera.position.x - f.x, camera.position.z - f.z);
      if (dist < best) {
        source = f;
        best = dist;
      }
    }
    light.visible = !!source;
    if (source) {
      light.position.set(source.x, source.y + 2.7, source.z);
      light.intensity = 23 + Math.sin(t * 23) * 7;
    }
    for (let i = 0; i < count; i++) {
      let m = pool[i];
      m.visible = !!source;
      if (!source) continue;
      let smoke = i >= 8,
        k = (t * (smoke ? 0.37 : 1.55) + i * 0.3819) % 1;
      m.position.set(
        source.x + Math.sin(i * 12.3) * 0.65 + (smoke ? k * k * 4 : 0),
        source.y + (smoke ? 1.9 + k * 9 : 1 + k * 2.7),
        source.z + Math.cos(i * 1.9),
      );
      m.scale.set(
        smoke ? 4 + k * 5 : 2.48 - k,
        smoke ? 5 + k * 5 : 3.85 - k * 2,
        1,
      );
      m.material.opacity = (1 - k) * (smoke ? 0.86 : 1.4);
    }
  };
}
