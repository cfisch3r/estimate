---
name: review
description: Audit the repo's documentation across three angles — consistency (docs vs. implementation: accuracy against shipped code and plugin files, and cross-references), quality (the plugin's own Definition of Good), and completeness (dropped content on structural edits, diff mode only) — fanned out to parallel agents and merged before relay. Reviews docs implicated by the current diff by default; `all` for a full audit, or pass a path. Read-only — reports severity-ranked findings, applies nothing.
argument-hint: "[all | <path>]"
---

Run a documentation quality review by delegating to three reviewer agents in parallel,
then merging and deduplicating their findings. This is a read-only audit — it reports
findings and does not edit docs.

## Resolve the scope from `$ARGUMENTS`

- **empty** → **diff mode** (default). Gather the diff and hand it to the agents:
  - If the branch is not `main` and has commits ahead of it, use `git diff main...HEAD`
    plus `git diff` for uncommitted changes.
  - Otherwise use `git diff HEAD` (uncommitted working-tree changes).
  - If the diff is empty, tell the user there's nothing to review and stop.
- **`all`** → **full-audit mode**. The agents review every file in `docs/`, plus
  `README.md`, `AGENTS.md` and each plugin under `.claude/skills/`.
- **anything else** → treat it as a **path** (file or directory). Confirm it exists; the
  agents review only that.

## Pick the applicable agents for this scope

| Angle | Diff | All | Path |
|---|---|---|---|
| `product-documentation:consistency-reviewer` | ✓ | ✓ | ✓ |
| `product-documentation:quality-reviewer` | ✓ | ✓ | ✓ |
| `product-documentation:completeness-reviewer` | ✓ | — | — |

The Completeness angle only runs in diff mode — there's no old-vs-new baseline to
inventory against in a full audit or a bare path, so don't spawn it for those scopes.

## Delegate

Spawn the applicable agents from the table above, **in parallel** (one message, multiple
Agent calls). If any expected agent type does not exist, the `product-documentation` plugin is not
loaded (an untrusted folder, a session started before the checkout): stop and say so
instead of reviewing without it — don't silently fall back to fewer agents.

Give each agent the same inputs, computed once here and passed to all three — never
re-delegate a `git diff` choice to an individual agent, since independent invocations
could silently see different diffs if the working tree changes between them:

- the resolved scope (diff / all / path),
- for diff mode, the diff text itself (already gathered above),
- a reminder that its rubric for *what makes a doc good* is this plugin's own
  `.claude/skills/product-documentation/references/definition-of-good.md` (the Quality and
  Completeness angles' concern), while `AGENTS.md`/`docs/README.md` are read only for
  where a doc belongs, never as a quality standard (the Consistency angle's concern, which
  does read repo docs, but as ground truth about this repo's own code/doc state — not as
  a style rubric),
- a reminder that it must not use `gh`.

## Merge and deduplicate

Once all spawned agents report back, merge their findings yourself — don't relay three
separate lists:

- If two agents report a finding at the same `file:line` describing the same underlying
  problem (e.g. Consistency flags a stale cross-reference and Quality flags the same
  sentence as a hygiene violation), collapse them into one finding, keeping whichever
  wording is more specific.
- Everything else passes through unchanged.
- Re-sort the merged set most-severe first.

## Relay

Present the merged findings in three groups, each most-severe first, with the combined
severity count:

1. **In scope** — introduced by this change: an agent marked it **introduced**, it comes
   from the Completeness angle, or a code change in the diff made the doc stale. These are
   the ones to fix on this branch, once the user confirms.
2. **Pre-existing** — marked **pre-existing**: already there before the change, in a doc
   the change only touched. Legacy, not blocking. Where several share a cause (issue
   numbers across a file, say), propose one cleanup issue for them.
3. **Ideas** — a finding that proposes an improvement rather than naming something wrong.

With `all` or a path, everything is pre-existing: relay groups 2 and 3 only. Leave a group
out when it is empty. Beyond the merge above and sorting each finding into a group (deciding
whether a finding is an idea, and whether a code change made a doc stale), pass the agents'
findings on unchanged: no rewording, re-ranking or dropping.

Apply nothing yet. End with the questions the groups call for, and act on the answers as a
normal follow-up:

- With in-scope findings: whether to fix them all now, as one question ("Fix all in-scope?").
- With entries in group 2 or 3: where to track them: a GitHub issue, or, for a finding about a
  plugin under `.claude/skills/`, that plugin's `BACKLOG.md`. Create no issue before the user
  answers.
