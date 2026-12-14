import { build } from "esbuild";
import {
  readFileSync as read,
  writeFileSync as write,
  mkdirSync,
} from "node:fs";
const data = (path, type) =>
  "data:" + type + ";base64," + read("assets/" + path).toString("base64");
const wasm = read("target/wasm32-unknown-unknown/release/rift.wasm").toString(
  "base64",
);
const js = (
  await build({
    entryPoints: ["src/main.js"],
    bundle: true,
    write: false,
    minify: true,
    legalComments: "inline",
    target: "safari16",
    define: { WASM: JSON.stringify(wasm) },
  })
).outputFiles[0].text;
const css = read("src/style.css", "utf8")
  .replace("@FONT", data("oswald.ttf", "font/ttf"))
  .replace(/@(alps|metro|city)/g, (_, k) => data(k + ".jpg", "image/jpeg"));
const html = read("index.html", "utf8")
  .replace("/* STYLE */", () => css)
  .replace("/* SCRIPT */", () => js.replace(/<\/script/gi, "<\\/script"));
mkdirSync("dist", { recursive: true });
write(
  "dist/credits.txt",
  read("assets/OFL.txt", "utf8") +
    "\n" +
    read("node_modules/three/LICENSE", "utf8"),
);
// Retain both notices when the standalone file is copied without its directory.
const notices = read("dist/credits.txt", "utf8").replaceAll("--", "—");
write(
  "dist/index.html",
  html.replace("</body>", () => "<!--\n" + notices + "\n-->\n</body>"),
);
