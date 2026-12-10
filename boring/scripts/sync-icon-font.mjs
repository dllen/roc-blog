#!/usr/bin/env node
/**
 * sync-icon-font.mjs - generate the icon-derived parts of the theme from
 * scripts/icon-font.json (the single source of truth).
 *
 * Writes:
 *   css/fonts.css         @font-face src + .la-*::before content mappings
 *   tailwind.config.js    the safelist array
 *
 * Run it after editing scripts/icon-font.json:
 *   node scripts/sync-icon-font.mjs
 *
 * `yarn build` does NOT run this automatically, because css/fonts.css is a
 * source file that PostCSS consumes. scripts/lib/icon-font.test.mjs fails if
 * the two drift apart, so CI catches a stale hand-edit.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const scriptDir = dirname(fileURLToPath(import.meta.url));
const projectRoot = resolve(scriptDir, '..');
const manifestPath = resolve(scriptDir, 'icon-font.json');
const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));

const solid = manifest.solid;
const brands = manifest.brands;

/** All icon classes across both families, with their codepoints. */
const allIcons = { ...solid.icons, ...brands.icons };

/** Sorted by class name so the generated files are stable. */
const sortedIcons = Object.entries(allIcons).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));

// -- css/fonts.css --------------------------------------------------------
const fontsCssPath = resolve(projectRoot, 'css/fonts.css');
const existingFontsCss = readFileSync(fontsCssPath, 'utf8');

const solidFontFace = [
    '@font-face {',
    "    font-family: 'Line Awesome';",
    '    font-style: normal;',
    '    /* 文件名带版本号：/fonts/* 是 immutable 长缓存，增删字形必须换文件名 */',
    `    src: url('/fonts/${solid._file}') format('woff2');`,
    '}'
].join('\n');
const brandsFontFace = [
    '@font-face {',
    "    font-family: 'Line Awesome Brands';",
    '    font-style: normal;',
    `    src: url('/fonts/${brands._file}') format('woff2');`,
    '}'
].join('\n');

// Replace the two @font-face blocks (the only ones mentioning Line Awesome).
let next = existingFontsCss.replace(
    /@font-face \{\n    font-family: 'Line Awesome';\n[\s\S]*?\n\}/,
    solidFontFace
);
next = next.replace(
    /@font-face \{\n    font-family: 'Line Awesome Brands';\n[\s\S]*?\n\}/,
    brandsFontFace
);

// Replace every .la-*::before mapping with the generated set.
const mappingBlock = sortedIcons
    .map(([className, codepoint]) => `.${className}::before { content: "\\${codepoint}"; }`)
    .join('\n');
next = next.replace(
    /(\.la-[a-z0-9-]+::before \{ content: "\\f[0-9a-f]{3}"; \}\n?)+/,
    `${mappingBlock}\n`
);

if (next === existingFontsCss) {
    console.log('[icon-font] css/fonts.css already up to date');
} else {
    writeFileSync(fontsCssPath, next);
    console.log('[icon-font] wrote css/fonts.css');
}

// -- tailwind.config.js safelist -----------------------------------------
const tailwindPath = resolve(projectRoot, 'tailwind.config.js');
const existingTailwind = readFileSync(tailwindPath, 'utf8');

const safelistEntries = ['lab', 'las', ...sortedIcons.map(([className]) => className)];
const safelistBlock = safelistEntries.map((entry) => `    '${entry}',`).join('\n');
const nextTailwind = existingTailwind.replace(
    /(safelist: \[\n)[\s\S]*?(\n  \],)/,
    `$1${safelistBlock}$2`
);

if (nextTailwind === existingTailwind) {
    console.log('[icon-font] tailwind.config.js already up to date');
} else {
    writeFileSync(tailwindPath, nextTailwind);
    console.log('[icon-font] wrote tailwind.config.js');
}

console.log(`[icon-font] ${sortedIcons.length} icons: ${sortedIcons.map(([c]) => c).join(', ')}`);
