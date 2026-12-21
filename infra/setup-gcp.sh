#!/usr/bin/env bash
# One-time Google Cloud setup so GitHub Actions can publish to Firebase Hosting
# WITHOUT any stored key or token (Workload Identity Federation).
#
# What it creates in the Firebase / Google Cloud project:
#   - a second Hosting site for previews
#   - a deploy-only service account (it can publish Hosting and nothing else)
#   - a trust rule: only GitHub Actions runs from ONE repository, on its main or
#     preview branch, may act as that service account
#
# Nothing in this file is secret. It is safe to re-run: it skips what exists.
#
# Usage, in Google Cloud Shell signed in as the project owner:
#   GITHUB_REPO=owner/name GITHUB_REPO_ID=123456789 bash infra/setup-gcp.sh
set -euo pipefail

PROJECT_ID="${PROJECT_ID:-key-west-kringle}"
PREVIEW_SITE="${PREVIEW_SITE:-key-west-kringle-preview}"
GITHUB_REPO="${GITHUB_REPO:?set GITHUB_REPO=owner/name}"
GITHUB_REPO_ID="${GITHUB_REPO_ID:?set GITHUB_REPO_ID to the numeric id of the repository}"

POOL_ID="github"
PROVIDER_ID="github-actions"
SA_ID="github-deploy"
SA_EMAIL="${SA_ID}@${PROJECT_ID}.iam.gserviceaccount.com"

say() { printf '\n==> %s\n' "$*"; }

say "Project: ${PROJECT_ID}"
PROJECT_NUMBER="$(gcloud projects describe "$PROJECT_ID" --format='value(projectNumber)')"
echo "project number ${PROJECT_NUMBER}"

say "Turning on the Google APIs that keyless sign-in needs (free, no billing)"
gcloud services enable \
  iam.googleapis.com iamcredentials.googleapis.com sts.googleapis.com firebasehosting.googleapis.com \
  --project "$PROJECT_ID"

say "Preview site: ${PREVIEW_SITE}"
if firebase hosting:sites:get "$PREVIEW_SITE" --project "$PROJECT_ID" >/dev/null 2>&1; then
  echo "already exists"
else
  firebase hosting:sites:create "$PREVIEW_SITE" --project "$PROJECT_ID" --non-interactive
fi

say "Deploy-only service account: ${SA_EMAIL}"
if gcloud iam service-accounts describe "$SA_EMAIL" --project "$PROJECT_ID" >/dev/null 2>&1; then
  echo "already exists"
else
  gcloud iam service-accounts create "$SA_ID" \
    --display-name "GitHub Actions: Firebase Hosting deploys" \
    --description "Publishes the game to Firebase Hosting from GitHub Actions. No keys; used only through workload identity federation." \
    --project "$PROJECT_ID"
  # New service accounts take a few seconds to become visible to IAM.
  for _ in 1 2 3 4 5 6; do
    gcloud iam service-accounts describe "$SA_EMAIL" --project "$PROJECT_ID" >/dev/null 2>&1 && break
    sleep 5
  done
  sleep 10
fi

say "Permissions: Hosting deploys only"
for role in roles/firebasehosting.admin roles/serviceusage.serviceUsageConsumer; do
  gcloud projects add-iam-policy-binding "$PROJECT_ID" \
    --member "serviceAccount:${SA_EMAIL}" --role "$role" --condition=None --quiet >/dev/null
  echo "granted ${role}"
done

say "Identity pool for GitHub Actions"
if gcloud iam workload-identity-pools describe "$POOL_ID" --location global --project "$PROJECT_ID" >/dev/null 2>&1; then
  echo "already exists"
else
  gcloud iam workload-identity-pools create "$POOL_ID" \
    --location global --display-name "GitHub Actions" --project "$PROJECT_ID"
fi

# Only this exact repository (matched by its permanent numeric id as well as its
# name), and only runs on the main or preview branch, are accepted.
CONDITION="assertion.repository_id == '${GITHUB_REPO_ID}' && assertion.repository == '${GITHUB_REPO}' && (assertion.ref == 'refs/heads/main' || assertion.ref == 'refs/heads/preview')"
MAPPING="google.subject=assertion.sub,attribute.repository=assertion.repository,attribute.repository_id=assertion.repository_id,attribute.ref=assertion.ref"

say "Trust rule for ${GITHUB_REPO} (id ${GITHUB_REPO_ID})"
if gcloud iam workload-identity-pools providers describe "$PROVIDER_ID" \
     --location global --workload-identity-pool "$POOL_ID" --project "$PROJECT_ID" >/dev/null 2>&1; then
  gcloud iam workload-identity-pools providers update-oidc "$PROVIDER_ID" \
    --location global --workload-identity-pool "$POOL_ID" --project "$PROJECT_ID" \
    --attribute-mapping "$MAPPING" --attribute-condition "$CONDITION"
else
  gcloud iam workload-identity-pools providers create-oidc "$PROVIDER_ID" \
    --location global --workload-identity-pool "$POOL_ID" --project "$PROJECT_ID" \
    --display-name "GitHub Actions" \
    --issuer-uri "https://token.actions.githubusercontent.com" \
    --attribute-mapping "$MAPPING" --attribute-condition "$CONDITION"
fi

say "Letting that repository act as the deploy service account"
gcloud iam service-accounts add-iam-policy-binding "$SA_EMAIL" --project "$PROJECT_ID" \
  --role roles/iam.workloadIdentityUser \
  --member "principalSet://iam.googleapis.com/projects/${PROJECT_NUMBER}/locations/global/workloadIdentityPools/${POOL_ID}/attribute.repository_id/${GITHUB_REPO_ID}" \
  --quiet >/dev/null
echo "bound"

say "Done. These two identifiers go in .github/workflows/deploy.yml (they are not secrets):"
echo "workload_identity_provider: projects/${PROJECT_NUMBER}/locations/global/workloadIdentityPools/${POOL_ID}/providers/${PROVIDER_ID}"
echo "service_account: ${SA_EMAIL}"
