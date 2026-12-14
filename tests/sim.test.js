import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Battle, gun } from "../src/game.js";
const wasm = readFileSync("./target/wasm32-unknown-unknown/release/rift.wasm");
const core = new WebAssembly.Instance(new WebAssembly.Module(wasm)).exports;
const make = (map = 0, mode = 0) =>
  new Battle(core, { map, mode, weapon: 0, level: 1, agent: 0 });
let seed = 21;
Math.random = () =>
  (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
for (const map of [0, 1, 2])
  test("full match " + map, () => {
    const game = make(map);
    for (let a of game.actors) {
      assert.ok(core.clear(a.x, a.z, a.mode ? 1.65 : 0.41, a.y));
      for (let i = 0; i < 3; i++)
        assert.ok(core.cost(i + (a.mode ? 3 : 0), a.x, a.z) < 65535);
    }
    let entered = new Set(),
      pilots = new Set();
    for (let n = 0; n < 11000 && !game.done; n++) {
      game.tick(1 / 30);
      for (let a of game.actors) {
        assert.ok(Number.isFinite(a.x + a.y + a.z + a.hp));
        if (a.mode && a.moving > 0) pilots.add(a.mode);
        if (
          game.points.some((p) => Math.hypot(p.x - a.x, p.z - a.z) < 5.5) &&
          a.y < 3
        )
          entered.add(a.i);
      }
    }
    console.log(
      game.time,
      game.score,
      game.actors.map((a) => a.kills),
      entered,
    );
    assert.ok(game.done);
    assert.ok(game.score.every((x) => x > 5));
    assert.ok(entered.size >= 8);
    if (map !== 1) assert.ok(pilots.has(1));
    if (map === 0) assert.ok(pilots.has(2));
  });
test("shoot, reload, switch", () => {
  let game = make(),
    a = game.me,
    b = game.actors[8];
  game.actors = [a, b];
  game.time = 2;
  b.x = 0;
  b.z = a.z - 5;
  b.floor = game.height(b.x, b.z);
  b.think = 100;
  b.decide = 100;
  for (let i = 0; i < 5; i++) {
    a.cool = 0;
    game.shoot(a);
  }
  assert.equal(a.kills, 1);
  game.reload(a);
  assert.ok(a.reload > 0);
  for (let i = 0; i < 100; i++) game.tick(0.02);
  assert.equal(a.ammo, 32);
  game.toggle();
  assert.equal(gun(a), 3);
  game.toggle();
  assert.equal(gun(a), 0);
});
test("destruction opens a route and restores line of sight", () => {
  const game = make(2);
  const b = game.walls.find((w) => w.kind === "box" && w.x === 6);
  const at = { x: b.x, z: b.z, y: 1 };
  const before = core.cost(1, b.x, b.z);
  assert.equal(before, 65535);
  assert.equal(core.clear(b.x, b.z, 0.5, 0), 0);
  game.impact(at, 25);
  assert.ok(!b.dead);
  game.impact(at, 50);
  assert.ok(b.dead);
  assert.ok(core.clear(b.x, b.z, 0.5, 0));
  assert.ok(core.cost(1, b.x, b.z) < before);
  assert.equal(core.trace(b.x, 1, b.z, 1, 0, 0, 3), 3);
});
test("terrain, jump and landing", () => {
  const game = make();
  game.actors = [game.me];
  for (let i = 0; i < 80; i++) game.tick(1 / 60, { jump: i === 0, z: 1 });
  assert.equal(game.me.y, 0);
  assert.equal(game.me.floor, core.elevation(game.me.x, game.me.z));
  assert.ok(game.me.sprint);
  game.tick(0.016, { duck: true });
  assert.ok(game.me.slide > 0);
});
for (const mode of [1, 2, 3, 4, 5, 6])
  test("vehicle " + mode + " drive, exit and land", () => {
    const game = make(0, mode),
      a = game.me;
    game.actors = [a];
    assert.equal(a.mode, mode);
    let start = a.z;
    for (let n = 0; n < 65; n++) game.tick(1 / 60, { z: 1 });
    assert.ok(a.z < start - 3);
    if (mode === 2 || mode === 5) assert.ok(a.y > 10);
    game.toggle();
    assert.equal(a.mode, 0);
    for (let n = 0; n < 1100; n++) game.tick(1 / 60);
    assert.ok(!a.chute);
    assert.ok(Number.isFinite(a.x + a.y + a.z + a.floor));
    assert.ok(a.y >= 0 && a.y <= 10);
    assert.equal(a.hp, a.max);
  });
