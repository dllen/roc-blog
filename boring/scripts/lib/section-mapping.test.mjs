import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, existsSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ARTICLE_SECTIONS, NEW_SECTIONS, EXISTING_TARGETS, ALL_TARGETS } from './section-mapping.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const blogRoot = resolve(__dirname, '../../content/blog');

function rootArticles() {
    return readdirSync(blogRoot)
        .filter((n) => n.endsWith('.md') && n !== '_index.md');
}

test('mapping covers every root-level article exactly once', () => {
    const onDisk = rootArticles().sort();
    const inTable = Object.keys(ARTICLE_SECTIONS).sort();

    const missing = onDisk.filter((f) => !inTable.includes(f));
    const extra = inTable.filter((f) => !onDisk.includes(f));

    assert.deepEqual(missing, [], 'every root article must appear in the mapping table');
    assert.deepEqual(extra, [], 'the mapping table must not reference missing files');
    assert.equal(inTable.length, new Set(inTable).size, 'the mapping table must not list a file twice');
});

test('every mapping target is a known section', () => {
    const unknown = Object.values(ARTICLE_SECTIONS).filter((s) => !ALL_TARGETS.includes(s));
    assert.deepEqual(unknown, [], 'all targets must be declared sections');
});

test('new sections declare the metadata the index file needs', () => {
    for (const [name, meta] of Object.entries(NEW_SECTIONS)) {
        assert.ok(meta.title, name + ' needs a title');
        assert.ok(meta.description, name + ' needs a description');
        assert.ok(meta.description.length >= 80 && meta.description.length <= 160,
            name + ' description must be 80-160 chars, got ' + meta.description.length);
        assert.equal(meta.paginate_by, 20, name + ' paginate_by should be 20');
    }
});

test('existing targets are all real directories that already have an _index.md', () => {
    for (const name of EXISTING_TARGETS) {
        const dir = join(blogRoot, name);
        assert.ok(readdirSync(dir).includes('_index.md'), name + ' must already have an _index.md');
    }
});

test('no section ends up empty or absurdly large', () => {
    const counts = {};
    for (const section of Object.values(ARTICLE_SECTIONS)) {
        counts[section] = (counts[section] || 0) + 1;
    }
    for (const name of Object.keys(NEW_SECTIONS)) {
        // A new section does not exist on disk yet -- it is created by the
        // migration -- so the articles already inside it are only the ones
        // the mapping table sends there.
        const dir = join(blogRoot, name);
        const existing = existsSync(dir)
            ? readdirSync(dir).filter((n) => n.endsWith('.md') && n !== '_index.md').length
            : 0;
        const total = existing + (counts[name] || 0);
        assert.ok(total >= 5, name + ' would end up with only ' + total + ' articles');
        assert.ok(total <= 60, name + ' would end up with ' + total + ' articles, too many');
    }
});
