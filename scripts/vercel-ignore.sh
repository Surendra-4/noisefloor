#!/bin/bash
# Vercel's Ignored Build Step (vercel.json "ignoreCommand"): exit 1 builds, exit 0 skips the build.
# Only production deployments build, because the build command runs the database migrations and a
# preview build would run them against the production database.
# This lives in a script, as Vercel's docs show, because an inline `[ "$VERCEL_ENV" != production ]`
# skipped the production build too: the variable was not expanded there.
if [ "$VERCEL_ENV" = "production" ]; then
  exit 1
fi
exit 0
