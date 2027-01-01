# Manual Vercel previews

Use the shared workflow in a personal repository linked to one Vercel project. The repository owner ticks the checkbox in a pull request targeting main. The workflow resets it, requests the approved Git tree and updates one PR comment. A retry creates a fresh temporary branch. Closing the PR removes its preview branches.

## Setup

Save this as `.github/workflows/manual-preview.yml` after the corresponding release is available. Omit the `with` block for a project at the repository root.

```yaml
name: Manual preview

on:
  pull_request_target:
    branches: [main]
    types: [opened, edited, closed]

jobs:
  preview:
    permissions:
      contents: write
      statuses: read
      pull-requests: write
    uses: philcon93/dev-config/.github/workflows/manual-preview.yml@v0.1.6
    with:
      project-root: apps/web
```

Put this line in `.github/pull_request_template.md`. The workflow also adds it to new same-repository PRs that omit it.

```md
- [ ] Deploy latest commit to Vercel Preview
```

Merge this Git policy into the Vercel project root's `vercel.json`. Preserve other settings, including cron jobs. Reserve the `pv-<number>-<short SHA>` branch pattern for previews.

```json
{
  "$schema": "https://openapi.vercel.sh/vercel.json",
  "git": {
    "deploymentEnabled": {
      "**": false,
      "main": true,
      "pv-[0-9]*-???????": true
    }
  }
}
```

Keep the Vercel Git integration connected. For monorepos disable Skip deployment in the project's Root Directory settings so Vercel builds manual requests even when the app appears unchanged. This can also increase production builds on unrelated main changes. Existing branches need the configuration before their automatic previews stop.

## Verification

After merging the caller, open a same-repository test PR and check that the initial push stays idle. Tick the box and check that the comment points to the approved content. The workflow uses GitHub's built-in token and reads Vercel commit statuses. When it cannot verify the standard branch alias it links to build details instead. Push another commit and confirm a second tick updates the same comment. Close the PR and check that its temporary refs disappear.

Keep the caller pinned to a reviewed release. Never check out PR code in this privileged workflow.
