import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseCsv, csvRecords, statusFromFileName, toSubscriber, mcTime, mergeRows, flagMissingWelcome, summarize, cleanIp } from '../db/mailchimp.mjs';

const SUBSCRIBED = '\uFEFF"Email Address","First Name",OPTIN_TIME,OPTIN_IP,CONFIRM_TIME,LAST_CHANGED,SOURCE\r\n' +
  '" Ada@Example.com ","Ada, ""A""",2025-06-01 10:00:00,203.0.113.9,2025-06-01 10:05:00,2025-06-01 10:05:00,Hosted Signup Form\r\n' +
  'new@example.com,New,2026-12-17 18:22:05,,2026-12-17 18:23:00,2026-12-17 18:23:00,\r\n' +
  'not-an-email,X,2025-01-01 00:00:00,,,,\r\n';
const UNSUB = 'Email Address,OPTIN_TIME,UNSUB_TIME,LAST_CHANGED\nbob@example.com,2025-03-01 09:00:00,2025-09-01 12:00:00,2025-09-01 12:00:00\nada@example.com,2025-07-01 00:00:00,2025-10-01 00:00:00,2025-10-01 00:00:00\n';

test('parseCsv: quotes, doubled quotes, CRLF, BOM', () => {
  const rows = parseCsv(SUBSCRIBED);
  assert.equal(rows.length, 4);
  assert.equal(rows[0][0], 'Email Address');
  assert.equal(rows[1][1], 'Ada, "A"');
  assert.deepEqual(parseCsv('a,b\n1,"x\ny"\n'), [['a', 'b'], ['1', 'x\ny']]);
});

test('statusFromFileName follows Mailchimp export names', () => {
  assert.equal(statusFromFileName('exports/subscribed_email_audience_export_abc.csv'), 'confirmed');
  assert.equal(statusFromFileName('unsubscribed_email_audience_export_abc.csv'), 'unsubscribed');
  assert.equal(statusFromFileName('cleaned_email_audience_export_abc.csv'), 'bounced');
  assert.equal(statusFromFileName('nonsubscribed_email_audience_export_abc.csv'), null);
  assert.equal(statusFromFileName('members.csv'), undefined);
});

test('toSubscriber keeps signup time, source and status', () => {
  const [ada, fresh, bad] = csvRecords(SUBSCRIBED).map(r => toSubscriber(r, 'confirmed'));
  assert.deepEqual(ada, {
    email: 'ada@example.com', status: 'confirmed', signup_at: '2025-06-01T10:00:00.000Z', confirmed_at: '2025-06-01T10:05:00.000Z',
    unsubscribed_at: null, source_detail: 'Hosted Signup Form', consent_ip: '203.0.113.9',
  });
  assert.equal(fresh.source_detail, 'mailchimp');
  assert.equal(bad, null);
  const [bob] = csvRecords(UNSUB).map(r => toSubscriber(r, 'unsubscribed'));
  assert.equal(bob.status, 'unsubscribed');
  assert.equal(bob.unsubscribed_at, '2025-09-01T12:00:00.000Z');
  // Unknown file: the record's own columns decide.
  assert.equal(toSubscriber({ 'Email Address': 'c@example.com', CLEAN_TIME: '2025-01-02 00:00:00' }).status, 'bounced');
  assert.equal(mcTime('garbage'), null);
});

test('mergeRows: an opt-out anywhere wins, earliest signup kept', () => {
  const rows = mergeRows([
    ...csvRecords(SUBSCRIBED).map(r => toSubscriber(r, 'confirmed')).filter(Boolean),
    ...csvRecords(UNSUB).map(r => toSubscriber(r, 'unsubscribed')),
  ]);
  const ada = rows.find(r => r.email === 'ada@example.com');
  assert.equal(ada.status, 'unsubscribed');
  assert.equal(ada.signup_at, '2025-06-01T10:00:00.000Z');
  assert.equal(rows.length, 3);
});

test('flagMissingWelcome flags only confirmed people with no welcome on record', () => {
  const rows = mergeRows([
    ...csvRecords(SUBSCRIBED).map(r => toSubscriber(r, 'confirmed')).filter(Boolean),
    ...csvRecords(UNSUB).map(r => toSubscriber(r, 'unsubscribed')),
  ]);
  const bySince = flagMissingWelcome(rows, { flagSince: '2026-12-17' });
  assert.deepEqual(bySince.filter(r => r.review_note).map(r => r.email), ['new@example.com']);
  assert.match(bySince.find(r => r.review_note).review_note, /2026-12-17/);
  const byList = flagMissingWelcome(rows, { welcomed: new Set(['ada@example.com']) });
  assert.deepEqual(byList.filter(r => r.review_note).map(r => r.email), ['new@example.com']); // ada opted out, bob too
  assert.equal(flagMissingWelcome(rows).filter(r => r.review_note).length, 0);
  assert.deepEqual(summarize(bySince), { total: 3, confirmed: 1, unsubscribed: 2, flagged: 1 });
});

test('cleanIp drops junk', () => {
  assert.equal(cleanIp('203.0.113.9'), '203.0.113.9');
  assert.equal(cleanIp('2001:db8::1'), '2001:db8::1');
  assert.equal(cleanIp('n/a'), null);
  assert.equal(cleanIp(''), null);
});
