#!/usr/bin/env node
// The Hyphi blog. One post is one Markdown file in blog/posts/. See blog/README.md.
//
//   node scripts/blog.mjs                 build the pages and the feed in blog/
//   node scripts/blog.mjs email <slug>    print the newsletter email for one post
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { renderMarketing } from '../netlify/functions/lib/campaign.mjs';

const root = new URL('../', import.meta.url);
const SITE = 'https://hyphi.art';
const LEAD = 'What I\'m making, where it has been, and what\'s next.';
const esc = (s) => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const longDate = (d) => { const [y, m, day] = d.split('-').map(Number); return `${MONTHS[m - 1]} ${day}, ${y}`; };

/** Bold, italic and links. Links go to this site or to https addresses only. */
const inline = (s) => esc(s)
  .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
  .replace(/\*(.+?)\*/g, '<em>$1</em>')
  .replace(/\[([^\]]+)\]\((\/[^)\s]*|https:\/\/[^)\s]+)\)/g, '<a href="$2">$1</a>');

export const pictureSize = (name) => {   // width and height from a JPEG file, so the page does not jump
  const b = readFileSync(new URL(`blog/img/${name}`, root));
  for (let i = 2; i < b.length;) {
    const kind = b[i + 1];
    if (kind >= 0xc0 && kind <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(kind)) return { width: b.readUInt16BE(i + 7), height: b.readUInt16BE(i + 5) };
    i += 2 + b.readUInt16BE(i + 2);
  }
  throw new Error(`${name} is not a JPEG picture`);
};
const picture = (name, alt, lazy = true) => {
  const { width, height } = pictureSize(name);
  return `<img src="/blog/img/${esc(name)}" width="${width}" height="${height}" alt="${esc(alt)}"${lazy ? ' loading="lazy"' : ''}>`;
};

