#!/usr/bin/env bash
# CI-GUARD-01: exact owner-approved DENT R3.4 / MED R4 / BOU-01 R8 / BOU-02 R2 / BOU-03 R2 tree entries; no directory exemptions.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
baseline="${1:?historical checkpoint required}"
target="${2:-HEAD}"
case "$baseline" in
  c2b58d600cc03eeea46d1b93cb25d0422218be9d|ce310288c57ab2201db6fb9992cc7ba019d0bc37) ;;
  *) echo "Unknown historical checkpoint" >&2; exit 2 ;;
esac
paths=(
  apps/web/src/app/studio/studio-client.tsx
  apps/web/src/app/studio/studio-dental-models.ts
  apps/web/src/app/studio/studio-dental.css
  apps/web/src/app/studio/studio-dental.tsx
  apps/web/src/app/studio/studio-medical-models.ts
  apps/web/src/app/studio/studio-medical.tsx
  apps/web/src/app/studio/studio-bakery-models.ts
  apps/web/src/app/studio/studio-bakery.css
  apps/web/src/app/studio/studio-bakery.tsx
  apps/web/src/app/studio/studio-bakery-signature.ts
  apps/web/public/visuals/studio/bou-common-scene.webp
  apps/web/public/visuals/studio/bou-catalogue-hd.webp
  apps/web/src/app/studio/studio-bakery-patisserie.tsx
  apps/web/public/visuals/studio/bou03-patisserie-neutral.webp
)
blobs=(
  8564bce24f763e275771ee70d91444a9a6921be0
  d054942746800811601c3af26c907daec6452958
  a257b9d74c6cf331ac114423da23225e1dbb47e9
  4e66c74f5ab1e22735bb6dc98db959ec16b8f662
  2546d5253d2e73b5717ea74243f2f06fe7a83857
  af7ad44a7bf77d602b732b82935a1adb1c7bb684
  138aa3da6426409b56af32ae8903fb2214af41e1
  c9c7fabd1b4a6390db5d6c1462b6c46c6a6346ef
  27b5e8a762a327f9fd90691650a810b8fdaa4255
  caaf06d4c1de834a6b3c0f41d588ec5dea3d5643
  2dd02229590f04fc2ce6fbb01175764b85175aff
  7cf8e32f06474946c494da33814d61f264f8668f
  70ed5ed644a8c9ba82024074e28f9fb1ae2132e2
  97193a9b7d90af7c7b0d887a1ed2fe7ff3798c5f
)
protected=(apps/api/src/app.module.ts apps/api/src/main.ts apps/web/src/app vercel.json apps/api/vercel.json apps/web/vercel.json)
verify() {
  local candidate="$1" i actual expected path rc
  local -a exclusions=()
  # Compare the entire original protected scope, except exact literal paths; every exception is pinned below.
  for path in "${paths[@]}"; do exclusions+=(":(exclude,literal)$path"); done
  if git diff --quiet --no-renames --no-ext-diff --no-textconv --ignore-submodules=none "$baseline" "$candidate" -- "${protected[@]}" "${exclusions[@]}"; then :; else
    rc=$?; echo "Historical protected scope differs (status $rc)" >&2; return "$rc"
  fi
  # Each excluded path must match the exact regular-file mode, object type and blob.
  for i in "${!paths[@]}"; do
    actual="$(git ls-tree "$candidate" -- "${paths[i]}")" || return 2
    expected="$(printf '100644 blob %s\t%s' "${blobs[i]}" "${paths[i]}")"
    if [[ "$actual" != "$expected" ]]; then echo "Unapproved tree entry: ${paths[i]}" >&2; return 1; fi
  done
  return 0
}
verify "$target"
echo "CI-GUARD-01 PASS: $baseline -> $target"
if [[ "${3:-}" == "--self-test" ]]; then
  # Build synthetic tree variants in an isolated temporary index, never the real index/worktree.
  temp="$(mktemp -d)"
  trap 'rm -rf -- "$temp"' EXIT
  export GIT_INDEX_FILE="$temp/index"
  reset_index() { git read-tree "$target"; }
  reject() {
    local label="$1" candidate rc
    candidate="$(git write-tree)"
    if verify "$candidate"; then echo "NEGATIVE FAILED: $label accepted" >&2; exit 1; else
      rc=$?; [[ "$rc" == 1 ]] || { echo "Unexpected guard error: $rc" >&2; exit 1; }
    fi
    echo "NEGATIVE PASS: $label rejected"
  }
  for i in "${!paths[@]}"; do
    reset_index; git update-index --add --cacheinfo "100644,${blobs[(i+1)%${#blobs[@]}]},${paths[i]}"; reject "changed blob ${paths[i]}"
    reset_index; git update-index --force-remove -- "${paths[i]}"; reject "deleted ${paths[i]}"
    reset_index; git update-index --add --cacheinfo "100755,${blobs[i]},${paths[i]}"; reject "changed mode ${paths[i]}"
    reset_index; git update-index --add --cacheinfo "120000,${blobs[i]},${paths[i]}"; reject "symlink substitution ${paths[i]}"
  done
  reset_index; git update-index --add --cacheinfo "100644,deabc9c01c2f0d7f90e34401060de2ae9615d72b,${paths[0]}"; reject "rollback to superseded DENT-only Studio client"
  reset_index; git update-index --add --cacheinfo "100644,2556f408f62e668055400e774af0f34e7bd0a135,${paths[0]}"; reject "rollback to superseded MED Studio client"
  reset_index; git update-index --add --cacheinfo "100644,ddf4ce938926884d39dac522b24092d9dad35f0c,apps/web/src/app/studio/studio-client.tsx"; reject "rollback to BOU-01 R8 Studio client"
  reset_index; git update-index --add --cacheinfo "100644,e3964ad682a8878e7749581c249b851a999059a2,apps/web/src/app/studio/studio-bakery-models.ts"; reject "rollback to BOU-01 R8 bakery models"
  reset_index; git update-index --add --cacheinfo "100644,c79838876b09bf9b64523ce3a2e8651e9ea7c14a,apps/web/src/app/studio/studio-bakery.tsx"; reject "rollback to BOU-01 R8 bakery renderer"
  reset_index; git update-index --add --cacheinfo "100644,78f418585f7bd016976bde100b12fa42d924679e,apps/web/src/app/studio/studio-bakery-signature.ts"; reject "rollback to BOU-02 R1 signature"
  reset_index; git update-index --add --cacheinfo "100644,268c47c44156e143965207e25116190c8483914c,apps/web/src/app/studio/studio-client.tsx"; reject "rollback to BOU-02 R2 studio-client.tsx"
  reset_index; git update-index --add --cacheinfo "100644,b5b8b6f8f3dca249d40407da932ebef001ccc2ac,apps/web/src/app/studio/studio-bakery-models.ts"; reject "rollback to BOU-02 R2 studio-bakery-models.ts"
  reset_index; git update-index --add --cacheinfo "100644,e3aee7577c5fa45a8b0058f0fed4857122db92f1,apps/web/src/app/studio/studio-bakery.tsx"; reject "rollback to BOU-02 R2 studio-bakery.tsx"
  reset_index; git update-index --add --cacheinfo "100644,b6c0c752479a114bd37455a7889ae553fc8fcc7c,apps/web/src/app/studio/studio-bakery-patisserie.tsx"; reject "rollback to BOU-03 V1 patisserie"
  for path in apps/web/src/app/studio/ci-guard-unapproved.ts apps/web/src/app/ci-guard-unapproved.ts apps/api/src/app.module.ts apps/api/src/main.ts vercel.json apps/api/vercel.json apps/web/vercel.json; do
    reset_index; git update-index --add --cacheinfo "100644,${blobs[0]},$path"; reject "unapproved path $path"
  done
  echo "CI-GUARD-01 NEGATIVE 73/73 PASS"
elif [[ -n "${3:-}" ]]; then echo "Unknown option" >&2; exit 2; fi
