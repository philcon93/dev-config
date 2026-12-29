# Templates

Copy these files into a consuming repo. They are not installed as a package.

## Pull request template

Copy `templates/pull_request_template.md` to `.github/pull_request_template.md`. That file is the canonical pull request template; this repo keeps the same contents in `.github/pull_request_template.md`. Edit the preview checklist so it matches that product's screens.

## Agent workflow

Copy `templates/agent-workflow.md` to `docs/agent-workflow.md`. Point `AGENTS.md` at that file. Adjust screenshot paths if the repo keeps its config somewhere other than the two locations the CLI reads.

## Commit authors

Add `commit-authors.json` at the repo root:

```json
{
  "allowedAuthorEmails": ["13529653+philcon93@users.noreply.github.com"]
}
```

## Hooks

In the consumer `package.json`:

```json
{
  "scripts": {
    "prepare": "guardrails install-hooks"
  }
}
```
