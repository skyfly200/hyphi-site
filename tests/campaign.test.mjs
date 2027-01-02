import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mailingAddress, renderMarketing, leftoverPlaceholders, campaignBatches } from '../netlify/functions/lib/campaign.mjs';
import { contactLists } from '../netlify/functions/lib/flows.mjs';

const welcome = readFileSync(new URL('../email/brevo/welcome.html', import.meta.url), 'utf8');
const launch = readFileSync(new URL('../email/brevo/launch.html', import.meta.url), 'utf8');
const BOX = 'PO Box 4471, Boulder, CO 80306';

test('no address, or a placeholder, blocks marketing email', () => {
  assert.equal(mailingAddress({}).ok, false);
  for (const v of ['[MAILING ADDRESS]', 'PO Box', 'PO Box TBD', 'placeholder', 'PO Box XXXX, Boulder', 'Boulder, CO']) {
    assert.equal(mailingAddress({ MAIL_FOOTER_ADDRESS: v }).ok, false, v);
  }
  assert.deepEqual(mailingAddress({ MAILING_ADDRESS: BOX }), { ok: true, address: BOX });
  assert.throws(() => renderMarketing(welcome, {}), /Blocked: MAIL_FOOTER_ADDRESS is not set/);
});

test('welcome builds once the address is set', () => {
  const html = renderMarketing(welcome, { MAIL_FOOTER_ADDRESS: BOX });
  assert.ok(html.includes(BOX));
  assert.equal(html.includes('[MAILING ADDRESS]'), false);
});

test('launch stays blocked until every placeholder is filled', () => {
  assert.throws(() => renderMarketing(launch, { MAIL_FOOTER_ADDRESS: BOX }), /fill these first: .*\[Product\]/);
  const keys = leftoverPlaceholders(launch).map(p => p.slice(1, -1)).filter(k => k !== 'MAILING ADDRESS');
  const fills = Object.fromEntries(keys.map(k => [k, 'x']));
  assert.ok(renderMarketing(launch, { MAIL_FOOTER_ADDRESS: BOX }, fills).includes(BOX));
});

test('campaignBatches keeps a margin under 300 a day for order emails', () => {
  assert.equal(campaignBatches(0), 1);
  assert.equal(campaignBatches(250), 1);
  assert.equal(campaignBatches(251), 2);
});

test('contactLists: imported people never join the welcome list', () => {
  const both = { listId: 7, welcomeListId: 9 };
  const legacy = { listId: 7, welcomeListId: null };
  assert.deepEqual(contactLists(both, { imported_from: null, welcome_sent_at: null }), { listIds: [7, 9], welcome: true });
  assert.deepEqual(contactLists(both, { imported_from: null, welcome_sent_at: '2026-12-01' }), { listIds: [7], welcome: false });
  assert.deepEqual(contactLists(both, { imported_from: 'mailchimp', welcome_sent_at: null }), { listIds: [7], welcome: false });
  assert.equal(contactLists(legacy, { imported_from: 'mailchimp' }), null);
  assert.deepEqual(contactLists(legacy, { imported_from: null }), { listIds: [7], welcome: true });
});
