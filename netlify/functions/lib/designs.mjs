// Saved customer designs.
//
// A design is a product, the generator version that drew it (`engine`) and the
// settings the customer picked. That is enough to draw or print it again. What
// each product may hold is data: products/design-schema.json.
//
// The browser's settings are never trusted: cleanDesign() keeps only known keys
// with allowed values. The id is a hash of the content, so saving is safe to
// repeat and a stored row never changes.
import { isOffered } from '../../../products/offered.js';
import { createHash } from 'node:crypto';
import { seedDigest, toHex } from '../../../customizer/src/seed.js';
import { lookSeed } from '../../../customizer/shared/look.js';
import { MAX_SEED, cleanText as clean, seedProblem } from '../../../customizer/shared/seed-check.js';   // the customizers' own rule

export { MAX_SEED };
export const SAVES_PER_HOUR = 500;    // new designs from links and carts; a guard against floods

const B32 = '0123456789abcdefghjkmnpqrstvwxyz';

/** JSON with sorted keys, so equal settings always hash the same. */
export function canonical(v) {
  if (Array.isArray(v)) return `[${v.map(canonical).join(',')}]`;
  if (v && typeof v === 'object') {
    return `{${Object.keys(v).sort().map(k => `${JSON.stringify(k)}:${canonical(v[k])}`).join(',')}}`;
  }
  return JSON.stringify(v);
}

/** 16 base32 characters (80 bits) of the content hash. */
export function designId(slug, engine, settings) {
  const h = createHash('sha256').update(canonical({ slug, engine, settings })).digest();
  let bits = 0, n = 0, out = '';
  for (const b of h) {
    n = (n << 8) | b; bits += 8;
    while (bits >= 5 && out.length < 16) { bits -= 5; out += B32[(n >> bits) & 31]; }
    n &= (1 << bits) - 1;
  }
  return out;
}

function fieldValue(field, raw, product) {
  if (raw == null || raw === '') return null;
  if (field.kind === 'option') {
    const o = product?.options?.find(x => x.id === field.key);
    // a choice that can only be looked at so far is still part of the design; pricing.mjs is what refuses to sell it
    const c = o?.choices.find(x => x.id === String(raw) && (!x.soon || x.preview));
    return c ? { value: c.id, label: o.label, text: c.label } : null;
  }
  if (field.kind === 'choice') {
    const given = String(raw), v = field.was && Object.hasOwn(field.was, given) ? field.was[given] : given;      // was: choices that got another name
    return Object.hasOwn(field.values, v) ? { value: v, label: field.label, text: field.values[v] } : null;
  }
  if (field.kind === 'number') {
    const n = Number(raw);
    if (!Number.isFinite(n) || n < field.min || n > field.max) return null;
    const v = Number(n.toFixed(field.decimals));
    const shown = field.scale ? Number((v * field.scale).toFixed(2)) : v.toFixed(field.decimals);   // stored in mm, read in cm
    return { value: v, label: field.label, text: `${shown}${field.unit ?? ''}` };
  }
  if (field.kind === 'seed') {
    const s = clean(raw);
    return s && s.length <= MAX_SEED ? { value: s, label: field.label, text: s } : null;
  }
  return null;
}

/**
 * Check raw settings and build the record to store, or null when the product
 * has no schema. Unknown keys and values that aren't allowed are left out.
 * `options` (the priced choices of a cart line) win over the settings, so a
 * design never disagrees with what was charged.
 */
export function cleanDesign({ schema, catalog }, slug, raw = {}, options = {}) {
  const spec = Object.hasOwn(schema.products, String(slug)) ? schema.products[slug] : null;
  const product = catalog.products.find(p => p.slug === slug);
  if (!spec || !product) return null;
  const input = { ...(raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}), ...options };
  const settings = {}, details = [];
  for (const field of spec.fields) {
    const v = fieldValue(field, input[field.key], product) ?? fieldValue(field, field.default, product);
    if (!v) continue;
    settings[field.key] = v.value;
    details.push({ key: field.key, label: v.label, text: v.text, role: field.kind === 'option' ? 'option' : field.role });
  }
  // a choice that is not offered with the others, such as fairy lights in a closed shape, becomes the usual one
  for (const field of spec.fields.filter(f => f.kind === 'option')) {
    const choice = product.options?.find(o => o.id === field.key)?.choices.find(c => c.id === settings[field.key]);
    if (isOffered(choice, settings)) continue;
    const usual = product.options.find(o => o.id === field.key).choices.find(c => !c.soon && isOffered(c, settings)), v = fieldValue(field, usual.id, product);
    settings[field.key] = v.value;
    details.find(d => d.key === field.key).text = v.text;
  }
  return {
    id: designId(slug, spec.engine, settings),
    slug, name: product.name, version: schema.version, engine: spec.engine,
    settings, details, fingerprint: fingerprint(spec, settings.seed, settings.look),
  };
}

/** The sha256 the generator grows from; the customizer shows its first 16 characters. */
function fingerprint(spec, seed, look = 1) {
  if (!spec.fingerprint || !seed) return null;
  try {
    return toHex(seedDigest(lookSeed(seed, look), spec.fingerprint));
  } catch {
    return null; // "0x" followed by something that isn't hex
  }
}

/**
 * Why a cart line can't be made, in words for the buyer, or null when it is fine. A piece that grows from a seed
 * needs one we can grow. Checkout asks this for each line before it takes any payment.
 */
