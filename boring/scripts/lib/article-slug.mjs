// The output slug of an article, derived the way Zola derives it.
//
// Zola takes the `slug` frontmatter field when it is present. Otherwise it
// falls back to the filename stem -- with one adjustment: a leading
// `YYYY-MM-DD-` prefix is dropped, so `2026-12-15-java-thread-join.md`
// builds to `/blog/<section>/java-thread-join/`.
//
// The index builders have to apply the same rule. Deriving the permalink
// from the raw filename instead produces a link to a page that was never
// built: the homepage row points at a 404, and every test that loads the
// first homepage article fails along with it.
//
// A filename that is nothing but a date (`2026-11-16.md`) keeps its name --
// only a date *prefix* is removed, and only when something follows it.

const DATE_PREFIX = /^(\d{4}-\d{2}-\d{2})-(.+)$/;

/**
 * The slug Zola will build the article under.
 *
 * @param {object} data The parsed frontmatter of the article.
 * @param {string} filename The file name of the article, with or without the
 *   `.md` extension.
 * @returns {string} The slug; empty for an `index.md`, which is the section
 *   page itself and has no slug of its own.
 */
export function articleSlug(data, filename) {
    if (data && data.slug) return String(data.slug);

    const stem = String(filename).replace(/\.md$/, '');
    if (stem === 'index') return '';

    const dated = stem.match(DATE_PREFIX);
    return dated ? dated[2] : stem;
}
