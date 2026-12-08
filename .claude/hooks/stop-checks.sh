#!/bin/sh
# Stop hook: once per turn, project-wide. Runs lint (oxlint, including the
# jsx-a11y plugin), the issue-number check on comments, typecheck, the architecture scan (Steiger for the UI, dependency-cruiser for the layers),
# the specs/ decoupling rule (dependency-cruiser, ADR-010), dead-code
# detection (knip), and the full test suite with the `src/domain`
# coverage threshold — in parallel, since none depends on another's output.
# Blocks the Stop (forcing another turn) on failure so Claude fixes issues
# before handing back to the user, rather than only finding out at PR/CI
# time. See docs/technical/adr/004-feature-sliced-design-architecture.md, docs/technical/adr/009-architecture-style-fsd-vs-hexagonal-core.md and
# docs/technical/adr/008-accessibility-testing-strategy.md.
#
# To stay cheap and quiet it:
# - skips every check when the working tree (tracked and untracked files) is
#   exactly the one of the last green run, e.g. on a discussion-only turn;
# - runs only lint and knip when everything changed since the last green run is
#   under docs/ or a Markdown file (so not site/ code, nor the PR review
#   catalogue, whose data block tests parse);
# - writes coverage to its own temporary directory, so two sessions running at
#   once don't delete each other's coverage/.tmp;
# - blocks at most once per stop chain (`stop_hook_active`): if the retry still
#   fails, it tells the user instead of blocking again, so an intentional red
#   state can't loop;
# - reports "tests not completed" when it is terminated (e.g. by the hook
#   timeout) instead of dying silently.
set -u

input=$(cat)
stop_hook_active=$(printf '%s' "$input" | jq -r '.stop_hook_active // false' 2>/dev/null || echo false)

root="${CLAUDE_PROJECT_DIR:-$PWD}"
cd "$root" || exit 0

tmpdir=$(mktemp -d)
trap 'rm -rf "$tmpdir"' EXIT

pids=""

# Kill a process and all its descendants (pnpm -> node -> workers).
kill_tree() {
  for child in $(pgrep -P "$1" 2>/dev/null); do
    kill_tree "$child"
  done
  kill -TERM "$1" 2>/dev/null
}

on_term() {
  trap - TERM INT
  # The shell's "Terminated: 15" job notices would surface as a hook error.
  exec 2>/dev/null
  for pid in $pids; do
    kill_tree "$pid"
  done
  printf '{"systemMessage":%s}\n' \
    "$(printf '%s' "stop-checks: tests not completed — the hook was terminated (timeout or interrupt) before the checks finished. Run them by hand before considering the change complete." | jq -Rs .)"
  exit 0
}
trap on_term TERM INT

# The state of the working tree as a git tree id: the index plus every
# tracked and untracked (not ignored) file, staged into a throwaway copy of
# the index so the real one is never touched. The same content gives the same
# id, whether or not it has been committed since.
state_file=$(git rev-parse --git-path stop-checks.last 2>/dev/null)
index_file=$(git rev-parse --git-path index 2>/dev/null)
tree=""
if [ -n "$index_file" ]; then
  cp "$index_file" "$tmpdir/index" 2>/dev/null || :
  if GIT_INDEX_FILE="$tmpdir/index" git add -A >/dev/null 2>&1; then
    tree=$(GIT_INDEX_FILE="$tmpdir/index" git write-tree 2>/dev/null || :)
  fi
fi
last_green=""
[ -n "$state_file" ] && [ -f "$state_file" ] && last_green=$(cat "$state_file")

if [ -n "$tree" ] && [ "$tree" = "$last_green" ]; then
  echo '{}'
  exit 0
fi

# Docs-only: every path changed since the last green run is documentation.
docs_only=false
if [ -n "$tree" ] && [ -n "$last_green" ]; then
  changed=$(git diff-tree -r --name-only "$last_green" "$tree" 2>/dev/null || :)
  if [ -n "$changed" ]; then
    docs_only=true
    for path in $changed; do
      case "$path" in
        # The catalogue's data block is parsed by pnpm review:floor and its tests.
        docs/technical/pr-review-catalogue.md) docs_only=false; break ;;
        docs/*|*.md) ;;
        *) docs_only=false; break ;;
      esac
    done
  fi
fi

# pnpm re-runs a full install (including the `prepare` script, which writes
# .git/config) before any script when package.json has changed — e.g. after a
# version bump. Five checks starting at once would each do that and race on
# .git/config's lock, failing with "could not lock config file". Install once,
# serially, so the parallel checks below find node_modules already current. A
# failure here is deliberately ignored: the checks will surface the real error.
# Run in the background so a TERM interrupts the wait instead of the install.
pnpm install --frozen-lockfile >/dev/null 2>&1 &
pids="$!"
wait "$!" || true

run_check() {
  label="$1"
  slug="$2"
  shift 2
  if "$@" >"$tmpdir/$slug.log" 2>&1; then
    rm -f "$tmpdir/$slug.log"
  else
    echo "$label" >"$tmpdir/$slug.failed"
  fi
}

start_check() {
  run_check "$@" &
  pids="$pids $!"
}

if [ "$docs_only" = true ]; then
  slugs="lint deadcode"
  start_check "lint (oxlint)" lint pnpm lint
  start_check "dead code (knip)" deadcode pnpm deadcode
else
  slugs="lint issue-refs typecheck arch arch-specs deadcode test"
  start_check "lint (oxlint)" lint pnpm lint
  start_check "issue numbers in comments" issue-refs pnpm comments:no-issue-refs
  start_check "typecheck (tsc -b)" typecheck pnpm typecheck
  start_check "architecture boundaries (steiger, dependency-cruiser)" arch pnpm arch
  start_check "specs/ decoupling (dependency-cruiser, ADR-010)" arch-specs pnpm arch:specs
  start_check "dead code (knip)" deadcode pnpm deadcode
  start_check "tests + coverage" test pnpm test:coverage --coverage.reportsDirectory="$tmpdir/coverage"
fi
wait

fail=""
failed_labels=""
for slug in $slugs; do
  if [ -f "$tmpdir/$slug.failed" ]; then
    label=$(cat "$tmpdir/$slug.failed")
    failed_labels="${failed_labels}${failed_labels:+, }$label"
    fail="${fail}## $label failed
$(tail -c 4000 "$tmpdir/$slug.log")

"
  fi
done

if [ -z "$fail" ]; then
  [ -n "$tree" ] && [ -n "$state_file" ] && printf '%s\n' "$tree" >"$state_file"
  echo '{}'
elif [ "$stop_hook_active" = true ]; then
  printf '{"systemMessage":%s}\n' \
    "$(printf '%s' "stop-checks still failing after one retry, not blocking again: $failed_labels" | jq -Rs .)"
else
  printf '{"decision":"block","reason":%s}\n' "$(printf '%s' "$fail" | jq -Rs .)"
fi
