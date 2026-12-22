// Branded transactional emails (HTML + plain text) sent through Brevo.
// Marketing emails (welcome, launches) live in Brevo itself: see email/brevo/.
//
// Tokens match index.html :root and email/newsletter.html. Email clients
// ignore CSS variables, so colours are inline.

const C = { bg: '#0a0a0f', surface: '#111118', border: '#2a2a3a', text: '#e8e8f0', sub: '#7a7a9a', accent: '#ff6b35' };
const FONT = "'DM Sans', Arial, sans-serif";
const MONO = "'DM Mono', 'Courier New', monospace";

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export function money(cents, currency = 'usd') {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: currency.toUpperCase() }).format((cents ?? 0) / 100);
}

function footerText(env) {
  const addr = env.MAIL_FOOTER_ADDRESS;
  return `Hyphi · hand-built in Boulder, Colorado${addr ? ` · ${addr}` : ''}`;
}

/** The shared frame: dark card, wordmark, body blocks, footer. */
function frame({ preview, title, body, env }) {
  return `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="dark"><meta name="supported-color-schemes" content="dark"><title>${esc(title)}</title></head>
<body style="margin:0;padding:0;background:${C.bg};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:${C.bg};">${esc(preview)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.bg};"><tr><td align="center" style="padding:32px 12px;">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="width:100%;max-width:560px;background:${C.surface};border:1px solid ${C.border};border-radius:8px;">
<tr><td style="padding:28px 32px 8px;font-family:${MONO};font-size:12px;letter-spacing:4px;text-transform:uppercase;color:${C.accent};">Hyphi</td></tr>
<tr><td style="padding:8px 32px 28px;font-family:${FONT};font-size:15px;line-height:1.7;color:${C.text};">${body}</td></tr>
</table>
<p style="margin:18px 0 0;font-family:${FONT};font-size:12px;line-height:1.6;color:${C.sub};">${esc(footerText(env))}</p>
</td></tr></table></body></html>`;
}

const h1 = (t) => `<h1 style="margin:0 0 16px;font-family:'Bebas Neue',Arial,sans-serif;font-weight:400;font-size:34px;line-height:1.1;letter-spacing:1px;color:${C.text};">${t}</h1>`;
const p = (t) => `<p style="margin:0 0 14px;">${t}</p>`;
const small = (t) => `<p style="margin:18px 0 0;font-size:13px;color:${C.sub};">${t}</p>`;
const button = (href, label) => `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:22px 0;"><tr><td style="background:${C.accent};border-radius:2px;">
<a href="${esc(href)}" style="display:inline-block;padding:13px 26px;font-family:${MONO};font-size:12px;letter-spacing:3px;text-transform:uppercase;color:${C.bg};text-decoration:none;">${esc(label)}</a></td></tr></table>`;

function itemsTable(order, items) {
  const row = (l, r, muted) => `<tr><td style="padding:6px 0;color:${muted ? C.sub : C.text};">${l}</td><td align="right" style="padding:6px 0;font-family:${MONO};color:${muted ? C.sub : C.text};">${r}</td></tr>`;
  const lines = items.map(i => row(`${esc(i.quantity)} × ${esc(i.product_name)}${i.description ? `<br><span style="font-size:13px;color:${C.sub};">${esc(i.description)}</span>` : ''}`,
    money(i.unit_price_cents * i.quantity, order.currency))).join('');
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:18px 0;border-top:1px solid ${C.border};border-bottom:1px solid ${C.border};font-family:${FONT};font-size:14px;">
${lines}
${row('Subtotal', money(order.subtotal_cents, order.currency), true)}
${row(`Shipping${order.shipping_service ? ` (${esc(order.shipping_service)})` : ''}`, money(order.shipping_cents, order.currency), true)}
${order.tax_cents ? row('Tax', money(order.tax_cents, order.currency), true) : ''}
${row('<strong>Total</strong>', `<strong>${money(order.total_cents, order.currency)}</strong>`)}
</table>`;
}

const itemsText = (order, items) => [
  ...items.map(i => `${i.quantity} x ${i.product_name}${i.description ? ` (${i.description})` : ''}  ${money(i.unit_price_cents * i.quantity, order.currency)}`),
  `Subtotal  ${money(order.subtotal_cents, order.currency)}`,
  `Shipping  ${money(order.shipping_cents, order.currency)}`,
  ...(order.tax_cents ? [`Tax  ${money(order.tax_cents, order.currency)}`] : []),
  `Total  ${money(order.total_cents, order.currency)}`,
].join('\n');

export const orderRef = (order) => `H-${String(order.id).padStart(5, '0')}`;

function addressLines(a, name) {
  if (!a) return [];
  return [name, a.line1, a.line2, [a.city, a.state, a.postal_code].filter(Boolean).join(' '), a.country].filter(Boolean);
}

/** Double opt-in confirmation. */
export function confirmSubscription({ confirmUrl }, env = process.env) {
  const subject = 'Confirm your Hyphi updates';
  return {
    subject,
    html: frame({ env, title: subject, preview: 'One click to confirm, then you are in.', body:
      h1('Confirm your <span style="color:#ff6b35;">email</span>') +
      p('Someone, hopefully you, asked to get Hyphi updates at this address: a rare note when there is something really cool to share.') +
      button(confirmUrl, 'Confirm my email') +
      small(`If the button doesn't work, paste this link into your browser:<br><a href="${esc(confirmUrl)}" style="color:${C.accent};word-break:break-all;">${esc(confirmUrl)}</a>`) +
      small("Didn't ask for this? Ignore this email and you won't hear from us again. The link expires in 7 days.") }),
    text: `Confirm your Hyphi updates\n\nSomeone, hopefully you, asked to get Hyphi updates at this address: a rare note when there is something really cool to share.\n\nConfirm here: ${confirmUrl}\n\nDidn't ask for this? Ignore this email and you won't hear from us again. The link expires in 7 days.\n\n${footerText(env)}`,
  };
}

