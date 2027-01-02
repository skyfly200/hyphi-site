// Made-up orders for /admin/?sample (admin.js). Everything stays in this tab:
// nothing is sent, saved or charged. Names and addresses are invented.
import samplePrint from './print-sample.js';

const DESIGNS = {
  clipA: {"id":"5j3dn20hntdzqxtj","slug":"glow-flora-clip","name":"Hyphi Stem","settings":{"color":"white","finish":"textured","light":"double","topper":"lily","case":"white","len":120},"details":[{"key":"color","label":"Charm color","text":"White","role":"option"},{"key":"finish","label":"Charm finish","text":"Textured","role":"option"},{"key":"light","label":"Light","text":"Double-ended filament","role":"option"},{"key":"topper","label":"Charm","text":"Folded lily","role":"option"},{"key":"case","label":"Case color","text":"White with black logo","role":"option"},{"key":"len","label":"Stem length","text":"12 cm","role":"build"}]},
  clipB: {"id":"m6hd8avxp8z8y46n","slug":"glow-flora-clip","name":"Hyphi Stem","settings":{"color":"red","finish":"glossy","light":"rgb","topper":"lily","case":"black-purple","len":80},"details":[{"key":"color","label":"Charm color","text":"Red","role":"option"},{"key":"finish","label":"Charm finish","text":"Glossy","role":"option"},{"key":"light","label":"Light","text":"5 mm color-cycling LED","role":"option"},{"key":"topper","label":"Charm","text":"Folded lily","role":"option"},{"key":"case","label":"Case color","text":"Black with purple logo","role":"option"},{"key":"len","label":"Stem length","text":"8 cm","role":"build"}]},
  clipC: {"id":"ehgwxq12vp2chwg9","slug":"glow-flora-clip","name":"Hyphi Stem","settings":{"color":"white","finish":"textured","light":"single","topper":"lily","case":"black-purple","len":110},"details":[{"key":"color","label":"Charm color","text":"White","role":"option"},{"key":"finish","label":"Charm finish","text":"Textured","role":"option"},{"key":"light","label":"Light","text":"Single-ended filament","role":"option"},{"key":"topper","label":"Charm","text":"Folded lily","role":"option"},{"key":"case","label":"Case color","text":"Black with purple logo","role":"option"},{"key":"len","label":"Stem length","text":"11 cm","role":"build"}]},
  clipD: {"id":"ypsm1d418gswr5sk","slug":"glow-flora-clip","name":"Hyphi Stem","settings":{"color":"white","finish":"glossy","light":"double","topper":"lily","case":"gray-white","len":80},"details":[{"key":"color","label":"Charm color","text":"White","role":"option"},{"key":"finish","label":"Charm finish","text":"Glossy","role":"option"},{"key":"light","label":"Light","text":"Double-ended filament","role":"option"},{"key":"topper","label":"Charm","text":"Folded lily","role":"option"},{"key":"case","label":"Case color","text":"Gray with white logo","role":"option"},{"key":"len","label":"Stem length","text":"8 cm","role":"build"}]},
  sprout: {"id":"5mnwr8evvavga6aq","slug":"smart-sprout","name":"Hyphi Sprout","settings":{"solid":"dodeca","seed":"midnight garden","look":4,"pattern":"hyphae","opattern":"voronoi","case":"purple","stem":"green"},"details":[{"key":"solid","label":"Charm","text":"Dodecahedron","role":"option"},{"key":"seed","label":"Seed","text":"midnight garden","role":"build"},{"key":"look","label":"Look","text":"4","role":"build"},{"key":"pattern","label":"Case texture","text":"Hyphae","role":"build"},{"key":"opattern","label":"Window pattern","text":"Voronoi","role":"build"},{"key":"case","label":"Case color","text":"Purple","role":"preview"},{"key":"stem","label":"Stem color","text":"Green","role":"preview"}]},
  home: {"id":"dah1vmpbj4mvk4zt","slug":"glow-flora-home","name":"Hyphi Planter","settings":{"blooms":"3","pot":"black","seed":"creek stones","look":1,"sp":"pebbles","tp":"auto","size":3,"depth":0.6,"paper":"white"},"details":[{"key":"blooms","label":"Blooms","text":"3 blooms","role":"option"},{"key":"pot","label":"Pot","text":"Matte black","role":"option"},{"key":"seed","label":"Seed","text":"creek stones","role":"build"},{"key":"look","label":"Look","text":"1","role":"build"},{"key":"sp","label":"Side pattern","text":"Pebbles","role":"build"},{"key":"tp","label":"Top pattern","text":"Chosen by the seed","role":"build"},{"key":"size","label":"Pattern size","text":"3.0x","role":"build"},{"key":"depth","label":"Groove depth","text":"0.6 mm","role":"build"},{"key":"paper","label":"Charm color","text":"White","role":"preview"}]},
};

