import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { build, feed, listPage, markdown, postEmail, postPage, readPost, readPosts } from '../scripts/blog.mjs';

const root = new URL('../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');
const src = (date = '', body = 'Hello.', email = 'no') => `---\ntitle: A & B\ndate: ${date}\nemail: ${email}\nsummary: One line.\nimage: dance-continua-table.jpg\nalt: A flower\n---\n\n${body}\n`;
const BOX = { MAIL_FOOTER_ADDRESS: 'PO Box 4471, Boulder, CO 80306' };
const template = read('email/brevo/post.html');

test('the built pages match the posts (run: node scripts/blog.mjs)', () => {
  for (const [path, text] of Object.entries(build())) assert.ok(existsSync(new URL(path, root)) && read(path) === text, `${path} is old`);
});

test('a post with no date is a draft: hidden, out of search and out of the feed', () => {
  const p = readPost('x', src());
  assert.equal(p.draft, true);
  assert.match(postPage(p), /content="noindex"[\s\S]*<article data-draft>/);
  assert.match(listPage([p]), /content="noindex"[\s\S]*<li data-draft>/);
  assert.doesNotMatch(feed([p]), /<item>/);
  assert.match(read('blog/blog.css'), /\n\[data-draft\], \.show-drafts \.not-out \{ display: none; \}/);
});

test('a date puts the post out', () => {
  const p = readPost('x', src('2026-02-03'));
  assert.doesNotMatch(postPage(p) + listPage([p]), /noindex|data-draft/);
  assert.match(postPage(p), /February 3, 2026/);
  assert.match(feed([p]), /<title>A &amp; B<\/title>[\s\S]*Tue, 03 Feb 2026/);
});

test('a gap for Skyler stops a post from getting a date', () => {
  assert.throws(() => readPost('x', src('2026-02-03', '[ask: What happened?]')), /ask/);
  assert.match(postPage(readPost('x', src('', '[ask: What happened?]'))), /class="ask"/);
});

test('post text cannot add its own HTML or odd links', () => {
  assert.equal(markdown('<b>x</b> [a](javascript:alert)'), '<p>&lt;b&gt;x&lt;/b&gt; [a](javascript:alert)</p>');
  assert.equal(markdown('- **a**\n- [b](/names/)'), '<ul>\n  <li><strong>a</strong></li>\n  <li><a href="/names/">b</a></li>\n</ul>');
});

test('an email needs a date, "email: yes" and a mailing address', () => {
  assert.throws(() => postEmail(readPost('x', src('', 'Hi', 'yes')), template, BOX), /no date/);
  assert.throws(() => postEmail(readPost('x', src('2026-02-03')), template, BOX), /email: no/);
  assert.throws(() => postEmail(readPost('x', src('2026-02-03', 'Hi', 'yes')), template, {}), /MAIL_FOOTER_ADDRESS/);
  const html = postEmail(readPost('x', src('2026-02-03', 'Hi', 'yes')), template, BOX);
  assert.match(html, /https:\/\/hyphi\.art\/blog\/x\//);
  assert.match(html, /\{\{ unsubscribe \}\}/);
});

test('posts follow the wording rules', () => {
  for (const p of readPosts()) assert.doesNotMatch(p.title + p.summary + p.body, /bluetooth|\bBLE\b|\u2014/i, p.slug);
});
