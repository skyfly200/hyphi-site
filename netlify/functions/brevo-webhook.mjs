// POST /api/brevo-webhook  (Brevo -> us)
//
// Keeps Neon's list honest: unsubscribes, spam complaints and hard bounces
// that happen in Brevo are written back, so no path on the site emails those
// addresses again. Create the webhook in Brevo (marketing type, events
// unsubscribe, spam, hard_bounce) with bearer auth set to BREVO_WEBHOOK_TOKEN.
// Brevo sends no event id, so each event is keyed on event+email+time+campaign
// and stored once in brevo_events.
import { db } from './lib/db.mjs';
import { webhookAuthorized } from './lib/brevo.mjs';
import { applyBrevoEvent } from './lib/subscribers.mjs';

export default async (req) => {
  if (req.method !== 'POST') return new Response('The Hyphi Brevo webhook is running here.\n', { status: 405, headers: { allow: 'POST' } });
  if (!process.env.BREVO_WEBHOOK_TOKEN || !process.env.DATABASE_URL) return new Response('Webhook not configured', { status: 503 });
  if (!webhookAuthorized(req.headers.get('authorization'), process.env.BREVO_WEBHOOK_TOKEN)) {
    return new Response('Unauthorized', { status: 401 });
  }
  let events;
  try {
    const body = JSON.parse(await req.text());
    events = Array.isArray(body) ? body : [body];
  } catch {
    return new Response('Bad JSON', { status: 400 });
  }
  try {
    for (const ev of events.slice(0, 500)) {
      if (ev && typeof ev === 'object' && ev.event) console.log('[brevo-webhook]', ev.event, await applyBrevoEvent(db(), ev));
    }
    return new Response('ok');
  } catch (err) {
    console.error('[brevo-webhook] failed', err?.code, err?.message);
    return new Response('Retry later', { status: 500 });
  }
};

export const config = { path: '/api/brevo-webhook' };