const DAY = 864e5;
const ago = (days) => new Date(Date.now() - days * DAY).toISOString();
const item = (design, qty, cents, preorder = false) => ({
  slug: design.slug, name: design.name, qty, cents, preorder, description: '',
  design: design.id, settings: design.settings, details: design.details,
});
const order = (id, days, status, who, items, more = {}) => ({
  id, status, created_at: ago(days), currency: 'usd', livemode: false, refunded_cents: 0, notes: null,
  total_cents: items.reduce((sum, i) => sum + i.qty * i.cents, 0) + 700,
  email: `${who.toLowerCase()}@example.com`, shipping_name: `${who} Sample`, shipping_service: 'USPS Ground Advantage',
  shipping_address: { line1: '100 Example Street', city: 'Sampletown', state: 'CO', postal_code: '00000', country: 'US' },
  waiting: items.some(i => i.preorder), items, ...more,
});
const orders = [
  order(14, 0.05, 'paid', 'Ash', [item(DESIGNS.clipC, 3, 3000)]),
  order(13, 0.08, 'paid', 'Remy', [item(DESIGNS.clipD, 1, 3000), item(DESIGNS.clipC, 1, 3000)]),
  order(12, 0.1, 'paid', 'Robin', [item(DESIGNS.clipA, 2, 3000)]),
  order(11, 1, 'paid', 'Kai', [item(DESIGNS.clipB, 1, 3000)], { notes: 'Gift. Leave the price out of the box.' }),
  order(10, 2, 'paid', 'Alex', [item(DESIGNS.sprout, 1, 19900, true)]),
  order(9, 3, 'paid', 'Sam', [item(DESIGNS.sprout, 2, 19900, true)]),
  order(8, 5, 'fulfilled', 'Jules', [item(DESIGNS.clipA, 1, 3000)]),
  order(7, 9, 'shipped', 'Noor', [item(DESIGNS.clipB, 3, 3000)], { tracking_carrier: 'USPS', tracking_number: 'SAMPLE-TRACKING' }),
  order(6, 10, 'paid', 'Lane', [item(DESIGNS.clipA, 1, 3000)]),
  order(5, 11, 'paid', 'Drew', [item(DESIGNS.clipA, 1, 3000)]),
];
const VIEWS = {
  pack: o => o.status === 'paid' && !o.waiting, preorder: o => o.status === 'paid' && o.waiting,
  packed: o => o.status === 'fulfilled', shipped: o => o.status === 'shipped',
  unpaid: o => ['pending', 'cancelled'].includes(o.status), refunded: o => o.status === 'refunded', all: () => true,
};
const shown = new Set();
const switched = {};
const batches = { 'glow-flora-clip': { cap: 25, taken: 7, left: 18 } };
const saved = Object.values(DESIGNS).map((d, i) => ({
  id: d.id, product_slug: d.slug, product_name: d.name, settings: d.settings, details: d.details,
  last_seen_at: ago(i + 0.2), share_count: [1, 0, 3, 2][i], cart_count: [2, 1, 0, 0][i],
}));
const sold = (id) => orders.flatMap(o => o.items).filter(i => i.design === id).reduce((n, i) => n + i.qty, 0);
const waiting = () => {
  const by = new Map();
  for (const o of orders.filter(VIEWS.preorder)) for (const i of o.items.filter(x => x.preorder)) {
    const w = by.get(i.slug) ?? { slug: i.slug, name: i.name, orders: 0, units: 0, oldest: o.created_at };
    by.set(i.slug, { ...w, orders: w.orders + 1, units: w.units + i.qty, oldest: w.oldest < o.created_at ? w.oldest : o.created_at });
  }
  return [...by.values()];
};

