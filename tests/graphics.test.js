import { test } from "node:test";
import assert from "node:assert/strict";
import { weapon, soldier, vehicle } from "../src/models.js";
function check(root) {
  root.traverse((o) => {
    if (!o.geometry) return;
    const g = o.geometry;
    for (let a of Object.values(g.attributes))
      assert.ok(a.array.every(Number.isFinite));
    assert.ok(g.index.array.every((i) => i < g.attributes.position.count));
    assert.ok(g.attributes.position.count > 0);
    g.dispose();
  });
}
test("models and both detail levels have finite coordinates and valid indices", () => {
  for (let fine of [false, true]) {
    for (let i = 0; i < 16; i++)
      check(soldier(i % 4, 0x775544, i >> 3, i, fine));
    for (let i = 1; i <= 6; i++) check(vehicle(i, 0, fine));
  }
  for (let skin = 0; skin < 8; skin++)
    for (let id = 0; id < 4; id++)
      check(weapon(id, skin, skin, 0x3e4045, true, skin % 2));
});
