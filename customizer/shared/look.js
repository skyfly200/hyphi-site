// Looks: one seed can grow many.
//
// Look 1 is the seed as it is, so every design from before looks existed still
// grows the same shape. Look n (2 and up) grows from
//   SHA-256("hyphi.look.v1|" + seedBytes(seed) + "|" + n), written as a 0x seed,
// where seedBytes() is the seed scheme's own encoding (customizer/src/seed.js).
//
// For a light with a PhysNFT chip, the seed is the chip's main public key
// (0x, then x and y) and n is the salt its buyer picked. Anyone with those two
// can grow the same look again. See docs/chip-looks.md.
import { sha256, seedBytes, toHex } from "../src/seed.js";

export const MAX_LOOK = 9999;

export function lookSeed(seed, look = 1) {
  const n = Number(look);
  if (!Number.isInteger(n) || n < 1 || n > MAX_LOOK) throw new Error(`look must be a whole number from 1 to ${MAX_LOOK}`);
  if (n === 1) return String(seed);
  const text = new TextEncoder();
  return `0x${toHex(sha256(Uint8Array.from([...text.encode("hyphi.look.v1|"), ...seedBytes(seed), ...text.encode(`|${n}`)])))}`;
}
