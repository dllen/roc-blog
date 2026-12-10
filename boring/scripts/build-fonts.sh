#!/usr/bin/env bash
# Subset + convert the repository's source TTF fonts to WOFF2.
# Requires: pip install fonttools brotli
#
# The icon subset (Line Awesome) is driven by scripts/icon-font.json, which is
# the single source of truth shared with css/fonts.css and tailwind.config.js.
# Adding or removing an icon means editing that manifest and bumping the solid
# subset filename (v3 -> v4) in BOTH the manifest and css/fonts.css: /fonts/* is
# immutable-cached for a year, so a reused filename keeps serving stale glyphs.
set -euo pipefail

cd "$(dirname "$0")/.."

if ! python3 -c "import fontTools, brotli" 2>/dev/null; then
  echo "[fonts] fonttools/brotli not found. Install: pip install fonttools brotli"
  exit 1
fi

# pyftsubset ships as a console script, but some installs (e.g. `pip install
# --user` into a directory that is not on PATH) only expose the module. Fall
# back to `python3 -m fontTools.subset` so this script never silently no-ops.
if command -v pyftsubset >/dev/null 2>&1; then
  PYFTSUBSET=(pyftsubset)
elif python3 -c "import fontTools.subset" 2>/dev/null; then
  PYFTSUBSET=(python3 -m fontTools.subset)
else
  echo "[fonts] ERROR: pyftsubset not available (neither on PATH nor importable)" >&2
  exit 1
fi

SOURCE=assets/fonts/source
OUTPUT=static/fonts
mkdir -p "$OUTPUT"

LATIN_CHARS="ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789 .,!?-_:;()[]{}/\\'\"\`\$\#\&@%\^*+=<>|~"

if [ -f scripts/chinese-subset.txt ]; then
  CN_CHARS=$(<scripts/chinese-subset.txt)
  ALL_CHARS="${LATIN_CHARS}${CN_CHARS}"
  echo "[fonts] subsetting with ${#ALL_CHARS} total chars (${#CN_CHARS} CJK)"
else
  echo "[fonts] WARN: chinese-subset.txt not found, skipping CJK subsetting"
  ALL_CHARS="$LATIN_CHARS"
fi

for font in WorkSans-VariableFont_wght CrimsonPro-VariableFont_wght JetBrainsMono-VariableFont_wght; do
  base="${font%-VariableFont_wght}"
  input="${SOURCE}/${font}.ttf"
  if [ ! -f "$input" ]; then
    echo "[fonts] ERROR: source font not found: $input" >&2
    exit 1
  fi
  echo "[fonts] subsetting ${base}..."
  "${PYFTSUBSET[@]}" "$input" \
    --text="$ALL_CHARS" \
    --output-file="${OUTPUT}/${base}-subset.woff2" \
    --flavor=woff2 \
    --no-hinting \
    --ignore-missing-glyphs \
    --ignore-missing-unicodes
done

# /fonts/* 走 immutable 长缓存：增删字形时必须同步改这里的输出文件名（v3、v4…）
# 与 css/fonts.css 的 @font-face，否则老访客会一直用缓存里的旧子集。
# 图标清单来自 scripts/icon-font.json（唯一事实来源），此处不再硬编码码位。
codepoints_to_text() {
  python3 -c "import sys; print(''.join(chr(int(codepoint, 16)) for codepoint in sys.argv[1:]))" "$@"
}

build_icon_subset() {
  local section="$1" source_font="$2"
  local output_file codepoints codepoint
  output_file="$(python3 -c "import json,sys; print(json.load(open('scripts/icon-font.json'))[sys.argv[1]]['_file'])" "$section")"
  codepoints="$(python3 -c "import json,sys; m=json.load(open('scripts/icon-font.json'))[sys.argv[1]]['icons']; print(' '.join('0x'+cp for cp in m.values()))" "$section")"
  local codepoint_array=()
  for codepoint in $codepoints; do
    codepoint_array+=("$codepoint")
  done
  echo "[fonts] subsetting ${section} -> ${output_file}"
  "${PYFTSUBSET[@]}" "${SOURCE}/${source_font}" \
    --text="$(codepoints_to_text "${codepoint_array[@]}")" \
    --output-file="${OUTPUT}/${output_file}" \
    --flavor=woff2 \
    --no-hinting \
    --ignore-missing-glyphs \
    --ignore-missing-unicodes
}

build_icon_subset solid la-solid-900.ttf
build_icon_subset brands la-brands-400.ttf

echo "[fonts] done. Subset WOFF2 in $OUTPUT/"
du -sh "$OUTPUT"
