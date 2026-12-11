#!/usr/bin/env bash
# ci-local.sh — local mock of .github/workflows/build.yml
#
# Mirrors every CI step that can run locally, skipping:
#   - Checkout (already cloned)
#   - Node.js / Python setup (use local)
#   - Zola download (local binary)
#   - Artifact upload, PR comment, deploy (CI-only)
#
# The step order mirrors CI exactly: `yarn test` runs after the CSS build and
# before the frontmatter audit, `yarn test:site` runs after the zola build.
# Keeping the order matters — the font subset build rewrites the binaries the
# GSUB assertion checks, so running the tests in a different order gives a
# different answer than CI does.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
BORING="$ROOT/boring"
PASS=0
FAIL=0
SKIP=0

GREEN='\033[0;32m'
RED='\033[0;31m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

step_pass()  { PASS=$((PASS + 1)); echo -e "${GREEN}[PASS]${NC} $1"; }
step_fail()  { FAIL=$((FAIL + 1)); echo -e "${RED}[FAIL]${NC} $1"; }
step_skip()  { SKIP=$((SKIP + 1)); echo -e "${YELLOW}[SKIP]${NC} $1"; }
step_start() { echo -e "\n${GREEN}==>${NC} $1"; }

# Match CI's package manager: CI runs `corepack enable` then yarn 1.x. corepack
# ships with Node but is frequently not on PATH (only node/npm get linked into
# the user bin dir), so look for the copy next to the node binary and drive it
# directly -- `corepack yarn` resolves the same yarn release CI uses without
# writing any shim. npm stays as the last resort: it builds a different
# dependency tree, which is exactly the divergence this script exists to catch.
NODE_BIN_DIR=""
if command -v node &>/dev/null; then
  # Resolve through symlinks: `node` on PATH is often a shim in ~/.local/bin
  # while corepack ships next to the real binary. process.execPath points at the
  # actual executable, so this works the same on macOS and Linux.
  NODE_BIN_DIR="$(node -p 'require("path").dirname(process.execPath)' 2>/dev/null || true)"
fi

COREPACK_BIN=""
if command -v corepack &>/dev/null; then
  COREPACK_BIN="$(command -v corepack)"
elif [ -n "$NODE_BIN_DIR" ] && [ -x "$NODE_BIN_DIR/corepack" ]; then
  COREPACK_BIN="$NODE_BIN_DIR/corepack"
fi

# Runs yarn exactly the way CI does, whether or not the shim is on PATH.
if command -v yarn &>/dev/null; then
  RUN_YARN() { yarn "$@"; }
  YARN_LABEL="yarn"
elif [ -n "$COREPACK_BIN" ]; then
  RUN_YARN() { "$COREPACK_BIN" yarn "$@"; }
  YARN_LABEL="corepack yarn ($("$COREPACK_BIN" yarn --version 2>/dev/null || echo unknown))"
else
  RUN_YARN() { echo "yarn is not available" >&2; return 127; }
  YARN_LABEL="yarn (unavailable)"
fi

if [ "$YARN_LABEL" != "yarn (unavailable)" ]; then
  HAVE_YARN=1
  RUN_SCRIPT() { RUN_YARN "$@"; }
elif command -v npm &>/dev/null; then
  HAVE_YARN=0
  RUN_SCRIPT() { npm run --silent "$@"; }
  YARN_LABEL="npm (yarn unavailable)"
else
  HAVE_YARN=0
  RUN_SCRIPT() { echo "neither yarn nor npm is available" >&2; return 127; }
fi
echo "package manager: $YARN_LABEL"

# ── Step 1: Install frontend dependencies ──────────────────────────
step_start "[1/9] yarn install"
if [ -f "$BORING/yarn.lock" ] || [ -f "$BORING/package.json" ]; then
  cd "$BORING"
  if [ "$HAVE_YARN" -eq 1 ]; then
    RUN_YARN install && step_pass "yarn install OK ($YARN_LABEL)" || step_fail "yarn install"
  elif command -v npm &>/dev/null; then
    npm install && step_pass "npm install OK (yarn unavailable)" || step_fail "npm install"
  else
    step_fail "neither yarn nor npm is available"
  fi
  cd "$ROOT"
