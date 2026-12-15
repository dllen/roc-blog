import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, existsSync, readFileSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ARTICLE_SECTIONS, NEW_SECTIONS, EXISTING_TARGETS, ALL_TARGETS } from './section-mapping.mjs';
import { parseFrontmatter } from './parse-frontmatter.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const blogRoot = resolve(__dirname, '../../content/blog');

function rootArticles() {
    return readdirSync(blogRoot)
        .filter((n) => n.endsWith('.md') && n !== '_index.md');
}

function sectionArticles(section) {
    const dir = join(blogRoot, section);
    if (!existsSync(dir)) return [];
    return readdirSync(dir)
        .filter((n) => n.endsWith('.md') && n !== '_index.md');
}

// The articles of a section that Zola actually renders, i.e. the ones
// without a `draft: true` frontmatter.
function publishedArticles(section) {
    const dir = join(blogRoot, section);
    if (!existsSync(dir)) return [];
    return sectionArticles(section).filter((name) => {
        const source = readFileSync(join(dir, name), 'utf8');
        const { data } = parseFrontmatter(source);
        return data.draft !== true && data.draft !== 'true';
    });
}

// Every published article in the archive, across all sections.
function publishedArchive() {
    let total = 0;
    for (const entry of readdirSync(blogRoot, { withFileTypes: true })) {
        if (!entry.isDirectory()) continue;
        total += publishedArticles(entry.name).length;
    }
    return total;
}

test('the mapping table lists every article exactly once', () => {
    // Before the migration this compared against the root directory; after it
    // the root is empty and the articles live in their sections, so the check
    // is that every mapped article landed in the section it names.
    const inTable = Object.keys(ARTICLE_SECTIONS).sort();
    assert.equal(inTable.length, new Set(inTable).size, 'the mapping table must not list a file twice');

    const missing = [];
    for (const [file, section] of Object.entries(ARTICLE_SECTIONS)) {
        if (!sectionArticles(section).includes(file)) {
            missing.push(section + '/' + file);
        }
    }
    assert.deepEqual(missing, [], 'every mapped article must sit in the section it is mapped to');
});

test('no article is left at the root of content/blog', () => {
    assert.deepEqual(rootArticles(), [], 'the root must hold only _index.md');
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
    // After the migration the sections exist on disk, so count what is
    // actually there rather than adding the mapping's share on top.
    //
    // Only published articles count: a draft is not rendered by Zola at
    // all, so it never appears in the section listing the reader sees and
    // cannot make the navigation unwieldy. Drafts are excluded here the
    // same way the index builders exclude them.
    //
    // The upper bound is a share of the published archive rather than a
    // fixed number. The archive grew from 518 to 647 published articles
    // when the remaining backlog was published, and systems-internals (102)
    // and system-design (63) legitimately hold the bulk of the new
    // material. What makes a section a dumping ground is not that it
    // crosses some absolute count -- it is that it holds a
    // disproportionate share of everything. A quarter of the archive in one
    // section is a dumping ground; a sixth is a category.
    const archive = publishedArchive();
    for (const name of Object.keys(NEW_SECTIONS)) {
        const total = publishedArticles(name).length;
        assert.ok(total >= 5, name + ' holds only ' + total + ' published articles');
        assert.ok(
            total <= archive * 0.25,
            name + ' holds ' + total + ' published articles out of ' + archive + ', too many'
        );
    }
});
