import { test, expect } from "@playwright/test";
test("iPhone landscape menu, loadout, touch controls and pause", async ({
  page,
}) => {
  const errors = [];
  page.on("pageerror", (err) => errors.push(err.message));
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  await page.goto("/");
  const tap = (k, v) =>
    page
      .locator(
        '[data-k="' +
          k +
          '"]' +
          (v === undefined ? "" : '[data-v="' + v + '"]'),
      )
      .tap();
  await expect(page.locator(".map")).toHaveCount(3);
  await tap("tab", 1);
  await tap("skin", 7);
  await tap("gun", 3);
  await tap("knife", 1);
  await tap("apply");
  await tap("tab", 2);
  await tap("suit", 2);
  await tap("apply");
  await tap("tab", 3);
  await tap("show", 2);
  await tap("apply");
  await tap("map", 1);
  await tap("deploy");
  await expect(page.locator("[data-k=mode]")).toHaveCount(1);
  await tap("ok");
  await tap("start");
  await expect(page.locator("#stats")).toContainText("AX-17", {
    timeout: 30000,
  });
  await page.tap("#aim");
  await expect(page.locator("#aim")).toHaveClass("on", { timeout: 15000 });
  await page.tap("#fire");
  await expect(page.locator("#stats strong")).not.toHaveText("32", {
    timeout: 15000,
  });
  await page.tap("#switch");
  await expect(page.locator("#stats")).toContainText("КЛИНОК", {
    timeout: 15000,
  });
  await page.tap("#pause");
  await tap("fps", 60);
  await tap("home");
  await expect(page.locator("h1")).toContainText("Станция");
  expect(errors).toEqual([]);
});
