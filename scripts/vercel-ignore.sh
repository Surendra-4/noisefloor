#!/bin/bash
# Vercel's Ignored Build Step (vercel.json "ignoreCommand"): exit 1 builds, exit 0 skips the build.
#
# The build command runs the database migrations, so a build must only ever see its own database.
# Two kinds of deployment build:
# - production (the `main` branch), against the production database;
# - the `staging` branch, a preview deployment whose variables are scoped to that branch in Vercel
#   and point at the staging database (DEPLOY.md, "Staging").
# Every other preview is skipped. The Preview environment holds no production variables, so even a
# mistake here cannot run migrations against production.
#
# This lives in a script, as Vercel's docs show, because an inline `[ "$VERCEL_ENV" != production ]`
# skipped the production build too: the variable was not expanded there.
if [ "$VERCEL_ENV" = "production" ]; then
  exit 1
fi
if [ "$VERCEL_ENV" = "preview" ] && [ "$VERCEL_GIT_COMMIT_REF" = "staging" ]; then
  exit 1
fi
exit 0
