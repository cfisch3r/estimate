#!/bin/sh
# PostToolUse on Bash: after `gh pr create` printed a pull request URL, run the floor script
# and show the minimum risk and the matched categories to the user as a harness message, so
# the report does not depend on what Claude writes. Never blocks; any failure stays silent.
set -eu

input=$(cat)
command=$(printf '%s' "$input" | jq -r '.tool_input.command // empty')

# The command itself must be `gh pr create`: at the start of a line or after ; & | (, not just
# mentioned in a heredoc or an echo.
printf '%s' "$command" | grep -qE '(^|[;&|(])[[:space:]]*gh pr create([[:space:]]|$)' ||
  { echo '{}'; exit 0; }

# Only after a successful create: its output holds the new pull request's URL.
printf '%s' "$input" | jq -r '.tool_response | if type == "object" then (.stdout // "") else tostring end' |
  grep -q '/pull/[0-9]' || { echo '{}'; exit 0; }

# -P: the real path, which the script's own `import.meta.filename` check compares against.
scripts=$(cd "$(dirname "$0")/../scripts" && pwd -P) || { echo '{}'; exit 0; }
root="${CLAUDE_PROJECT_DIR:-$PWD}"
cd "$root"
floor=$(node "$scripts/reviewFloor.ts" 2>/dev/null) || { echo '{}'; exit 0; }

# Each category names the files that matched it (the first three, then a count) and the diff
# checks that fired, so a reader sees why, e.g. "guardrail-weakened ← AGENTS.md".
message=$(printf '%s' "$floor" | jq -r '
  def listed: if length > 3 then (.[0:3] | join(", ")) + " (+\(length - 3) more)" else join(", ") end;
  def why:
    .name
    + (if (.files | length) > 0 then " ← " + (.files | listed) else "" end)
    + (if (.diffChecks | length) > 0 then " (diff check: " + (.diffChecks | join(", ")) + ")" else "" end);
  "Review floor of this pull request: \(.floor) — " +
  (if (.categories | length) > 0 then ([.categories[] | why] | join("; ")) else "no category matched" end) +
  ". Ask for /pr-review-guide to get the Review guide."') || { echo '{}'; exit 0; }

printf '{"systemMessage":%s,"hookSpecificOutput":{"hookEventName":"PostToolUse","additionalContext":%s}}' \
  "$(printf '%s' "$message" | jq -Rs .)" "$(printf '%s' "$message" | jq -Rs .)"
