// Node-only asset loader (kept separate so the browser bundle never imports node:fs).
import { readFile } from "node:fs/promises";
import { loadAssets, loadOrnamentAssets } from "./assets.js";

export function loadAssetsNode(dirUrl, options) {
  const at = (name) => new URL(name, dirUrl);
  return loadAssets(
    async (name) => {
      const buf = await readFile(at(name));
      return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
    },
    async (name) => JSON.parse(await readFile(at(name), "utf8")),
    options,
  );
}

export function loadOrnamentAssetsNode(dirUrl, shapes) {
  const at = (name) => new URL(name, dirUrl);
  return loadOrnamentAssets(
    async (name) => {
      const buf = await readFile(at(name));
      return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
    },
    async (name) => JSON.parse(await readFile(at(name), "utf8")),
    shapes,
  );
}
