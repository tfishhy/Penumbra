# Changesets

Each pull request that changes the published package (`penumbra-light`) adds a file here with `pnpm changeset`: which bump (patch, minor, major) and one line for the changelog.

On `main`, the release workflow opens a "Version packages" pull request that applies them (bumps the version, writes `CHANGELOG.md`). Merging that pull request publishes to npm.
