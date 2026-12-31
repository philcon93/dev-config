# Changesets

For release-worthy changes, run `pnpm changeset` and describe the affected packages and semantic version bump. The four packages always share one version, including changes to shared CI or tooling (select the guardrails package for those).

The main-branch release workflow creates a version-only pull request. Its version command consumes the notes and synchronises the root version, all four package versions, consolidated changelog and documentation pins. Only Phil merges it. No packages are published to npm.
