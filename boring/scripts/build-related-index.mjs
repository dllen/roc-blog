#!/usr/bin/env node
// Pre-build: scan all blog articles, write a flat JSON index that reading.js
// fetches at runtime to compute "related articles by shared tag count".
//
// Usage: node scripts/build-related-index.mjs [--out <path>] [--content <dir>]
// Default: scans content/blog, writes static/related-index.json.

import { readdirSync, readFileSync, statSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, resolve, dirname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseFrontmatter } from './lib/parse-frontmatter.mjs';
import { articleSlug } from './lib/article-slug.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));

const args = process.argv.slice(2);
let contentDir = 'content/blog';
let outFile = 'static/related-index.json';
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--out') { outFile = args[++i]; }
  else if (args[i] === '--content') { contentDir = args[++i]; }
}

const root = resolve(contentDir);
const out = resolve(outFile);

const articles = [];
for (const file of walkMd(root)) {
  if (file.endsWith('_index.md')) continue;
  let source;
  try { source = readFileSync(file, 'utf8'); } catch { continue; }
  const { format, data } = parseFrontmatter(source);
  if (format === null) continue;
  if (!data.title) continue;
  // Drafts are excluded by zola build (no page is emitted), so they must not
  // appear in the index either -- otherwise the homepage links to a 404.
  if (data.draft === true || data.draft === 'true') continue;

  // Permalink: blog/{section}/{slug}/
  const rel = relative(root, file);
  const parts = rel.split('/');
  // Nested subsections are real: content/blog/prompt/demo/x.md builds to
  // /blog/prompt/demo/<slug>/, so the section is every directory segment.
  const section = parts.slice(0, -1).join('/') || 'blog';
  const filename = parts[parts.length - 1];
  // Zola uses the `slug` frontmatter field as the output directory name
  // when present, and otherwise the filename stem without its date prefix.
  // The permalink must follow the same rule -- deriving it from the raw
  // filename alone produces a link to a page that was never built.
  const slug = articleSlug(data, filename);

  // Permalink: /blog/<slug>/ at the top level, /blog/<section>/<slug>/ inside a
  // section (matches Zola's layout; home-index.mjs uses the same rule).
  const permalink = section === 'blog' ? `/${section}/${slug}/` : `/blog/${section}/${slug}/`;

  // Tags: prefer taxonomies.tags (migrated), fall back to top-level tags
  const tags = data.taxonomies?.tags || data.tags || [];
  if (!Array.isArray(tags)) continue;

  articles.push({
    title: String(data.title),
    permalink,
    slug,
    section,
    date: String(data.date || '1970-01-01').slice(0, 10),
    tags: tags.map(String),
  });
}

articles.sort((a, b) => b.date.localeCompare(a.date));

mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, JSON.stringify(articles, null, 0), 'utf8');

const totalTags = new Set();
for (const a of articles) for (const t of a.tags) totalTags.add(t);
console.log(`[related-index] wrote ${articles.length} articles, ${totalTags.size} unique tags → ${out}`);
process.exit(0);

function walkMd(dir) {
  const out = [];
  let entries;
  try { entries = readdirSync(dir); } catch { return out; }
  for (const name of entries) {
    if (name.startsWith('.') || name === '_review_reports' || name === 'node_modules') continue;
    const full = join(dir, name);
    let s;
    try { s = statSync(full); } catch { continue; }
    if (s.isDirectory()) out.push(...walkMd(full));
    else if (s.isFile() && name.endsWith('.md')) out.push(full);
  }
  return out;
}
