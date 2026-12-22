#!/usr/bin/env node
// Build a marketing email from email/brevo/ for pasting into Brevo.
//
//   MAIL_FOOTER_ADDRESS="PO Box 123, Boulder, CO 80301" \
//     node scripts/brevo-email.mjs launch --set "Product=GlowFlora Clip" --set "Price=$30" ... > launch-ready.html
//
// Refuses (exit 1) until MAIL_FOOTER_ADDRESS holds the real PO Box or private
// mailbox address, and until every [placeholder] is filled. Paste only this
// output into Brevo, never the raw template.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { renderMarketing } from '../netlify/functions/lib/campaign.mjs';

const args = process.argv.slice(2);
const name = args.shift();
if (!['welcome', 'launch'].includes(name)) { console.error('Usage: node scripts/brevo-email.mjs <welcome|launch> [--set "Key=value"]...'); process.exit(1); }
const fills = {};
for (let i = 0; i < args.length; i++) {
  if (args[i] !== '--set') continue;
  const kv = args[++i] ?? '';
  const eq = kv.indexOf('=');
  if (eq > 0) fills[kv.slice(0, eq)] = kv.slice(eq + 1);
}
const file = join(dirname(fileURLToPath(import.meta.url)), '..', 'email', 'brevo', `${name}.html`);
try {
  process.stdout.write(renderMarketing(readFileSync(file, 'utf8'), process.env, fills));
} catch (err) {
  console.error(err.message);
  process.exit(1);
}
