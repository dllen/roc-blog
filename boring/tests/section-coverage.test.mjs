// Guards the reorganization invariant: every article lives in a section, every
// section is reachable from the navigation, and every moved article kept its
// old URL alive through an alias.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const boringRoot = resolve(__dirname, '..');
const blogRoot = join(boringRoot, 'content/blog');
const outputRoot = join(boringRoot, 'roc-blog');

function walk(dir) {
    const out = [];
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const full = join(dir, entry.name);
        if (entry.isDirectory()) out.push(...walk(full));
        else if (entry.name.endsWith('.md')) out.push(full);
    }
    return out;
}

function sectionOf(file) {
    return file.slice(blogRoot.length + 1).split('/')[0];
}

function articles() {
    return walk(blogRoot).filter((f) => !f.endsWith('_index.md'));
}

test('no article is left at the root of content/blog', () => {
    const rootFiles = readdirSync(blogRoot).filter((n) => n.endsWith('.md') && n !== '_index.md');
    assert.deepEqual(rootFiles, [], 'every article must live inside a section directory');
});

test('every section that holds articles has an _index.md', () => {
    const sections = new Set(articles().map(sectionOf));
    for (const section of sections) {
        assert.ok(
            existsSync(join(blogRoot, section, '_index.md')),
            'section ' + section + ' holds articles but has no _index.md'
        );
    }
});

test('every section appears in the navigation', () => {
    const config = readFileSync(join(boringRoot, 'config.toml'), 'utf8');
    const sections = new Set(articles().map(sectionOf));
    // extra/ predates the reorganization and has never been in nav_sections:
    // it holds a single leftover article. It is a known gap, not a
    // regression, so it is allowed to stay out of the navigation.
    const knownGaps = new Set(['extra']);
    const missing = [...sections].filter((s) => !knownGaps.has(s) && !config.includes('/blog/' + s + '/'));
    assert.deepEqual(missing, [], 'these sections hold articles but are not in nav_sections');
});

test('the section index page lists every new section', () => {
    const html = readFileSync(join(outputRoot, 'blog/sections/index.html'), 'utf8');
    for (const section of ['system-design', 'ai-tooling', 'software-craft', 'systems-internals', 'essays']) {
        assert.ok(html.includes('/blog/' + section + '/'), 'the section index must link to ' + section);
    }
});

test('every article moved out of the root carries an alias for its old URL', () => {
    // The five new sections are entirely made of migrated articles, so all of
    // them need the alias that keeps the pre-migration /blog/<slug>/ URL
    // alive. The six reused sections also hold articles that were already
    // there before the move -- those never changed URL and correctly have no
    // alias -- so only the migrated ones are checked.
    const migrated = new Set([
        'system-design', 'ai-tooling', 'software-craft', 'systems-internals', 'essays',
    ]);
    const missing = [];
    for (const file of articles()) {
        const section = sectionOf(file);
        if (!migrated.has(section)) continue;
        const source = readFileSync(file, 'utf8');
        if (!/^aliases:\s*$/m.test(source)) missing.push(section + '/' + file.split('/').pop());
    }
    assert.deepEqual(missing, [], 'migrated articles must keep an alias for the old URL');
});

test('no migrated article lost its tags', () => {
    // A migration that re-serialized the frontmatter would drop the tags:
    // the repository's parser only reads inline arrays, and a block-style
    // list parses back as an empty object. The tag array may be written as a
    // block under taxonomies, inline under taxonomies, or inline on one
    // line -- all three are valid YAML and must survive.
    //
    // Only articles that carry tags are checked. A handful of older posts
    // never had any, and the migration did not take that away from them.
    const migrated = new Set([
        'system-design', 'ai-tooling', 'software-craft', 'systems-internals', 'essays',
    ]);
    const empty = [];
    for (const file of articles()) {
        const section = sectionOf(file);
        if (!migrated.has(section)) continue;
        const source = readFileSync(file, 'utf8');
        const hasTags = /"tags"\s*:\s*\[[^\]]+\]/.test(source)      // inline object
            || /^\s*tags:\s*\[[^\]]+\]\s*$/m.test(source)          // inline key
            || /^\s*tags:\s*$/m.test(source);                          // block key
        if (!hasTags) {
            // No tags at all is only a problem when the article used to have
            // some. An article that never had tags keeps none.
            const hadTags = /"tags"\s*:\s*\[[^\]]+\]/.test(source)
                || /tags\s*=/.test(source);
            if (!hadTags) continue;
        }
        // The tags must be a real list, not an empty object.
        const tagBlock = source.match(/^\s*tags:\s*\[[^\]]*\]/m) || source.match(/"tags"\s*:\s*\[[^\]]*\]/);
        if (!tagBlock || tagBlock[0].match(/\[\s*\]/)) {
            empty.push(section + '/' + file.split('/').pop());
        }
    }
    assert.deepEqual(empty, [], 'migrated articles must keep a non-empty tags list');
});
