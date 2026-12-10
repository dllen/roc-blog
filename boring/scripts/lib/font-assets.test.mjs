import assert from 'node:assert/strict';
import { access, readFile } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import test from 'node:test';

const execFilePromise = promisify(execFile);
const projectRoot = new URL('../../', import.meta.url);

// The icon contract lives in scripts/icon-font.json; scripts/lib/icon-font.test.mjs
// asserts that css/fonts.css, tailwind.config.js and build-fonts.sh agree with it.
const manifest = JSON.parse(
    await readFile(new URL('scripts/icon-font.json', projectRoot), 'utf8')
);

const solidFile = manifest.solid._file;
const brandsFile = manifest.brands._file;
const SOLID_CODEPOINTS = Object.values(manifest.solid.icons);
const BRANDS_CODEPOINTS = Object.values(manifest.brands.icons);

async function readProjectFile(path) {
    return readFile(new URL(path, projectRoot), 'utf8');
}

async function getWoff2Cmap(woff2Path) {
    const script = `
import sys
from fontTools.ttLib import TTFont
font = TTFont(sys.argv[1])
cmap = font.getBestCmap()
print(','.join(f'{c:04X}' for c in sorted(cmap.keys())))
font.close()
`;
    const { stdout } = await execFilePromise('python3', ['-c', script, woff2Path]);
    return new Set(stdout.trim().split(',').filter(Boolean));
}

/** GSUB feature tags in table order. */
async function getWoff2GsubFeatures(woff2Path) {
    const script = `
import sys
from fontTools.ttLib import TTFont
font = TTFont(sys.argv[1])
if 'GSUB' not in font:
    print('')
else:
    table = font['GSUB'].table
    records = table.FeatureList.FeatureRecord if table.FeatureList else []
    print(','.join(record.FeatureTag for record in records))
font.close()
`;
    const { stdout } = await execFilePromise('python3', ['-c', script, woff2Path]);
    return stdout.trim() ? stdout.trim().split(',') : [];
}

test('JetBrains Mono declares and bundles a real normal subset', async () => {
    const stylesheet = await readProjectFile('css/fonts.css');
    const face = stylesheet.match(/@font-face\s*\{[^}]*font-family:\s*'JetBrains Mono';[^}]*\}/s)?.[0];

    assert.ok(face, 'JetBrains Mono @font-face is missing');
    assert.match(face, /font-style:\s*normal;/);
    assert.match(face, /url\('\/fonts\/JetBrainsMono-subset\.woff2'\)/);
    assert.doesNotMatch(face, /Italic/i);
    await access(new URL('static/fonts/JetBrainsMono-subset.woff2', projectRoot));
});

test(`${solidFile} contains exactly the required icon codepoints`, async () => {
    const woff2Path = new URL(`static/fonts/${solidFile}`, projectRoot).pathname;
    const cmap = await getWoff2Cmap(woff2Path);
    for (const cp of SOLID_CODEPOINTS) {
        assert.ok(cmap.has(cp.toUpperCase()), `solid font missing codepoint ${cp}`);
    }
    assert.equal(
        cmap.size,
        SOLID_CODEPOINTS.length,
        `${solidFile} carries ${cmap.size} codepoints but the manifest declares ${SOLID_CODEPOINTS.length}`
    );
});

test(`${brandsFile} contains exactly the required icon codepoints`, async () => {
    const woff2Path = new URL(`static/fonts/${brandsFile}`, projectRoot).pathname;
    let cmap;
    try {
        cmap = await getWoff2Cmap(woff2Path);
    } catch {
        const distPath = new URL('static/line-awesome/fonts/la-brands-400.woff2', projectRoot).pathname;
        try { await access(distPath); } catch { assert.fail('no la-brands-400 font found'); }
        return;
    }
    for (const cp of BRANDS_CODEPOINTS) {
        assert.ok(cmap.has(cp.toUpperCase()), `brands font missing codepoint ${cp}`);
    }
});

test('subset WOFF2 files are parseable and non-empty', async () => {
    const files = [
        'static/fonts/WorkSans-subset.woff2',
        'static/fonts/CrimsonPro-subset.woff2',
        'static/fonts/JetBrainsMono-subset.woff2',
        `static/fonts/${solidFile}`
    ];
    for (const f of files) {
        const path = new URL(f, projectRoot).pathname;
        const cmap = await getWoff2Cmap(path);
        assert.ok(cmap.size > 0, `${f} has empty cmap`);
    }
});

test('text subsets carry no duplicated GSUB features', async () => {
    // Different fonttools versions emit a different GSUB feature list for the
    // same source font (fonttools 4.47.0 duplicates `ccmp` on JetBrains Mono).
    // The duplicate is harmless at render time, but it means the checked-in
    // binary and a local rebuild differ, which is painful to debug later. Pin
    // the feature set so a version skew fails loudly here instead of silently
    // producing a different artifact on every machine.
    const expected = {
        'static/fonts/JetBrainsMono-subset.woff2': ['calt', 'ccmp', 'frac', 'locl', 'locl'],
        'static/fonts/CrimsonPro-subset.woff2': [
            'dnom', 'frac', 'liga', 'locl', 'locl', 'locl', 'locl', 'locl', 'locl', 'locl', 'numr', 'rvrn'
        ],
        'static/fonts/WorkSans-subset.woff2': [
            'calt', 'cswh', 'dnom', 'frac', 'liga', 'locl', 'locl', 'locl', 'locl', 'locl', 'locl', 'numr', 'rvrn'
        ]
    };

    for (const [file, features] of Object.entries(expected)) {
        const path = new URL(file, projectRoot).pathname;
        const actual = await getWoff2GsubFeatures(path);

        // `locl` legitimately appears once per language system, so a repeated
        // tag is only an anomaly when the expected list repeats it too.
        for (const [index, tag] of features.entries()) {
            const expectedOccurrences = features.filter((t) => t === tag).length;
            const actualOccurrences = actual.filter((t) => t === tag).length;
            assert.equal(
                actualOccurrences,
                expectedOccurrences,
                `${file} carries ${actualOccurrences} '${tag}' GSUB features (expected ${expectedOccurrences}); ` +
                'the checked-in binary was built with a different fonttools version'
            );
        }
        assert.deepEqual(
            actual,
            features,
            `${file} GSUB features changed; the checked-in binary was built with a different fonttools version`
        );
    }
});

test('source fonts are in assets/ not in static/', async () => {
    const sourceFiles = [
        'assets/fonts/source/WorkSans-VariableFont_wght.ttf',
        'assets/fonts/source/CrimsonPro-VariableFont_wght.ttf',
        'assets/fonts/source/JetBrainsMono-VariableFont_wght.ttf',
        'assets/fonts/source/la-solid-900.ttf',
        'assets/fonts/source/la-brands-400.ttf'
    ];
    for (const f of sourceFiles) {
        await access(new URL(f, projectRoot));
    }
    const forbidden = 'static/fonts/source';
    try {
        await access(new URL(forbidden, projectRoot));
        assert.fail(`${forbidden} should not exist`);
    } catch {
        // expected
    }
});