/** The small part of Markdown that posts use. */
export function markdown(text) {
  return text.trim().split(/\n{2,}/).map(block => {
    let m;
    if ((m = block.match(/^## (.+)$/))) return `<h2>${inline(m[1])}</h2>`;
    if ((m = block.match(/^!\[([^\]]*)\]\(([\w.-]+)\)$/))) return `<figure>${picture(m[2], m[1])}</figure>`;
    if ((m = block.match(/^\[ask: ([\s\S]+)\]$/))) return `<p class="ask"><b>Skyler, your words go here:</b> ${inline(m[1])}</p>`;
    if (/^- /.test(block)) return `<ul>\n${block.split(/\n(?=- )/).map(l => `  <li>${inline(l.slice(2))}</li>`).join('\n')}\n</ul>`;
    return `<p>${inline(block.replace(/\n/g, ' '))}</p>`;
  }).join('\n');
}

export function readPost(slug, src) {
  const m = src.replace(/\r\n/g, '\n').match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  if (!m) throw new Error(`${slug}: the post must start with its details between two --- lines`);
  const post = { slug, body: m[2].trim() };
  for (const line of m[1].split('\n')) { const at = line.indexOf(':'); if (at > 0) post[line.slice(0, at).trim()] = line.slice(at + 1).trim(); }
  for (const need of ['title', 'summary', 'image', 'alt']) if (!post[need]) throw new Error(`${slug}: "${need}" is empty`);
  if (post.date && !/^\d{4}-\d{2}-\d{2}$/.test(post.date)) throw new Error(`${slug}: write the date as YYYY-MM-DD`);
  if (post.date && post.body.includes('[ask:')) throw new Error(`${slug}: fill or delete every [ask: ...] line before you set a date`);
  return { ...post, draft: !post.date, email: post.email === 'yes' };
}

export function readPosts() {
  const dir = new URL('blog/posts/', root);
  return readdirSync(dir).filter(f => f.endsWith('.md')).map(f => readPost(f.slice(0, -3), readFileSync(new URL(f, dir), 'utf8')))
    .sort((a, b) => (b.date || '9999').localeCompare(a.date || '9999') || a.slug.localeCompare(b.slug));
}

const page = ({ path, title, description, image, alt, type, hidden, main }) => `<!DOCTYPE html>
<html lang="en">
<head>
  <!-- Built by scripts/blog.mjs from blog/posts/. Change the post, not this page. -->
  <script src="/products/analytics.js"></script>
  <script src="/blog/drafts.js"></script>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${esc(title)} - Hyphi</title>
  <meta name="description" content="${esc(description)}" />${hidden ? '\n  <meta name="robots" content="noindex">' : ''}
  <link rel="canonical" href="${SITE}${path}">
  <meta property="og:type" content="${type}">
  <meta property="og:site_name" content="Hyphi">
  <meta property="og:title" content="${esc(title)}">
  <meta property="og:description" content="${esc(description)}">
  <meta property="og:url" content="${SITE}${path}">
  <meta property="og:image" content="${SITE}${image}">
  <meta property="og:image:alt" content="${esc(alt)}">
  <meta name="twitter:card" content="summary_large_image">
  <link rel="alternate" type="application/rss+xml" title="Hyphi blog" href="/blog/feed.xml">
  <link rel="icon" type="image/x-icon" href="/favicon.ico">
  <link rel="icon" type="image/png" sizes="32x32" href="/favicon-32x32.png">
  <link rel="apple-touch-icon" href="/apple-touch-icon.png">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=DM+Mono:wght@300;400;500&family=Bebas+Neue&family=DM+Sans:ital,wght@0,300;0,400;0,500;1,400&display=swap" rel="stylesheet">
  <link rel="stylesheet" href="/products/product.css">
  <link rel="stylesheet" href="/blog/blog.css">
</head>
<body>

<a class="skip-link" href="#main">Skip to content</a>

<nav>
  <a class="nav-logo" href="/">
    <img src="/products/hyphi-mark.svg" alt="">
    <span class="nav-wordmark">Hyphi</span>
  </a>
  <ul class="nav-links">
    <li><a href="/#products">Products</a></li>
    <li><a href="/blog/"${path === '/blog/' ? ' aria-current="page"' : ''}>Blog</a></li>
    <li><a href="https://wiki.hyphi.art" target="_blank" rel="noopener">Wiki</a></li>
  </ul>
</nav>

<main id="main" tabindex="-1" class="blog">
${main}
</main>

<footer>
  <a href="/">← Hyphi home</a>
  <a href="/blog/feed.xml">RSS</a>
  <span>© 2026 Hyphi</span>
</footer>

</body>
</html>
`;

const when = (p) => p.draft ? '<p class="when">Draft</p>' : `<p class="when"><time datetime="${p.date}">${longDate(p.date)}</time></p>`;

export function postPage(p) {
  const main = `  <article${p.draft ? ' data-draft' : ''}>
    ${when(p)}
    <h1>${esc(p.title)}</h1>
    <figure class="lead-picture">${picture(p.image, p.alt, false)}</figure>
${markdown(p.body)}
${p.credit ? `<p class="credit">${esc(p.credit)}</p>\n` : ''}  </article>${p.draft ? '\n  <p class="not-out">This post isn\'t out yet.</p>' : ''}
  <p class="after"><a href="/blog/">All posts</a> <a href="/#signup">Get the big news by email</a></p>`;
  return page({ path: `/blog/${p.slug}/`, title: p.title, description: p.summary, image: `/blog/img/${p.image}`, alt: p.alt, type: 'article', hidden: p.draft, main });
}

export function listPage(posts) {
  const out = posts.filter(p => !p.draft);
  const first = out[0] ?? posts[0];
  const main = `  <h1>Blog</h1>
  <p class="intro">${esc(LEAD)}</p>
  <ul class="posts">
${posts.map(p => `    <li${p.draft ? ' data-draft' : ''}>
      <a href="/blog/${p.slug}/">${picture(p.image, '')}<span class="words">
        <strong>${esc(p.title)}</strong>
        <span class="summary">${esc(p.summary)}</span></span></a>
      ${when(p)}
    </li>`).join('\n')}
  </ul>${out.length ? '' : '\n  <p class="not-out">The first post is on its way.</p>'}`;
  return page({ path: '/blog/', title: 'Blog', description: 'Notes from the Hyphi workbench: events, prototypes and new lights, written by Skyler.', image: `/blog/img/${first.image}`, alt: first.alt, type: 'website', hidden: !out.length, main });
}

export function feed(posts) {
  const items = posts.filter(p => !p.draft).map(p => `  <item>
    <title>${esc(p.title)}</title>
    <link>${SITE}/blog/${p.slug}/</link>
    <guid>${SITE}/blog/${p.slug}/</guid>
    <pubDate>${new Date(`${p.date}T12:00:00Z`).toUTCString()}</pubDate>
    <description>${esc(p.summary)}</description>
  </item>`);
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel>
  <title>Hyphi blog</title>
  <link>${SITE}/blog/</link>
  <description>${esc(LEAD)}</description>
  <language>en-us</language>
${items.join('\n')}${items.length ? '\n' : ''}</channel></rss>
`;
}

/** Every file that the build writes, as { path: text }. */
export function build(posts = readPosts()) {
  const files = { 'blog/index.html': listPage(posts), 'blog/feed.xml': feed(posts) };
  for (const p of posts) files[`blog/${p.slug}/index.html`] = postPage(p);
  return files;
}

/** The newsletter email for one post. Most posts are blog only, so the post must say "email: yes". */
export function postEmail(p, template, env = process.env) {
  if (p.draft) throw new Error('Blocked: this post has no date, so it is not out yet.');
  if (!p.email) throw new Error('Blocked: this post says "email: no". Only big news goes to the list.');
  return renderMarketing(template, env, { 'Title': p.title, 'Summary': p.summary, 'Picture': `${SITE}/blog/img/${p.image}`, 'Picture text': p.alt, 'Link': `${SITE}/blog/${p.slug}/` });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [command, slug] = process.argv.slice(2);
  try {
    if (command === 'email') {
      const p = readPosts().find(x => x.slug === slug);
      if (!p) throw new Error(`There is no post "${slug ?? ''}". Posts: ${readPosts().map(x => x.slug).join(', ')}`);
      process.stdout.write(postEmail(p, readFileSync(new URL('email/brevo/post.html', root), 'utf8')));
    } else {
      for (const [path, text] of Object.entries(build())) {
        const at = new URL(path, root), dir = new URL('./', at);
        if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
        writeFileSync(at, text);
        console.log(path);
      }
    }
  } catch (err) { console.error(err.message); process.exit(1); }
}
