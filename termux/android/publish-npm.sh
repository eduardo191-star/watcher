#!/usr/bin/env bash
# Publish the Android/Bionic @parcel/watcher packages to the eduardo191labs
# npm org.
#
# The tarballs keep upstream names because index.js resolves them by name:
#   @parcel/watcher                 (top-level, has optionalDependencies)
#   watcher-android-<arch>          (the addon, unscoped since @parcel cannot
#                                    be published to from this fork)
#
# npm cannot publish into a scope the account does not own, so each tarball is
# repacked under the org scope:
#   @parcel/watcher        -> @eduardo191labs/watcher
#   watcher-android-arm64  -> @eduardo191labs/watcher-android-arm64
#
# The top-level name is `watcher`, not `parcel-watcher`: npm rejects names that
# are too close to an existing package (the registry accepted the publish but
# never served it), so a distinct name is required.
#
# index.js already tries the upstream specifier first and this fork's name
# second, so both resolution paths keep working.
#
# Requires NODE_AUTH_TOKEN (the org token) in the environment.

set -euo pipefail

ROOT="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../.." && pwd)"
SRC="$ROOT/artifacts"
STAGE="$ROOT/artifacts/npm"
REGISTRY="${NPM_REGISTRY:-https://registry.npmjs.org/}"

: "${NODE_AUTH_TOKEN:?NODE_AUTH_TOKEN is required to publish}"
test -d "$SRC" || { echo "error: $SRC missing; build the artifacts first" >&2; exit 1; }

rm -rf "$STAGE"
mkdir -p "$STAGE"

shopt -s nullglob

for tgz in "$SRC"/*.tgz; do
  name="$(tar xzOf "$tgz" package/package.json | python3 -c 'import json,sys;print(json.load(sys.stdin)["name"])')"
  case "$name" in
    @parcel/watcher) target="@eduardo191labs/watcher" ;;
    watcher-android-*) target="@eduardo191labs/$name" ;;
    *) echo "skip $name (not a watcher package this fork owns)"; continue ;;
  esac

  work="$STAGE/work-$(basename "$tgz" .tgz)"
  rm -rf "$work"
  mkdir -p "$work"
  tar xzf "$tgz" -C "$work"

  python3 - "$work/package/package.json" "$target" <<'PY'
import json, sys
path, target = sys.argv[1], sys.argv[2]
pkg = json.load(open(path))
pkg["name"] = target
for field in ("dependencies", "optionalDependencies", "peerDependencies", "devDependencies"):
    deps = pkg.get(field)
    if not isinstance(deps, dict):
        continue
    for key in list(deps):
        if key == "@parcel/watcher":
            deps["@eduardo191labs/watcher"] = deps.pop(key)
        elif key.startswith("watcher-android-") or key.startswith("@parcel/watcher-android-"):
            suffix = key.split("/")[-1].replace("watcher-android-", "")
            deps[f"@eduardo191labs/watcher-android-{suffix}"] = deps.pop(key)
pkg["publishConfig"] = {"access": "public"}
json.dump(pkg, open(path, "w"), indent=2)
print(f"  {pkg['name']} {pkg['version']}")
PY

  # npm rejects a version that already exists with E403, and re-running a
  # workflow for the same commit is routine here. Skip instead of failing.
  ver="$(python3 -c 'import json,sys;print(json.load(open(sys.argv[1]))["version"])' "$work/package/package.json")"
  if npm view "$target@$ver" version --registry "$REGISTRY" >/dev/null 2>&1; then
    echo "already published $target@$ver, skipping"
    continue
  fi

  out="$STAGE/$(basename "$tgz")"
  ( cd "$work/package" && npm pack --pack-destination "$STAGE" >/dev/null )
  packed="$(ls -t "$STAGE"/*.tgz | head -1)"
  [ "$packed" = "$out" ] || mv "$packed" "$out"

  echo "publishing $target@$ver"
  npm publish "$out" --registry "$REGISTRY" --access public
done

echo "→ published to $REGISTRY under @eduardo191labs"
