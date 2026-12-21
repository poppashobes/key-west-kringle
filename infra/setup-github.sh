#!/usr/bin/env bash
# One-time GitHub repository settings. Needs the GitHub CLI signed in as the
# repository owner. Nothing here is secret. Safe to re-run.
#
# Usage: GITHUB_REPO=owner/name bash infra/setup-github.sh
set -euo pipefail

GITHUB_REPO="${GITHUB_REPO:?set GITHUB_REPO=owner/name}"
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

echo "==> Repository settings"
# Merge commits only, so the long-lived preview branch never drifts from main.
# The preview branch must not be deleted after a merge.
gh repo edit "$GITHUB_REPO" \
  --description "Key West Kringle: a cozy Christmas idle rental tycoon for phones" \
  --homepage "https://key-west-kringle.web.app" \
  --enable-merge-commit=true --enable-squash-merge=false --enable-rebase-merge=false \
  --delete-branch-on-merge=false \
  --enable-wiki=false --enable-projects=false

apply_ruleset() {
  local file="$1" name id
  name="$(jq -r .name "$file")"
  id="$(gh api "repos/${GITHUB_REPO}/rulesets" --jq ".[] | select(.name == \"${name}\") | .id" | head -n1)"
  if [ -n "$id" ]; then
    gh api --method PUT "repos/${GITHUB_REPO}/rulesets/${id}" --input "$file" >/dev/null
    echo "updated ruleset: ${name}"
  else
    gh api --method POST "repos/${GITHUB_REPO}/rulesets" --input "$file" >/dev/null
    echo "created ruleset: ${name}"
  fi
}

echo "==> Branch rules"
apply_ruleset "${HERE}/rulesets/main.json"
apply_ruleset "${HERE}/rulesets/preview.json"