else
  step_skip "no package.json/yarn.lock in boring/"
fi

# ── Step 2: Install Python deps ────────────────────────────────────
step_start "[2/9] pip install fonttools + brotli"
if command -v python3 &>/dev/null; then
  # `pip` on PATH can be a stale shim pointing at a removed interpreter, so
  # prefer `python3 -m pip` which always matches the running interpreter.
  if python3 -m pip --version &>/dev/null; then
    python3 -m pip install fonttools==4.47.0 brotli==1.1.0 2>&1 \
      && step_pass "fonttools+brotli OK" \
      || step_fail "pip install fonttools/brotli"
  elif command -v pip &>/dev/null; then
    pip install fonttools==4.47.0 brotli==1.1.0 2>&1 \
      && step_pass "fonttools+brotli OK" \
      || step_fail "pip install fonttools/brotli"
  else
    step_skip "no usable pip; the fonts may already be installed"
  fi
else
  step_skip "python3 not found"
fi

# ── Step 3: Build subset fonts ─────────────────────────────────────
step_start "[3/9] build subset fonts"
if [ -f "$BORING/scripts/build-fonts.sh" ]; then
  cd "$BORING"
  bash scripts/build-fonts.sh && step_pass "fonts OK" || step_fail "fonts build"
  cd "$ROOT"
else
  step_skip "build-fonts.sh not found"
fi

# ── Step 4: Build CSS with PostCSS (yarn build) ────────────────────
step_start "[4/9] yarn build (icon sync + indexes + PostCSS)"
cd "$BORING"
RUN_SCRIPT build && step_pass "yarn build OK" || step_fail "yarn build"
cd "$ROOT"

# ── Step 5: Run tests ───────────────────────────────────────────────
step_start "[5/9] yarn test (unit + script tests)"
cd "$BORING"
RUN_SCRIPT test && step_pass "yarn test OK" || step_fail "yarn test"
cd "$ROOT"

# ── Step 6: Audit frontmatter ──────────────────────────────────────
step_start "[6/9] audit frontmatter"
cd "$BORING"
# local mode skips _audit output; treat non-zero exit as INFO, not error
node scripts/audit-frontmatter.mjs content/blog --out _audit 2>&1 || true
step_pass "audit frontmatter done (warnings OK)"
cd "$ROOT"

# ── Step 7: Generate OG images ─────────────────────────────────────
step_start "[7/9] og-generator + cleanup-og"
cd "$BORING"
node scripts/og-generator.mjs content/blog --out static/og 2>&1 \
  && step_pass "OG images OK" \
  || step_fail "og-generator"
node scripts/cleanup-og.mjs content/blog --out static/og 2>&1 \
  && step_pass "cleanup OG OK" \
  || step_fail "cleanup-og"
cd "$ROOT"

# ── Step 8: Build site with Zola ───────────────────────────────────
step_start "[8/9] zola build"
if command -v zola &>/dev/null; then
  zola --version
  cd "$BORING"
  zola build -o roc-blog --force && step_pass "zola build OK" || step_fail "zola build"
  cd "$ROOT"
else
  step_fail "zola not found"
fi

# ── Step 9: Test rendered site contracts ───────────────────────────
step_start "[9/9] yarn test:site (integration against built HTML)"
cd "$BORING"
RUN_SCRIPT test:site && step_pass "yarn test:site OK" || step_fail "yarn test:site"
cd "$ROOT"

# ── Summary ────────────────────────────────────────────────────────
echo -e "\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo -e "  ${GREEN}Passed:${NC} $PASS  ${RED}Failed:${NC} $FAIL  ${YELLOW}Skipped:${NC} $SKIP"
echo -e "  Site output: $BORING/roc-blog"
echo -e "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"

[ "$FAIL" -eq 0 ] && exit 0 || exit 1
