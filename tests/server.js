import { createServer } from "node:http";
import { readFileSync } from "node:fs";

const page = readFileSync(new URL("../dist/index.html", import.meta.url));
createServer((request, response) => {
  if (request.url !== "/" && request.url !== "/index.html") {
    response.writeHead(404).end();
    return;
  }
  response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
  response.end(page);
}).listen(4173, "127.0.0.1");
