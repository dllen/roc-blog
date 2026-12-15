import { test } from 'node:test';
import assert from 'node:assert/strict';

import { articleSlug } from './article-slug.mjs';

test('the slug frontmatter field wins over the filename', () => {
    assert.equal(
        articleSlug({ slug: 'java-thread-join-before-start' }, '2026-12-15-java-thread-join-before-start.md'),
        'java-thread-join-before-start'
    );
    assert.equal(articleSlug({ slug: 'custom' }, 'whatever.md'), 'custom');
});

test('a date prefix is stripped from the filename, the way zola strips it', () => {
    // Zola builds 2026-12-15-java-thread-join.md to java-thread-join/, so the
    // index has to follow: a permalink built from the raw filename points at
    // a page that was never built.
    assert.equal(
        articleSlug({}, '2026-12-15-java-thread-join-before-start.md'),
        'java-thread-join-before-start'
    );
    assert.equal(articleSlug({}, '2026-12-15-java-thread-join.md'), 'java-thread-join');
});

test('a filename that is nothing but a date keeps its name', () => {
    assert.equal(articleSlug({}, '2026-11-16.md'), '2026-11-16');
});

test('a filename without a date prefix is left alone', () => {
    assert.equal(articleSlug({}, '20-table-runtime.md'), '20-table-runtime');
    assert.equal(articleSlug({}, 'alexnet-deep-learning-revival.md'), 'alexnet-deep-learning-revival');
});

test('an index.md has no slug of its own', () => {
    assert.equal(articleSlug({}, 'index.md'), '');
});

test('the extension is optional', () => {
    assert.equal(
        articleSlug({}, '2026-12-15-java-thread-join.md'),
        articleSlug({}, '2026-12-15-java-thread-join')
    );
});
