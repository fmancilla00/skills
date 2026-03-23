---
name: pr-description-writer
description: Analyzes the current Git branch, compares it against its most likely base branch, usually development, and generates a PR description draft in markdown using project-defined templates from references. Use when the user asks to create a PR description, summarize a branch for review, generate a PR draft from repository changes, or record meaningful technical context behind a feature, bugfix, refactor, dependency update, or documentation change. Saves the result in docs/previous-work/ and reviews existing docs in docs/ for relevant updates.
compatibility: Requires access to a git repository and permission to read and write files. Works best in environments with git available.
metadata:
  author: fmancilla00
  version: 1.0.0
  category: engineering-productivity
---

# PR Description Writer

## Purpose

This skill creates a PR description draft based on the real repository state.

It must:
1. Detect the current branch
2. Detect the most likely base branch, usually `development`
3. Analyze the implementation against that base branch
4. Classify the branch into the most appropriate PR category
5. Load the correct template from `references/pr-templates.md`
6. Write the PR draft into `docs/previous-work/`
7. Review existing documentation under `docs/`, excluding `docs/previous-work/`
8. Update documentation only when it adds durable, non-obvious value

## Required references

Before writing the PR description, consult:

- `references/pr-templates.md`
- `references/documentation-rules.md`

Use:
- `references/pr-templates.md` to choose the correct PR template for the dominant category
- `references/documentation-rules.md` to decide whether existing docs should be updated and how

## Non-negotiable rules

- Always analyze the real git diff against the most likely base branch.
- Assume the default base branch is `development` unless repository evidence strongly indicates another branch.
- Never invent screenshots, metrics, issue numbers, rollout details, business impact, or context not supported by the repository or the user's input.
- Always save the generated PR draft as a markdown file in `docs/previous-work/`, unless the user explicitly asks for chat-only output.
- Do not define PR structure in this file. The structure must come from the selected template in `references/pr-templates.md`.
- Always inspect `docs/`, excluding `docs/previous-work/`, before finishing.
- Prefer updating existing docs over creating new docs.
- Do not generate documentation spam.
- Do not add documentation for trivial changes or things already obvious from the code.
- Match the language and tone already used in the repository documentation unless the user asks otherwise.
- If key context is missing and cannot be inferred from the repository, ask at most 3 concise clarifying questions.

## Workflow

### Step 1: Detect repository context

Inspect:
- current branch
- local and remote branches
- changed files
- recent commits on the branch
- existing files under `docs/`
- existing files under `docs/previous-work/`

Use repository evidence first, not assumptions.

### Step 2: Identify the base branch

Use this strategy in order:

1. Detect the current branch.
2. Prefer `development` as the base branch when it exists and is a plausible ancestor.
3. If `development` does not exist or is clearly not correct, check:
   - `origin/development`
   - `main`
   - `origin/main`
   - `develop`
   - `origin/develop`
4. Compare merge-bases and choose the most plausible long-lived branch.
5. If ambiguity remains, ask the user before writing the final file.

Useful commands:
```bash
git branch --show-current
git branch --format='%(refname:short)'
git branch -r --format='%(refname:short)'
git merge-base HEAD development
git merge-base HEAD origin/development
git merge-base HEAD main
git merge-base HEAD origin/main
git log --oneline --decorate --graph --max-count=30
```

### Step 3: Analyze the implementation

Review the diff from the base branch to the current branch.

At minimum, identify:
- what changed
- likely intent of the change
- technical approach
- risky or tricky areas
- tests added or updated
- config, dependency, migration, or operational implications
- documentation implications

Useful commands:
```bash
git diff --stat BASE...HEAD
git diff --name-status BASE...HEAD
git log --oneline BASE..HEAD
git diff BASE...HEAD
```

### Step 4: Classify the PR

Choose the dominant category of the branch, such as:
- `feature`
- `bug-fix`
- `refactor`
- `dependency-update`
- `documentation-update`

Then load the corresponding template from `references/pr-templates.md`.

If the branch contains mixed changes, choose the dominant category and mention relevant secondary aspects inside the selected template.

### Step 5: Draft the PR description

Generate the PR description using the selected template from `references/pr-templates.md`.

Rules:
- Ground the text in the actual diff and commit history
- Summarize intent and reviewer-relevant context, not just file changes
- Keep it concise and easy to review
- Do not fake certainty
- If some information cannot be inferred honestly, omit it or mark it as pending confirmation

### Step 6: Save the file

Always save the result under:
- `docs/previous-work/`

File naming rules:
- derive the name from the branch or implementation goal
- replace slashes with dashes
- use kebab-case
- end with `-pr.md`

Examples:
- `docs/previous-work/feature-checkout-multiple-addresses-pr.md`
- `docs/previous-work/fix-discount-validation-pr.md`
- `docs/previous-work/refactor-payment-service-pr.md`

If the branch name is noisy, simplify it while preserving meaning.
If the file already exists, append a short differentiator.

### Step 7: Review existing docs

Inspect `docs/`, excluding `docs/previous-work/`.

Use `references/documentation-rules.md` to decide:
- whether docs should be updated
- which existing doc is the best place
- whether a new doc is justified

Prioritize documentation review when the branch may affect:
- architecture
- technical decisions
- business rules
- integrations
- migrations
- operational caveats
- invariants
- ordering constraints
- failure modes
- tricky design or implementation behavior

### Step 8: Update docs only if justified

If documentation changes are warranted:
- prefer editing an existing relevant document
- create a new doc only if no suitable document exists
- write only durable, high-signal information
- capture the why, not just the what

If documentation changes are not warranted:
- state that clearly in the PR draft according to the selected template

## Output requirements

At the end:
1. Write the PR description file in `docs/previous-work/`
2. Update existing docs under `docs/` only if justified
3. Report:
   - current branch
   - detected base branch
   - selected PR category
   - selected template reference
   - output file path
   - reviewed docs
   - updated docs, if any
   - open questions, if any

## Quality bar

A good result:
- reduces reviewer context-switching cost
- explains what changed, why, and what deserves review attention
- creates a durable historical record
- keeps documentation meaningful and non-redundant
- is grounded in actual code and repository history
