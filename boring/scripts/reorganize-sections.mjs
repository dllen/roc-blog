#!/usr/bin/env node
// One-shot: move the root-level blog articles into their sections.
//
// Every root-level article must appear in the mapping table (ARTICLE_SECTIONS
// in ./lib/section-mapping.mjs) exactly once. The script refuses to run
// otherwise, so a forgotten article cannot silently drop out of the taxonomy.
//
// For each article it also injects an `aliases:` entry holding the old
// root-level URL, so every URL that was live before the move keeps working.
// The pattern follows what the talks/ section already does.
//
// Usage:
//   node scripts/reorganize-sections.mjs [content-root] [--dry-run]
//
// Options:
//   --dry-run          print the planned changes, write nothing
//   --map <json>      override the mapping table (used by the tests)
//   --content <dir>   content root (default: content/blog)
//                     may also be given as the first positional argument

import { readdirSync, readFileSync, writeFileSync, mkdirSync, renameSync, statSync, existsSync } from 'node:fs';
import { join, resolve, relative, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseFrontmatter } from './lib/parse-frontmatter.mjs';
import { ARTICLE_SECTIONS, NEW_SECTIONS } from './lib/section-mapping.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));

const args = process.argv.slice(2);
let dryRun = false;
let contentDir = null;
let mappingOverride = null;
for (let i = 0; i < args.length; i++) {
    if (args[i] === '--dry-run') dryRun = true;
    else if (args[i] === '--map') mappingOverride = JSON.parse(args[++i]);
    else if (args[i] === '--content') contentDir = args[++i];
    else if (!args[i].startsWith('--')) contentDir = args[i];
}
if (!contentDir) contentDir = 'content/blog';

const root = resolve(contentDir);
const mapping = mappingOverride || ARTICLE_SECTIONS;

// --- Collect the root-level articles -------------------------------------
const rootArticles = [];
for (const name of readdirSync(root)) {
    if (!name.endsWith('.md') || name === '_index.md') continue;
    if (!statSync(join(root, name)).isFile()) continue;
    rootArticles.push(name);
}
rootArticles.sort();

// --- Validate the mapping before touching anything ------------------------
// An article that has already been moved into its section is fine: the
// script is idempotent, so a second run sees an empty root and does
// nothing. Only articles still sitting at the root must be mapped.
const problems = [];
for (const name of rootArticles) {
    if (!mapping[name]) problems.push('not mapped: ' + name);
}
for (const name of Object.keys(mapping)) {
    if (rootArticles.includes(name)) continue;
    // Not at the root -- it must have been moved already, and it must have
    // landed in the section the mapping names.
    const moved = join(root, mapping[name], name);
    if (!existsSync(moved)) {
        problems.push('mapping references a file that is neither at the root nor in ' + mapping[name] + ': ' + name);
    }
}
if (problems.length > 0) {
    console.error('[reorg] the mapping table is incomplete, nothing was moved:');
    for (const p of problems) console.error('  ' + p);
    process.exit(1);
}

// --- Plan ------------------------------------------------------------------
const plans = rootArticles.map((name) => {
    const section = mapping[name];
    const source = join(root, name);
    const target = join(root, section, name);
    const sourceText = readFileSync(source, 'utf8');
    const { data } = parseFrontmatter(sourceText);
    // Zola names the output directory after the `slug` field when it is set,
    // so the old URL follows the slug, not the filename.
    const slug = data.slug ? String(data.slug) : name.replace(/\.md$/, '');
    return {
        name,
        section,
        source,
        target,
        existingAliases: Array.isArray(data.aliases) ? data.aliases.map(String) : [],
        oldUrl: '/blog/' + slug + '/',
        newUrl: '/blog/' + section + '/' + slug + '/',
    };
});

for (const p of plans) {
    console.log((dryRun ? '[dry-run]' : '[reorg]') + ' ' + p.name + ' -> ' + p.section + '/  ' + p.oldUrl + ' => ' + p.newUrl);
}

// --- Execute ---------------------------------------------------------------
let moved = 0;
let aliasesAdded = 0;
let tomlConverted = 0;
let skipped = 0;

for (const plan of plans) {
    // Idempotency: if the article already sits in its section with the right
    // alias, leave it alone.
    if (existsSync(plan.target) && !existsSync(plan.source)) {
        const current = readFileSync(plan.target, 'utf8');
        if (current.includes('"' + plan.oldUrl + '"')) { skipped++; continue; }
    }

    const sourceText = readFileSync(plan.source, 'utf8');
    const { format, data, body } = parseFrontmatter(sourceText);
    if (format === 'toml') tomlConverted++;

    // Merge the old URL into the aliases, keeping whatever was already there.
    const aliases = [...plan.existingAliases];
    if (!aliases.includes(plan.oldUrl)) aliases.push(plan.oldUrl);
    if (aliases.length > plan.existingAliases.length) aliasesAdded++;

    const rebuilt = format === 'toml'
        ? convertTomlToYaml(sourceText, aliases)
        : injectAliases(sourceText, aliases);

    if (!dryRun) {
        mkdirSync(join(root, plan.section), { recursive: true });
        renameSync(plan.source, plan.target);
        writeFileSync(plan.target, rebuilt, 'utf8');
    }
    moved++;
}

