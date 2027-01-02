# Looks from a chip

Status: proposal, Dec 23, 2026. The look steps are in the customizers of this draft. The chip part is not built. It needs a decision and the answers in section 5.

## 1. The problem

A Hyphi Sprout or Hyphi Planter grows its pattern from a seed. In the PhysNFT plan, the seed is the public key of the chip in that light. The key is made on the board and cannot be chosen. A buyer who designs a light before a board is assigned thus sees a pattern that their light cannot have.

The Hyphi Stem has no chip and no seed. This document does not apply to it.

## 2. The rule

```
grow from = look 1:  the seed, as it is
            look n:  SHA-256("hyphi.look.v1|" + seed bytes + "|" + n), as a 0x seed
seed      = the main public key of the chip: 0x, then x (32 bytes), then y (32 bytes)
n         = the look the buyer picked (the salt), 1 to 9999
```

- The code is `lookSeed()` in `customizer/shared/look.js`. `tests/look.test.mjs` fixes its values.
- One chip has 9,999 looks. The buyer steps through them and keeps one.
- The key and `n` are both public. Anyone can grow the pattern again and compare it with the light.
- `n` does not prove that a light is genuine. The signature of the chip does that.
- Pattern, size, depth and color stay separate choices.

## 3. How a buyer gets the exact look

### A board is in stock

1. When a board is built, its public key is read and added to the shop. The private key never leaves the chip.
2. When a visitor starts a design, the shop holds one free chip for them. The preview grows from the key of that chip.
3. The visitor steps through the looks. The preview is exact.
4. The hold ends after 24 hours, or after 7 days in a cart. The chip is then free again.
5. When the order is paid, that chip belongs to that order. The packing list names the board to use.

No disclaimer is necessary.

### No board exists yet (pre-order, or no free chip)

1. The preview uses a stand-in seed. The page says that the final look comes from the chip.
2. When the board for the order is built, the buyer gets a link to the looks of their real chip.
3. The buyer picks one. Nothing is printed before that. If the buyer does not answer in 14 days, the light gets look 1.

## 4. If a chip fails

The print is already made from the first key. The record keeps that key and `n`, so the pattern can still be checked after a new chip is put in.

## 5. What this needs from the PhysNFT spec

| # | Question | Proposal |
| --- | --- | --- |
| 1 | Where does `n` go? | In the twin manifest, next to `relic.mainKey`: `"look": { "scheme": "hyphi.look.v1", "engine": "...", "n": 7 }` |
| 2 | Can it change after mint? | No. The print cannot change. |
| 3 | Which key is the seed after a chip replacement? | The first main key. The manifest keeps it. |
| 4 | Are the key bytes `x` then `y`, 64 bytes, with no prefix? | Yes, as in `mainKey` of the draft spec. |
| 5 | Can the builder read the public key before the mint? | Yes. Provisioning rule 4 of the draft spec does this. |

No contract change is necessary for this proposal.

## 6. What the shop still needs

- A table of chips: public key, product, board number, state (free, held, sold), order.
- A way to add keys in bulk from the provisioning step.
- The hold and its end time, and a limit for each visitor so that one person cannot hold all chips.
- The email with the link for pre-orders.
