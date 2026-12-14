import { defineConfig } from "@playwright/test";
import { existsSync } from "node:fs";
export default defineConfig({
  testDir: "./tests",
  testMatch: "play.spec.js",
  timeout: 150000,
  use: {
    baseURL: "http://127.0.0.1:4173",
    browserName: process.env.RIFT_WEBKIT ? "webkit" : "chromium",
    isMobile: true,
    launchOptions: process.env.RIFT_WEBKIT
      ? {}
      : {
          executablePath:
            !process.env.CI && existsSync("/usr/bin/chromium")
              ? "/usr/bin/chromium"
              : undefined,
          args: ["--enable-unsafe-swiftshader"],
        },
    viewport: { width: 844, height: 390 },
    hasTouch: true,
  },
  webServer: {
    command: "python3 -m http.server 4173 --bind 127.0.0.1 --directory dist",
    url: "http://127.0.0.1:4173/",
    reuseExistingServer: false,
  },
});
