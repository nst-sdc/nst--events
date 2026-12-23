#!/usr/bin/env bash
# Render only. The migration job runs separately through deploy-migration.sh.
set -euo pipefail
cd "$(dirname "$0")/.."
if [[ $# != 2 || ! $1 =~ ^(staging|production)$ || ! $2 =~ ^[a-f0-9]{40}$ || $2 =~ ^0+$ ]]; then
  echo 'Expected staging or production and a full lowercase release commit SHA' >&2
  exit 2
fi
revision=$2
manifest=$(kubectl kustomize "infrastructure/kubernetes/go/overlays/$1")
for component in api worker; do
  ref="ghcr.io/nst-sdc/nst-go-$component"
  marker="$ref:commit-sha"
  if [[ $(grep -Fc "image: $marker" <<<"$manifest") != 1 ]]; then
    echo "Expected exactly one $component release image" >&2
    exit 1
  fi
  manifest=${manifest/"$marker"/"$ref:$revision"}
done
if grep -Eq ':(latest|commit-sha)($|[^A-Za-z0-9_.-])' <<<"$manifest"; then
  echo 'Unresolved release image' >&2
  exit 1
fi
printf '%s\n' "$manifest"
