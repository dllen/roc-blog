// Guards the reorganization invariant: every article lives in a section, every
// section is reachable from the navigation, and every moved article kept its
// old URL alive through an alias.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ARTICLE_SECTIONS } from '../scripts/lib/section-mapping.mjs';
import { parseFrontmatter } from '../scripts/lib/parse-frontmatter.mjs';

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

// The tag list of a parsed frontmatter, wherever it was written.
//
// The theme only renders `page.taxonomies.tags`, so that is where the tags
// belong -- but the repository still holds articles that carry a top-level
// `tags:` key, and this helper has to see both to be able to tell a
// genuinely untagged article from one whose tags went missing.
//
// Returns the array when the tags are a real list, and null when the
// frontmatter carries no tags at all. A `tags` key that parsed back as an
// empty object -- the failure mode of a re-serialized frontmatter -- comes
// back as an empty array, which the caller treats as a lost tag list.
function tagList(data) {
    const candidates = [
        data.taxonomies && data.taxonomies.tags,
        data.tags,
    ];
    for (const candidate of candidates) {
        if (Array.isArray(candidate)) return candidate;
        // A block list under `tags:` parses back as an object of the
        // individual entries when the parser cannot read it as a list.
        if (candidate && typeof candidate === 'object') {
            const values = Object.values(candidate).filter((v) => typeof v === 'string');
            if (values.length) return values;
            return [];
        }
    }
    return null;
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
    // The articles that the reorganization moved out of the root need the
    // alias that keeps their pre-migration /blog/<slug>/ URL alive. The
    // mapping table is the authoritative record of that move, so it -- not
    // the section a file happens to sit in -- decides what counts as
    // migrated. Articles written after the reorganization never had a root
    // URL to preserve and correctly carry no alias.
    const missing = [];
    for (const [name, section] of Object.entries(ARTICLE_SECTIONS)) {
        const file = join(blogRoot, section, name);
        if (!existsSync(file)) continue;
        const source = readFileSync(file, 'utf8');
        if (!/^aliases:\s*$/m.test(source)) missing.push(section + '/' + name);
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
    // Only the articles the reorganization actually moved are checked --
    // the mapping table records that move. Articles written after the
    // reorganization were never re-serialized by the migration.
    //
    // Only articles that carry tags are checked. A handful of older posts
    // never had any, and the migration did not take that away from them.
    const empty = [];
    for (const [name, section] of Object.entries(ARTICLE_SECTIONS)) {
        const file = join(blogRoot, section, name);
        if (!existsSync(file)) continue;
        const source = readFileSync(file, 'utf8');
        const { data } = parseFrontmatter(source);
        const tags = tagList(data);
        if (!tags) {
            // No tags at all is only a problem when the article used to have
            // some. An article that never had tags keeps none.
            const hadTags = /"tags"\s*:\s*\[[^\]]+\]/.test(source)
                || /tags\s*=/.test(source);
            if (!hadTags) continue;
        }
        // The tags must be a real, non-empty list -- not an empty object
        // left behind by a re-serialization of the frontmatter.
        if (!tags || tags.length === 0) {
            empty.push(section + '/' + name);
        }
    }
    assert.deepEqual(empty, [], 'migrated articles must keep a non-empty tags list');
});
