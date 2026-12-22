#!/usr/bin/env bash
# First-run smoke test: what a new user gets from the packed tarball, installed
# outside the repository, following the commands `init` prints. Needs a built
# dist/ (pnpm build).
set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

fail() {
  echo "smoke: $*" >&2
  exit 1
}

# A paperfolk already on PATH could answer instead of the tarball.
if command -v paperfolk >/dev/null; then
  fail "paperfolk is already on PATH: $(command -v paperfolk)"
fi
echo 'paperfolk on PATH: no'
[[ -f "$root/dist/cli.js" ]] || fail "dist/cli.js is missing: run pnpm build first"

tmp="$(mktemp -d "${TMPDIR:-/tmp}/paperfolk-smoke.XXXXXX")"
trap 'rm -rf -- "$tmp"' EXIT
mkdir "$tmp/pack" "$tmp/app"
export npm_config_cache="$tmp/npm-cache"

version="$(node -p 'require(process.argv[1]).version' "$root/package.json")"
# --ignore-scripts: pack the dist/ that was built, without running `prepare`.
(cd "$root" && npm pack --ignore-scripts --pack-destination "$tmp/pack")
tarball="$tmp/pack/paperfolk-$version.tgz"
[[ -f "$tarball" ]] || fail "expected tarball paperfolk-$version.tgz was not packed"

cd "$tmp/app"
npm init --yes >/dev/null
npm install --no-audit --no-fund "$tarball"
mkdir newcomer
cd newcomer

# From here on npx must use the installed tarball, never the registry.
export npm_config_offline=true

installed="$(npx paperfolk --version)"
echo "$installed"
[[ "${installed%% *}" == "$version" ]] || fail "expected version $version, got $installed"

echo '$ npx paperfolk init'
npx paperfolk init | tee "$tmp/init.out"

mapfile -t seals < <(grep '^  npx paperfolk seal ' "$tmp/init.out" || true)
[[ ${#seals[@]} -eq 2 ]] || fail "expected 2 'npx paperfolk seal' lines from init, got ${#seals[@]}"
[[ "${seals[0]}" == *" --dry-run "* ]] || fail "the first seal command is not the dry run"
[[ "${seals[1]}" != *"--dry-run"* ]] || fail "the second seal command is a dry run"

seal="paperfolk-rehearsal/seal.json"
[[ ! -e "$seal" ]] || fail "$seal exists before sealing"

echo "\$ ${seals[0]#  }"
bash -c "${seals[0]}"
[[ ! -e "$seal" ]] || fail "the dry run wrote $seal"
echo "dry run: exit 0; no seal.json"

echo "\$ ${seals[1]#  }"
bash -c "${seals[1]}"
[[ -f "$seal" ]] || fail "sealing did not write $seal"

echo "seal: exit 0; wrote seal.json"
echo "smoke: ok ($version)"
