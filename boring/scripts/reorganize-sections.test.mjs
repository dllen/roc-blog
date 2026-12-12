import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, resolve, join } from 'node:path';
import { mkdtempSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';

const __dirname = dirname(fileURLToPath(import.meta.url));
const scriptPath = resolve(__dirname, 'reorganize-sections.mjs');

// The script takes the content root as its first argument, so the tests can
// drive it against a throwaway directory instead of the real blog.
function run(args) {
    return spawnSync('node', [scriptPath, ...args], { encoding: 'utf8' });
}

function makeContent(dir) {
    writeFileSync(join(dir, 'a.md'), '---\ntitle: "A"\ndate: 2026-01-01\n---\n\nbody a\n');
    writeFileSync(join(dir, 'b.md'), '---\ntitle: "B"\nslug: "bee"\ndate: 2026-01-02\n---\n\nbody b\n');
    writeFileSync(join(dir, '_index.md'), '---\ntitle: "Root"\n---\n');
}

test('dry-run reports the moves without touching the filesystem', () => {
    const tmp = mkdtempSync(join(tmpdir(), 'reorg-'));
    makeContent(tmp);
    const r = run([tmp, '--dry-run', '--map', JSON.stringify({ 'a.md': 'alpha', 'b.md': 'alpha' })]);
    assert.equal(r.status, 0, 'stderr: ' + r.stderr);
    assert.ok(existsSync(join(tmp, 'a.md')), 'dry-run must not move files');
    assert.match(r.stdout, /dry-run/);
    rmSync(tmp, { recursive: true });
});

test('moves the article into the target section', () => {
    const tmp = mkdtempSync(join(tmpdir(), 'reorg-'));
    makeContent(tmp);
    const r = run([tmp, '--map', JSON.stringify({ 'a.md': 'alpha', 'b.md': 'alpha' })]);
    assert.equal(r.status, 0, 'stderr: ' + r.stderr);
    assert.ok(!existsSync(join(tmp, 'a.md')), 'a.md must leave the root');
    assert.ok(existsSync(join(tmp, 'alpha', 'a.md')), 'a.md must land in alpha/');
    rmSync(tmp, { recursive: true });
});

test('injects an alias preserving the old root-level URL', () => {
    const tmp = mkdtempSync(join(tmpdir(), 'reorg-'));
    makeContent(tmp);
    run([tmp, '--map', JSON.stringify({ 'a.md': 'alpha', 'b.md': 'alpha' })]);
    const moved = readFileSync(join(tmp, 'alpha', 'a.md'), 'utf8');
    assert.match(moved, /^aliases:\s*$/m, 'aliases block must be present');
    assert.match(moved, /- "\/blog\/a\/"/, 'alias must be the old root URL');
    rmSync(tmp, { recursive: true });
});

test('derives the alias from the slug field when present', () => {
    const tmp = mkdtempSync(join(tmpdir(), 'reorg-'));
    makeContent(tmp);
    run([tmp, '--map', JSON.stringify({ 'a.md': 'alpha', 'b.md': 'alpha' })]);
    const moved = readFileSync(join(tmp, 'alpha', 'b.md'), 'utf8');
    assert.match(moved, /- "\/blog\/bee\/"/, 'alias must follow the slug, not the filename');
    rmSync(tmp, { recursive: true });
});

test('refuses to run when the mapping does not cover every article', () => {
    const tmp = mkdtempSync(join(tmpdir(), 'reorg-'));
    makeContent(tmp);
    const r = run([tmp, '--map', JSON.stringify({ 'a.md': 'alpha' })]);
    assert.notEqual(r.status, 0, 'must exit non-zero');
    assert.match(r.stderr, /b\.md/, 'must name the uncovered file');
    assert.ok(existsSync(join(tmp, 'a.md')), 'must not move anything when the mapping is incomplete');
    rmSync(tmp, { recursive: true });
});

test('creates the target section with an _index.md when it is missing', () => {
    const tmp = mkdtempSync(join(tmpdir(), 'reorg-'));
    makeContent(tmp);
    run([tmp, '--map', JSON.stringify({ 'a.md': 'alpha', 'b.md': 'alpha' })]);
    const index = join(tmp, 'alpha', '_index.md');
    assert.ok(existsSync(index), 'the section must get an _index.md');
    const content = readFileSync(index, 'utf8');
    assert.match(content, /^title:/m);
    assert.match(content, /^paginate_by:/m);
    rmSync(tmp, { recursive: true });
});

test('converts TOML frontmatter to YAML and still injects the alias', () => {
    const tmp = mkdtempSync(join(tmpdir(), 'reorg-'));
    writeFileSync(join(tmp, 't.md'), '+++\ntitle = "T"\ndate = 2026-01-01\n+++\n\nbody t\n');
    writeFileSync(join(tmp, '_index.md'), '---\ntitle: "Root"\n---\n');
    const r = run([tmp, '--map', JSON.stringify({ 't.md': 'alpha' })]);
    assert.equal(r.status, 0, 'stderr: ' + r.stderr);
    const moved = readFileSync(join(tmp, 'alpha', 't.md'), 'utf8');
    assert.ok(moved.startsWith('---'), 'TOML must become YAML');
    assert.match(moved, /- "\/blog\/t\/"/, 'alias must be injected after conversion');
    rmSync(tmp, { recursive: true });
});

test('keeps the rest of the frontmatter byte for byte', () => {
    const tmp = mkdtempSync(join(tmpdir(), 'reorg-'));
    // Block-style arrays and escaped quotes are both in the real corpus:
    // re-serializing the frontmatter would drop the tags and corrupt the title.
    writeFileSync(join(tmp, 'c.md'),
        '---\ntitle: "Pi \\\"为什么\\\" 值得读"\n' +
        'taxonomies:\n  tags: ["AI", "LLM", "Agent"]\n' +
        'extra:\n  update_date: "2026-08-06"\n' +
        '---\n\nbody c\n');
    writeFileSync(join(tmp, '_index.md'), '---\ntitle: "Root"\n---\n');
    const r = run([tmp, '--map', JSON.stringify({ 'c.md': 'alpha' })]);
    assert.equal(r.status, 0, 'stderr: ' + r.stderr);
    const moved = readFileSync(join(tmp, 'alpha', 'c.md'), 'utf8');
    assert.match(moved, /tags: \["AI", "LLM", "Agent"\]/, 'the tags array must survive intact');
    assert.match(moved, /update_date: "2026-08-06"/, 'nested fields must survive intact');
    assert.match(moved, /title: "Pi .*值得读"/, 'the title must survive intact');
    rmSync(tmp, { recursive: true });
});

test('is idempotent: a second run changes nothing', () => {
    const tmp = mkdtempSync(join(tmpdir(), 'reorg-'));
    makeContent(tmp);
    const map = JSON.stringify({ 'a.md': 'alpha', 'b.md': 'alpha' });
    run([tmp, '--map', map]);
    const first = readFileSync(join(tmp, 'alpha', 'a.md'), 'utf8');
    const r = run([tmp, '--map', map]);
    assert.equal(r.status, 0, 'stderr: ' + r.stderr);
    const second = readFileSync(join(tmp, 'alpha', 'a.md'), 'utf8');
    assert.equal(second, first, 'a second run must not change the file');
    rmSync(tmp, { recursive: true });
});