export function designProblem(ctx, slug, raw = {}, options = {}) {
  if (!Object.hasOwn(ctx.schema.products, String(slug))) return null;
  if (!ctx.schema.products[slug].fields.some(f => f.kind === 'seed')) return null;
  const design = cleanDesign(ctx, slug, raw, options);
  if (!design) return null;
  const { seed } = design.settings;
  if (!seed) return `${design.name} needs a seed. Open it in 3D, pick a seed and add it to your cart again.`;
  const problem = seedProblem(seed);
  return problem ? `${design.name}: ${problem} Open it in 3D, press Randomize all and add it to your cart again.` : null;
}

/**
 * Give each priced cart line its design. A line without one (added on the
 * product page) still gets a record of its options. The seed, the look and fields
 * marked `receipt` join the line's description, so they are on the receipt and in
 * the order emails.
 */
export function attachDesigns(ctx, lines, items = []) {
  return lines.map((line, i) => {
    const design = cleanDesign(ctx, line.product.slug, items[i]?.design, line.options);
    const { seed, look } = design?.settings ?? {};
    const shown = ctx.schema.products[line.product.slug]?.fields.filter(f => f.receipt).map(f => design.details.find(d => d.key === f.key)) ?? [];
    return { ...line, design, description: [line.description, ...shown.map(d => d && `${d.label}: ${d.text}`), seed && `Seed: ${seed}`, seed && look > 1 && `Look: ${look}`].filter(Boolean).join(' · ') };
  });
}

/** Insert designs that aren't stored yet. Safe to repeat. */
export async function storeDesigns(db, designs, { source } = {}) {
  const rows = [...new Map(designs.filter(Boolean).map(d => [d.id, d])).values()];
  if (!rows.length) return;
  await db.query(
    `INSERT INTO designs (id, product_slug, product_name, schema_version, engine, settings, details, fingerprint, share_count, cart_count)
     SELECT id, slug, name, version, engine, settings, details, fingerprint, $2::int, $3::int
     FROM jsonb_to_recordset($1::jsonb)
       AS x(id text, slug text, name text, version int, engine text, settings jsonb, details jsonb, fingerprint text)
     ON CONFLICT (id) DO UPDATE SET last_seen_at = now(),
       share_count = designs.share_count + EXCLUDED.share_count, cart_count = designs.cart_count + EXCLUDED.cart_count`,
    [JSON.stringify(rows), source === 'share' ? 1 : 0, source === 'cart' ? 1 : 0]);
}

/** Save one design from the public endpoint. Returns false when too many new ones came in this hour. */
export async function saveDesign(db, design, source) {
  const [{ busy }] = await db.query(
    `SELECT (SELECT count(*) FROM designs WHERE created_at > now() - interval '1 hour') >= $2
        AND NOT EXISTS (SELECT 1 FROM designs WHERE id = $1) AS busy`, [design.id, SAVES_PER_HOUR]);
  if (busy) return false;
  await storeDesigns(db, [design], { source });
  return true;
}

const ORDERED = `(SELECT COALESCE(sum(i.quantity), 0)::int FROM order_items i JOIN orders o ON o.id = i.order_id
                  WHERE i.design_id = d.id AND o.status IN ('paid', 'fulfilled', 'shipped'))`;

/** For the admin page: the latest designs, and totals per product. */
export async function listDesigns(db, { product = null, limit = 60 } = {}) {
  const designs = await db.query(
    `SELECT d.*, ${ORDERED} AS ordered FROM designs d
     WHERE ($1::text IS NULL OR d.product_slug = $1) ORDER BY d.last_seen_at DESC LIMIT $2`, [product, limit]);
  const totals = await db.query(
    `SELECT d.product_slug, max(d.product_name) AS product_name, count(*)::int AS designs, sum(d.share_count)::int AS shares,
            sum(d.cart_count)::int AS carts, sum(${ORDERED})::int AS ordered
     FROM designs d GROUP BY d.product_slug ORDER BY designs DESC`);
  return { designs, totals };
}

export async function getDesign(db, id) {
  const [row] = await db.query(
    `SELECT d.*, CASE WHEN t.product_slug IS NOT NULL THEN
       json_build_object('line', t.line, 'form', t.form, 'electronics', t.electronics, 'design', t.design, 'mount', t.mount) END AS terms
     FROM designs d LEFT JOIN product_terms t ON t.product_slug = d.product_slug WHERE d.id = $1`, [String(id)]);
  return row ?? null;
}

/**
 * The design as a file, laid out like the PhysNFT twin manifest (physnft
 * docs/SPEC.md section 7, draft of Dec 2026): ERC-721 metadata, `relic`, and
 * our own `hyphi` block with everything a generator or slicer needs.
 * Generators take `growFrom` as their seed: it is the seed with its look worked in.
 *
 * This is one design, before a piece exists. A finished piece gets its own
 * manifest: the PhysNFT side fills image, relic.mainKey, relic.appKeys and
 * relic.designFiles, and sets relic.previous when the twin changes.
 */
export function designFile(row) {
  const { seed, look = 1 } = row.settings;
  let growFrom = null;
  try { if (seed) growFrom = lookSeed(seed, look); } catch { /* "0x" and then something that isn't hex */ }
  return {
    name: row.product_name,
    description: row.details.filter(d => d.role !== 'preview').map(d => `${d.label}: ${d.text}`).join(' · '),
    image: null,
    attributes: row.details.map(d => ({ trait_type: d.label, value: d.text })),
    relic: { version: 1, previous: null, mainKey: null, appKeys: [], designFiles: null, state: {} },
    hyphi: {
      design: row.id, product: row.product_slug, terms: row.terms ?? null, schema: row.schema_version, engine: row.engine,
      settings: row.settings, growFrom, fingerprint: row.fingerprint,
      previewOnly: row.details.filter(d => d.role === 'preview').map(d => d.key),
      createdAt: row.created_at,
    },
  };
}
