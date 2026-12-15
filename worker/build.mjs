import { readFileSync, writeFileSync, readdirSync } from "node:fs";
import { extname } from "node:path";
const root = new URL("../frontend/dist/", import.meta.url);
const types = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".css": "text/css",
  ".woff2": "font/woff2",
};
const files = {};
for (const file of [
  "index.html",
  ...readdirSync(new URL("assets/", root)).map((f) => "assets/" + f),
]) {
  files[file === "index.html" ? "/" : "/" + file] = [
    types[extname(file)],
    readFileSync(new URL(file, root), "base64"),
  ];
}
writeFileSync(
  new URL("assets.mjs", import.meta.url),
  "export default " + JSON.stringify(files),
);
