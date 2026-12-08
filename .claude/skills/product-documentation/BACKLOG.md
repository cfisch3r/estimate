# Product documentation backlog

Ideas and known problems for the product-documentation plugin that are not planned yet. To pick one up, open a GitHub issue or a branch for it, and remove the entry here.

## Who reads the Definition of Good

`references/definition-of-good.md` says every reviewer reads it as their shared rubric: in its opening paragraph, and again in §8, "Shared literally across the Consistency, Quality, and Completeness reviewers". But `agents/consistency-reviewer.md` tells that agent not to read the rubric, and the review skill calls it "the Quality and Completeness angles' concern". Both places in the rubric should name only the Quality and Completeness reviewers and the `authoring` skill.

## Rationale moved out of code comments

The completeness reviewer's **Path** trigger (`agents/completeness-reviewer.md`, "Trigger") covers only docs and plugin Markdown. A change that shortens code comments to a pointer into the docs drops its clauses on the code side, which no trigger covers. The reviewer checks such a change only when asked explicitly. Add a trigger for a source-comment hunk that removes prose and adds a pointer to a doc, and inventory the removed clauses against the doc it points to.
