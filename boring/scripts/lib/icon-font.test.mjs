import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const scriptDir = dirname(fileURLToPath(import.meta.url));
const projectRoot = resolve(scriptDir, '../..');

const manifest = JSON.parse(
    readFileSync(resolve(projectRoot, 'scripts/icon-font.json'), 'utf8')
);

const solid = manifest.solid;
const brands = manifest.brands;
const allIcons = { ...solid.icons, ...brands.icons };
const iconSources = [
    'templates/base.html',
    'templates/index.html',
    'templates/components.html',
    'templates/404.html',
    'config.toml'
];

function readProjectFile(path) {
    return readFileSync(resolve(projectRoot, path), 'utf8');
}

test('icon manifest has a valid, unique codepoint per icon', () => {
    const seen = new Map();
    for (const [className, codepoint] of Object.entries(allIcons)) {
        assert.match(className, /^la-[a-z0-9-]+$/, `${className} is not a valid icon class`);
        assert.match(codepoint, /^[0-9a-f]{4}$/, `${className} has an invalid codepoint ${codepoint}`);
        assert.ok(!seen.has(codepoint), `${className} reuses codepoint ${codepoint} from ${seen.get(codepoint)}`);
        seen.set(codepoint, className);
    }
    assert.ok(Object.keys(allIcons).length > 0, 'icon manifest is empty');
});

test('every Line Awesome class used by templates and config is in the manifest', () => {
    const source = iconSources.map(readProjectFile).join('\n');
    const usedClasses = new Set(source.match(/\bla-[a-z0-9-]+\b/g) ?? []);

    assert.ok(usedClasses.has('la-home'));
    assert.ok(usedClasses.has('la-tools'));

    for (const className of usedClasses) {
        assert.ok(
            Object.hasOwn(allIcons, className),
            `${className} is used but missing from scripts/icon-font.json`
        );
    }
});

test('css/fonts.css matches the manifest', () => {
    const stylesheet = readProjectFile('css/fonts.css');

    // @font-face src must point at the manifest filenames.
    assert.ok(
        stylesheet.includes(`url('/fonts/${solid._file}')`),
        `css/fonts.css must reference the solid subset ${solid._file}`
    );
    assert.ok(
        stylesheet.includes(`url('/fonts/${brands._file}')`),
        `css/fonts.css must reference the brands subset ${brands._file}`
    );

    // Every manifest icon needs its ::before mapping.
    for (const [className, codepoint] of Object.entries(allIcons)) {
        assert.match(
            stylesheet,
            new RegExp(`\\.${className}::?before\\s*\\{\\s*content:\\s*["']\\\\${codepoint}["'];?\\s*\\}`),
            `${className} is missing its ::before mapping in css/fonts.css`
        );
    }

    // And no stale mapping may linger for a removed icon.
    const mapped = stylesheet.match(/\.la-[a-z0-9-]+::before/g) ?? [];
    assert.equal(
        mapped.length,
        Object.keys(allIcons).length,
        `css/fonts.css has ${mapped.length} icon mappings but the manifest declares ${Object.keys(allIcons).length}`
    );
});

test('tailwind safelist matches the manifest', () => {
    const config = readProjectFile('tailwind.config.js');
    const safelist = config.match(/safelist:\s*\[([\s\S]*?)\n  \]/)?.[1] ?? '';
    const entries = [...safelist.matchAll(/'([^']+)'/g)].map((m) => m[1]);

    assert.ok(entries.includes('lab'));
    assert.ok(entries.includes('las'));

    for (const className of Object.keys(allIcons)) {
        assert.ok(
            entries.includes(className),
            `${className} is missing from the tailwind safelist`
        );
    }

    assert.equal(
        entries.length,
        Object.keys(allIcons).length + 2,
        `tailwind safelist has ${entries.length} entries but the manifest declares ${Object.keys(allIcons).length} icons plus lab/las`
    );
});

test('build-fonts.sh derives its codepoints from the manifest', () => {
    const script = readProjectFile('scripts/build-fonts.sh');

    // The hardcoded codepoint array must be gone.
    assert.doesNotMatch(
        script,
        /LA_SOLID_CODEPOINTS=\(/,
        'build-fonts.sh must not hardcode the icon codepoints'
    );
    assert.ok(
        script.includes('icon-font.json'),
        'build-fonts.sh must read scripts/icon-font.json'
    );

    // The subset filenames must not be hardcoded either.
    assert.doesNotMatch(
        script,
        /la-solid-900-subset-v\d+\.woff2/,
        'build-fonts.sh must not hardcode the solid subset filename'
    );
});

test('the solid subset filename is versioned so immutable caches do not go stale', () => {
    assert.match(
        solid._file,
        /^la-solid-900-subset-v\d+\.woff2$/,
        `solid subset ${solid._file} must carry a version suffix`
    );
});

test('sync-icon-font.mjs is idempotent against the checked-in files', () => {
    const fontsCss = readProjectFile('css/fonts.css');
    const tailwind = readProjectFile('tailwind.config.js');

    // Simulate the generator output and compare, so a hand-edit that drifts from
    // the manifest fails here instead of silently shipping a broken glyph.
    const mappingBlock = Object.entries(allIcons)
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([className, codepoint]) => `.${className}::before { content: "\\${codepoint}"; }`)
        .join('\n');

    assert.ok(
        fontsCss.includes(mappingBlock),
        'css/fonts.css icon mappings are not in the generator order; run node scripts/sync-icon-font.mjs'
    );

    const safelistEntries = ['lab', 'las', ...Object.keys(allIcons).sort()];
    const safelistBlock = safelistEntries.map((entry) => `    '${entry}',`).join('\n');
    assert.ok(
        tailwind.includes(safelistBlock),
        'tailwind.config.js safelist does not match the manifest; run node scripts/sync-icon-font.mjs'
    );
});