// --- Write the _index.md for any section that still lacks one -----------
// NEW_SECTIONS carries the hand-written title and description for the five
// sections the reorganization adds. A section that already has an _index.md
// keeps it untouched.
const sectionMeta = { ...NEW_SECTIONS };
for (const section of Object.values(mapping)) {
    if (!sectionMeta[section]) {
        sectionMeta[section] = {
            title: section,
            description: section + ' 分区文章集合，收录该主题下的全部文章，按时间倒序排列。',
            paginate_by: 20,
        };
    }
}
for (const [name, meta] of Object.entries(sectionMeta)) {
    const dir = join(root, name);
    const indexPath = join(dir, '_index.md');
    if (existsSync(indexPath)) { skipped++; continue; }
    if (!existsSync(dir)) continue;   // the section received no articles
    const content = '---\n'
        + 'title: "' + meta.title + '"\n'
        + 'description: "' + meta.description + '"\n'
        + 'paginate_by: ' + meta.paginate_by + '\n'
        + 'sort_by: "date"\n'
        + '---\n';
    if (!dryRun) writeFileSync(indexPath, content, 'utf8');
    console.log((dryRun ? '[dry-run]' : '[reorg]') + ' created ' + relative(root, indexPath));
}

console.log('[reorg] ' + (dryRun ? 'dry-run' : 'done') + ': moved=' + moved + ' aliases=' + aliasesAdded + ' toml=' + tomlConverted + ' skipped=' + skipped);
process.exit(0);

// --- helpers ---------------------------------------------------------------

// Inject the aliases block into the existing YAML frontmatter.
//
// The frontmatter is NOT re-serialized from the parsed object. Doing that
// would lose data: the repository's parser in lib/parse-frontmatter.mjs
// cannot read a block-style array (tags: with - item lines parses back as an
// empty object), and it does not unescape the backslash-quotes that appear in
// two of the Pi series titles. Re-serializing would drop every tag from 168
// of the 181 articles and corrupt two titles.
//
// Textual injection leaves every existing byte of the frontmatter alone and
// only appends the aliases block, so the round trip is lossless by
// construction.
function injectAliases(source, aliases) {
    if (aliases.length === 0) return source;
    const lines = source.split(/\r?\n/);
    const endIdx = lines.findIndex((line, i) => i > 0 && line.trim() === '---');
    if (endIdx === -1) {
        console.error('[reorg] could not find the end of the frontmatter block');
        process.exit(1);
    }
    const block = ['aliases:'].concat(aliases.map((a) => '  - "' + a + '"'));
    lines.splice(endIdx, 0, ...block);
    return lines.join('\n');
}

// Convert TOML frontmatter to YAML, then inject the aliases.
//
// Only the three TOML articles are affected, so the conversion is done by
// hand rather than through a full re-serializer: the values are simple
// scalars and one array each.
function convertTomlToYaml(source, aliases) {
    const { data, body } = parseFrontmatter(source);
    const lines = [];
    for (const [key, value] of Object.entries(data)) {
        if (key === 'aliases') continue;
        if (Array.isArray(value)) {
            lines.push(key + ': [' + value.map(yamlScalar).join(', ') + ']');
        } else if (value && typeof value === 'object') {
            lines.push(key + ':');
            for (const [k, v] of Object.entries(value)) {
                // A nested array must stay an array. Passing it through
                // yamlScalar would turn it into a single comma-joined
                // string, and zola rejects a string where a taxonomy
                // expects a list.
                if (Array.isArray(v)) {
                    lines.push('  ' + k + ': [' + v.map(yamlScalar).join(', ') + ']');
                } else {
                    lines.push('  ' + k + ': ' + yamlScalar(v));
                }
            }
        } else {
            lines.push(key + ': ' + yamlScalar(value));
        }
    }
    let yaml = lines.join('\n') + '\n';
    if (aliases.length > 0) {
        yaml += 'aliases:\n' + aliases.map((a) => '  - "' + a + '"').join('\n') + '\n';
    }
    return '---\n' + yaml + '---\n' + body;
}

function yamlScalar(v) {
    if (v === null || v === undefined) return 'null';
    if (typeof v === 'boolean' || typeof v === 'number') return String(v);
    const s = String(v);
    // Quote anything YAML would misread: the indicator characters, the
    // brackets, and anything with leading or trailing whitespace.
    if (/[:#&*!|>'"%@\x60{}\[\],\n]/.test(s) || s !== s.trim() || s === '') {
        return '"' + s.replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"';
    }
    return s;
}
