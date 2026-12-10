#!/bin/sh
set -eu
cd "$(dirname "$0")/../.."
out=$(mktemp -d)
trap 'rm -rf "$out"' EXIT
# No dependencies or network: pure TS modules only.
tsc --strict --noUncheckedIndexedAccess --exactOptionalPropertyTypes --target ES2022 --module commonjs --outDir "$out" apps/web/src/lib/j03-discovery/taxonomy.ts apps/web/src/lib/j03-discovery/model-formats.ts apps/web/src/lib/j03-discovery/discovery-session.ts
A01_MODULE="$out/taxonomy.js" A02_MODULE="$out/model-formats.js" A03_MODULE="$out/discovery-session.js" node --test --test-reporter=tap lab-proof/lot2-a01/taxonomy.test.cjs lab-proof/lot2-a02/model-formats.test.cjs lab-proof/lot2-a03/session.test.cjs lab-proof/lot2-a04/a04-contracts.test.cjs
