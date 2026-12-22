#!/usr/bin/env node
// Make a one-time setup link for the shop admin (/admin/). It works once, for 7 days.
// Use it for the first sign-in, or to set a new password when one is forgotten.
// Usage: DATABASE_URL=postgres://... SITE_URL=https://hyphi.art node db/admin-invite.mjs
// The link is a key to the shop: open it yourself, and don't paste it anywhere public.
import { createDb } from '../netlify/functions/lib/db.mjs';
import { createInvite, INVITE_DAYS } from '../netlify/functions/lib/auth.mjs';

const { DATABASE_URL, SITE_URL = 'https://hyphi.art' } = process.env;
if (!DATABASE_URL) { console.error('DATABASE_URL is not set.'); process.exit(1); }
const token = await createInvite(createDb(DATABASE_URL));
console.log(`${SITE_URL.replace(/\/+$/, '')}/admin/#setup=${token}`);
console.log(`Works once, for ${INVITE_DAYS} days.`);