/** Order confirmation, sent once when payment is captured. */
export function orderConfirmation({ order, items, siteUrl }, env = process.env) {
  const ref = orderRef(order);
  const subject = `Order ${ref} confirmed`;
  const ship = addressLines(order.shipping_address, order.shipping_name);
  return {
    subject,
    html: frame({ env, title: subject, preview: `Thanks! Order ${ref} is paid and in the build queue.`, body:
      h1(`Thank you. Order <span style="color:#ff6b35;">${ref}</span>`) +
      p("Your payment went through. Every piece is made by hand in Boulder, so we'll email you again with tracking when it ships.") +
      itemsTable(order, items) +
      (ship.length ? p(`<span style="color:${C.sub};font-size:13px;">Shipping to</span><br>${ship.map(esc).join('<br>')}`) : '') +
      small(`Questions? Reply to this email and quote ${ref}.`) }),
    text: `Thank you. Order ${ref} is confirmed.\n\nYour payment went through. We'll email tracking when it ships.\n\n${itemsText(order, items)}\n\n${ship.length ? `Shipping to:\n${ship.join('\n')}\n\n` : ''}Questions? Reply to this email and quote ${ref}.\n${siteUrl ?? ''}\n\n${footerText(env)}`,
  };
}

const TRACK = {
  usps: (n) => `https://tools.usps.com/go/TrackConfirmAction?tLabels=${encodeURIComponent(n)}`,
  ups: (n) => `https://www.ups.com/track?tracknum=${encodeURIComponent(n)}`,
  fedex: (n) => `https://www.fedex.com/fedextrack/?trknbr=${encodeURIComponent(n)}`,
  dhl: (n) => `https://www.dhl.com/us-en/home/tracking.html?tracking-id=${encodeURIComponent(n)}`,
  canadapost: (n) => `https://www.canadapost-postescanada.ca/track-reperage/en#/details/${encodeURIComponent(n)}`,
};
export function trackingUrl(carrier, number) {
  const k = String(carrier ?? '').toLowerCase().replace(/[^a-z]/g, '');
  return TRACK[k]?.(number) ?? null;
}

/** Shipping notice with tracking. */
export function orderShipped({ order, items }, env = process.env) {
  const ref = orderRef(order);
  const subject = `Order ${ref} has shipped`;
  const url = trackingUrl(order.tracking_carrier, order.tracking_number);
  return {
    subject,
    html: frame({ env, title: subject, preview: `Order ${ref} is on its way.`, body:
      h1(`On its <span style="color:#ff6b35;">way</span>`) +
      p(`Order ${ref} left the bench and is with ${esc(order.tracking_carrier || 'the carrier')}.`) +
      p(`<span style="color:${C.sub};font-size:13px;">Tracking number</span><br><span style="font-family:${MONO};">${esc(order.tracking_number)}</span>`) +
      (url ? button(url, 'Track my package') : '') +
      itemsTable(order, items) +
      small(`Questions? Reply to this email and quote ${ref}.`) }),
    text: `Order ${ref} has shipped.\n\nCarrier: ${order.tracking_carrier || 'carrier'}\nTracking: ${order.tracking_number}\n${url ? `Track: ${url}\n` : ''}\n${itemsText(order, items)}\n\nQuestions? Reply to this email and quote ${ref}.\n\n${footerText(env)}`,
  };
}
