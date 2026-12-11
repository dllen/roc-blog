import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, resolve, join } from 'node:path';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';

const __dirname = dirname(fileURLToPath(import.meta.url));
const scriptPath = resolve(__dirname, 'build-related-index.mjs');

const FM = '---';

function makeSite() {
  const tmp = mkdtempSync(join(tmpdir(), 'related-index-'));
  const contentDir = join(tmp, 'content', 'blog');
  mkdirSync(join(contentDir, 'nested'), { recursive: true });

  writeFileSync(
    join(contentDir, 'top.md'),
    `${FM}\ntitle: Top post\ndate: 2026-01-02\ndescription: A top level post.\ntaxonomies:\n  tags: ["Alpha", "Beta"]\n${FM}\n\n正文内容。\n`
  );
  writeFileSync(
    join(contentDir, 'nested', 'deep.md'),
    `${FM}\ntitle: Deep post\ndate: 2026-03-04\ndescription: A nested post.\ntaxonomies:\n  tags: ["Beta"]\n${FM}\n\n更多正文。\n`
  );
  writeFileSync(join(contentDir, '_index.md'), `${FM}\ntitle: Blog\n${FM}\n`);
  return { tmp, contentDir };
}

function runIndex(contentDir, out) {
  const r = spawnSync('node', [scriptPath, '--content', contentDir, '--out', out], { encoding: 'utf8' });
  assert.equal(r.status, 0, `stderr: ${r.stderr}`);
  assert.ok(existsSync(out), 'index should be written');
  return JSON.parse(readFileSync(out, 'utf8'));
}

test('related-index: writes one entry per published article', () => {
  const { tmp, contentDir } = makeSite();
  const out = join(tmp, 'related-index.json');

  const entries = runIndex(contentDir, out);

  assert.equal(entries.length, 2, 'only the two articles, not the section index');
  assert.ok(entries.some((entry) => entry.title === 'Top post'));
  assert.ok(entries.some((entry) => entry.title === 'Deep post'));

  rmSync(tmp, { recursive: true });
});

test('related-index: entries carry the permalink, slug, date and tags', () => {
  const { tmp, contentDir } = makeSite();
  const out = join(tmp, 'related-index.json');

  const entries = runIndex(contentDir, out);

  const deep = entries.find((entry) => entry.title === 'Deep post');
  assert.equal(deep.permalink, '/blog/nested/deep/', 'nested permalink keeps the section');
  assert.equal(deep.slug, 'deep');
  assert.equal(deep.section, 'nested');
  assert.equal(deep.date, '2026-03-04');
  assert.deepEqual(deep.tags, ['Beta']);

  const top = entries.find((entry) => entry.title === 'Top post');
  assert.equal(top.permalink, '/blog/top/', 'a top level post lives under /blog/');

  rmSync(tmp, { recursive: true });
});

test('related-index: drafts are excluded, because zola emits no page for them', () => {
  const { tmp, contentDir } = makeSite();
  writeFileSync(
    join(contentDir, 'draft.md'),
    `${FM}\ntitle: Draft post\ndate: 2026-06-07\ndescription: Not ready yet.\ndraft: true\ntaxonomies:\n  tags: ["Alpha"]\n${FM}\n\n草稿正文。\n`
  );
  writeFileSync(
    join(contentDir, 'draft-str.md'),
    `${FM}\ntitle: Draft as string\ndate: 2026-06-08\ndescription: Not ready yet.\ndraft: "true"\ntaxonomies:\n  tags: ["Alpha"]\n${FM}\n\n草稿正文。\n`
  );
  const out = join(tmp, 'related-index.json');

  const entries = runIndex(contentDir, out);

  assert.equal(entries.length, 2, 'drafts must not reach the index');
  assert.ok(
    !entries.some((entry) => entry.title.startsWith('Draft')),
    'no draft entry may survive in the index'
  );

  rmSync(tmp, { recursive: true });
});
