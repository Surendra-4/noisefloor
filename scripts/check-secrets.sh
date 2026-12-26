#!/bin/bash
# Fails when a tracked file holds something shaped like a real key, or when an .env file is tracked.
# CI runs it first (.github/workflows/ci.yml); run it by hand with `bash scripts/check-secrets.sh`.
# It names the file, the line and the kind of key, and never prints the match: CI logs are kept.
#
# The patterns ask for the length real keys have. The invented keys in the tests are shorter on
# purpose, so they need no exceptions; keep new ones short too.
set -uo pipefail
export LC_ALL=C # so that [A-Z] means upper case only, on macOS and Linux alike
cd "$(git rev-parse --show-toplevel)" || exit 2

# A key starts a word: this keeps "task-..." from reading as "sk-...".
start='(^|[^A-Za-z0-9_-])'
kinds=(
  "Google API key|${start}AIza[A-Za-z0-9_-]{35}"
  "OpenAI, Anthropic, OpenRouter or DeepSeek key|${start}sk-[A-Za-z0-9_-]{32,}"
  "Groq key|${start}gsk_[A-Za-z0-9]{40,}"
  "xAI key|${start}xai-[A-Za-z0-9]{40,}"
  "Resend key|${start}re_[A-Za-z0-9]{8,}_[A-Za-z0-9]{16,}"
  "GitHub token|${start}(gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{60,})"
  "JSON Web Token (Turso and Kilo tokens are these)|${start}eyJ[A-Za-z0-9_-]{10,}[.]eyJ[A-Za-z0-9_-]{10,}[.][A-Za-z0-9_-]{20,}"
  "private key|-----BEGIN [A-Z ]*PRIVATE KEY"
  "Slack webhook address|hooks[.]slack[.]com/services/T[A-Z0-9]{8,}/B[A-Z0-9]{8,}/[A-Za-z0-9]{20,}"
)

# Keys without a prefix of their own (Cloudflare, Mistral, Together, Vercel, Z.ai, and this project's
# ENCRYPTION_KEY, CRON_SECRET and BACKUP_PASSPHRASE) are only known by the name they are given to.
# `=` covers shell and .env files, `:` a workflow's `env:` block and JSON.
assignment="[A-Z0-9_]*_(KEY|TOKEN|SECRET|PASSPHRASE)[\"']?[[:space:]]*[=:][[:space:]]*[\"'\`]?([A-Za-z0-9+/_-]{24,})"

# Tells a random value from a placeholder such as "paste-the-other-base64-value": it has a digit, and is
# either 32 or more hex characters with a letter among them, or mixes upper and lower case.
looks_random() {
  [[ $1 =~ [0-9] ]] || return 1
  if [[ $1 =~ ^[0-9a-fA-F]{32,}$ && $1 =~ [a-fA-F] ]]; then return 0; fi
  [[ $1 =~ [A-Z] && $1 =~ [a-z] ]]
}

# Sets `found` to the lines that match, each as file:line:text. The text stays in this script.
search() {
  # -I skips binary files. Exit status 1 means no match, anything above it that the search itself failed.
  found=$(git grep -InE -e "$1")
  if [ $? -gt 1 ]; then
    echo "git grep failed while looking for: $2" >&2
    exit 2
  fi
}

failed=0
report() {
  echo "$1:$2 looks like a real secret: $3"
  failed=1
}

for entry in "${kinds[@]}"; do
  kind=${entry%%|*}
  search "${entry#*|}" "$kind"
  while IFS=: read -r file line _; do
    if [ -n "$file" ]; then report "$file" "$line" "$kind"; fi
  done <<< "$found"
done

kind="value given to a _KEY, _TOKEN, _SECRET or _PASSPHRASE name"
search "$assignment" "$kind"
while IFS=: read -r file line text; do
  # A line can hold several assignments: look at one, then at what follows it.
  while [[ $text =~ $assignment ]]; do
    match=${BASH_REMATCH[0]}
    if looks_random "${BASH_REMATCH[2]}"; then
      report "$file" "$line" "$kind"
      break
    fi
    text=${text#*"$match"}
  done
done <<< "$found"

env_files=$(git ls-files | grep -E '(^|/)\.env' | grep -vE '(^|/)\.env\.example$')
if [ -n "$env_files" ]; then
  echo "These environment files must not be tracked: $env_files"
  failed=1
fi

if [ "$failed" -ne 0 ]; then
  echo "If a value is real, replace it at the provider first: deleting the line does not undo a leak."
  exit 1
fi
echo "No secrets found in tracked files."
