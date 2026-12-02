# Phase 4B automation design addendum

This is a future design only. It does not activate remote automation or establish a release tag.

## Production-to-dev synchronization

The promoted production commit must become an ancestor of `dev` before preparing a later website version. After a successful promotion, open a reviewed synchronization PR from the exact production commit (or a branch based on it) into `dev`. Merge it without replacing or force-updating `dev`; ordinary development commits remain in the target branch and are preserved by Git's merge. Resolve conflicts with review, since the combined tree is what later website detection evaluates.

While that PR is pending, website preparation should stop with a clear “production commit not yet reachable from dev” status. It must not guess a baseline from `main`, a tag, or a deployment record and continue anyway. A generic synchronization merge is bookkeeping: do not assign it a bump by its subject. Continue classifying its unique reachable commits and use the existing merge-resolution checks; an unclassifiable website-affecting conflict resolution remains blocked. Trigger preparation only for relevant pushes/merges and use a workflow concurrency group plus an explicit event guard so a bot-created sync branch/PR cannot trigger its own release or recursively create another synchronization PR.

## Release recording and retries

Treat deployment, deployed-version validation, and release recording as separate states keyed by the exact production commit SHA. Record that SHA and the intended website version in a durable deployment artifact or trusted deployment record before attempting the tag. Never recalculate an old run against the current branch.

- If deployment fails, create no tag and leave the prior release boundary unchanged.
- If deployment succeeds but the production version/source validation fails, stop and alert; do not create or move a tag. Reconcile the deployed state explicitly before another release.
- If deployment and validation succeed but tag creation fails, retry recording only after confirming the tag is absent and the deployment still identifies the same SHA and version.
- If tag creation succeeds and a later workflow step fails, retry idempotently: verify that the existing tag resolves to the expected SHA and version, then continue. Do not overwrite it.
- An old production workflow rerun must compare its SHA with the current recorded production SHA. If it is older, it may verify its own immutable deployment record but must never move the current release tag backward.
- If an existing tag resolves to another commit, stop for manual investigation. Do not force-update or silently select a different baseline.
- A successful deployment with no version bump may use the already-recorded version, but only after confirming the deployment's exact SHA and version. Do not create a new version tag for the same version if that tag already records another boundary.
- Before a new production release, require the previous successful deployment to have a verified release record. If not, reconcile that release first; do not use its intended tag as an assumed boundary.

The registry/tag write should be idempotent and conditional on absence, with exact SHA verification on every retry. A successful deployment whose record cannot be verified is an unresolved release state, not permission to select the next baseline.

## Bootstrap and future baseline discovery

The proposed bootstrap is version `0.1.0` at `dde5edd2b5c85353645f2660e432230da2559da6`. This is pending final verification and separate activation approval. No tag is created in this phase.

Future discovery should enumerate candidate production-version tags, resolve annotated or lightweight tags to full commit SHAs, and accept only tags whose commits are ancestors of the target and reachable from the synchronized development history. Validate stable SemVer ordering, reject duplicate or backwards version boundaries, and require each existing tag to match the immutable successful-deployment record for the same version and SHA. Confirm the deployment provenance says that exact SHA was successfully deployed to production. Missing provenance, a moved/mismatched tag, ambiguous ordering, or an unreachable commit blocks calculation. For the initial bootstrap, require a human-reviewed confirmation of the displayed version and deployed SHA before creating the first record.

## Authentication

First verify that the existing `RELEASE_PAT` is available to the intended workflow, has only the repository permissions needed to create the synchronization PR and release record, and causes the required downstream workflow triggers. Do not inspect or print its secret value. If it cannot safely perform both tasks, use the smallest alternative: a narrowly scoped GitHub App installation token limited to repository contents and pull requests, with a separate protected production environment approval where required. No secret or repository setting is changed by this addendum.