const print = samplePrint(orders);

/** Answers the page's calls like /api/admin/* does. */
export default async function sample(path, body) {
  const [name, query = ''] = path.split('?');
  if (/^(print|work)(\/|$)/.test(name)) return print(name, body);
  if (name === 'session') return { email: 'sample@example.com' };
  if (name === 'summary') {
    return {
      orders: Object.fromEntries(Object.entries(VIEWS).map(([k, fits]) => [k, orders.filter(fits).length])),
      subscribers: { confirmed: 42, pending: 3, unsubscribed: 2 }, review: 0, print: print.count(), email: false, test: true,
      campaign: { ready: false, reason: 'no mailing address is set (MAIL_FOOTER_ADDRESS)', recipients: 42, days: 1 },
    };
  }
  if (name === 'orders') {
    const view = new URLSearchParams(query).get('view');
    const list = orders.filter(VIEWS[view] ?? VIEWS.all);
    return { orders: ['pack', 'preorder'].includes(view) ? list.reverse() : list };
  }
  if (name === 'preorders') return { waiting: waiting(), interest: [{ slug: 'smart-sprout', people: 18 }, { slug: 'glow-flora-home', people: 11 }] };
  if (name === 'preorders/release') {
    const list = orders.filter(o => VIEWS.preorder(o) && o.items.some(i => i.slug === body.slug));
    for (const o of list) o.waiting = false;
    return { released: list.length };
  }
  if (name === 'designs') {
    const designs = saved.map(d => ({ ...d, ordered: sold(d.id) }));
    const totals = [...new Set(designs.map(d => d.product_slug))].map((slug) => {
      const own = designs.filter(d => d.product_slug === slug), sum = (k) => own.reduce((n, d) => n + d[k], 0);
      return { product_slug: slug, product_name: own[0].product_name, designs: own.length, shares: sum('share_count'), carts: sum('cart_count'), ordered: sum('ordered') };
    });
    return { designs, totals };
  }
  if (name === 'products') {
    if (body) shown[body.shown ? 'add' : 'delete'](body.slug);
    return { shown: [...shown] };
  }
  if (name === 'filaments') {
    if (body) switched[body.id] = body.inStock;
    return { filaments: { ...switched } };
  }
  if (name === 'batches') {
    if (!body) return { batches };
    if (body.cap === null) delete batches[body.slug];
    else {
      const taken = body.restart ? 0 : batches[body.slug]?.taken ?? 0;
      batches[body.slug] = { cap: body.cap, taken, left: Math.max(0, body.cap - taken) };
    }
    return {};
  }
  if (name === 'review') return { people: [] };
  if (name === 'subscribers/resync') return { candidates: 0, synced: 0 };
  if (name === 'subscribers/erase') return { erased: false };
  const [, id, step, part] = name.match(/^orders\/(\d+)\/(\w+)(?:\/(\w+))?$/) ?? [];
  const o = orders.find(x => x.id === Number(id));
  if (!o) throw new Error('The sample does not have that.');
  if (step === 'fulfil') o.status = 'fulfilled';
  if (step === 'release') o.waiting = false;
  if (step === 'notes') o.notes = body.notes;
  if (step === 'label') {
    if (part === 'buy') Object.assign(o, { label_url: '/admin/sample-label.svg', label_service: 'USPS Ground Advantage', label_cents: 635, tracking_carrier: 'USPS', tracking_number: 'SAMPLE-TRACKING' });
    else if (part === 'cancel') Object.assign(o, { label_url: null, tracking_carrier: null, tracking_number: null });
    else return { bought: false, shipment: 'sample', rate: 'sample', cents: 635, service: 'USPS Ground Advantage', asPicked: true, weightOz: body.weightOz ?? 5, test: true };
    return {};
  }
  if (step === 'ship') Object.assign(o, { status: 'shipped', tracking_carrier: body.carrier, tracking_number: body.number });
  return { emailed: false };
}
