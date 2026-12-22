# Repository security and CI

Which checks run on this repository, which GitHub security features are on, and what is still open. Settings, alerts and run results were read through the GitHub API (read-only) on **22 December 2026**, at `main` commit `eb2d19d`, after pull request #44. Settings are repository configuration, not code, so they can change without a commit: check again before relying on them.

## Automated checks

| Check | When it runs | What it does |
| --- | --- | --- |
| **CI** ([`ci.yml`](../.github/workflows/ci.yml)) | pushes to `main`, pull requests, manual runs | Backend `verify`; frontend lint, tests and build; infrastructure build and synthesis tests; documentation links; packaged image build, Trivy scan and Playwright tests |
| **Dependency review** (a CI job) | pull requests only | Fails on a HIGH or CRITICAL advisory in a dependency the pull request adds or changes |
| **CodeQL** (GitHub default setup, no workflow file) | per the default setup; the repository reports a weekly schedule | Code scanning of Actions workflows, Java/Kotlin and JavaScript/TypeScript |
| **Dependabot** ([`dependabot.yml`](../.github/dependabot.yml)) | weekly | Minor and patch update pull requests for Maven, npm, GitHub Actions, Docker and Compose images |

What each CI job does, and its limits, are in [testing.md](testing.md#continuous-integration). The workflow's token is read-only, it uses no secrets, and its third-party actions are pinned to commit SHAs.

## Rules for `main`

One ruleset is active on the default branch, with no bypass actors. It:

- blocks deleting the branch and force pushes;
- requires a pull request, with **zero** required approvals, so no review is enforced;
- requires six status checks, with the branch up to date before merging: `Backend verify`, `Frontend lint, test and build`, `Infrastructure build and test`, `Documentation links`, `Dependency review` and `Packaged image scan and smoke test`.

CodeQL is not one of the required checks.

## Security settings

| Setting | State |
| --- | --- |
| Visibility and licence | Public, MIT |
| Secret scanning and push protection | Enabled; 0 alerts. Non-provider patterns and validity checks are disabled |
| Dependabot alerts and security updates | Enabled; 0 open alerts (see [below](#dependency-advisories)) |
| Private vulnerability reporting | Enabled (see [SECURITY.md](../SECURITY.md)) |
| Code scanning | CodeQL default setup, default query suite, threat model `remote` |
| GitHub Actions | All actions allowed; SHA pinning is not enforced by the setting (the workflow pins its own). The default token is read-only and workflows cannot approve pull requests |

## Recorded runs

- Pull request #44, merged 22 December 2026: all six jobs succeeded ([run 51013115043](https://github.com/Hollowpath/counterline-pos/actions/runs/51013115043)).
- `main` at `eb2d19d`: CI [run 51014347637](https://github.com/Hollowpath/counterline-pos/actions/runs/51014347637) succeeded (Dependency review is skipped on pushes), as did CodeQL [run 51014346666](https://github.com/Hollowpath/counterline-pos/actions/runs/51014346666).

A successful run is evidence for its commit only.

## Code scanning findings

No code scanning alert is open.

| Alert | Rule and location | State |
| --- | --- | --- |
| #2 | `js/incomplete-multi-character-sanitization` (high), [`check-doc-links.mjs`](../.github/scripts/check-doc-links.mjs) | Fixed by pull request #44, 22 December 2026 |
| #1 | `java/spring-disabled-csrf-protection` (high), `SecurityConfig.java` | Dismissed as a false positive on 9 November 2026 |

**Alert #2.** The link checker removed HTML tags from a heading with a single replacement when computing its anchor. The result was only compared with link targets and never rendered. The change reads code spans, escapes, links and tags in one pass, which also corrects anchors for headings with angle brackets inside code; a test covers these cases.

**Alert #1.** The API authenticates only an explicit bearer header, so there is no ambient credential for a forged request to use. The evidence, its limits and the changes that would require a new review are in [engineering-readiness.md](engineering-readiness.md#csrf-protection-disabled-codeql-alert-1-assessed-9-november-2026).

## Dependency advisories

No Dependabot alert is open: GitHub showed all eight raised on this repository as `fixed`.

Pull request #44 fixed the last three, all in development-only frontend dependencies. GitHub had earlier closed their alerts automatically (`auto_dismissed`) while the lockfile was still affected:

| Alert | Package | Advisory | Severity | Locked version, before and after |
| --- | --- | --- | --- | --- |
| #6 | `ws` | [GHSA-37g9-w4hg-h9qr](https://github.com/advisories/GHSA-37g9-w4hg-h9qr) | high | 8.22.0 → 8.23.4 |
| #10 | `parse5` | [GHSA-wp8c-jm64-5g84](https://github.com/advisories/GHSA-wp8c-jm64-5g84) | high | 7.3.0 → 8.1.1, with `jsdom` 26.1.0 → 27.4.0 |
| #9 | `semver` | [GHSA-rfgr-cjwv-66j6](https://github.com/advisories/GHSA-rfgr-cjwv-66j6) | moderate | 6.3.1 → 6.3.2 |

Also read on 22 December 2026:

- `frontend` and `infrastructure`: `npm audit` reports 0 for the committed lockfiles.
- `backend`: the 176 artifacts from `./mvnw dependency:list` (105 compile, 11 runtime, 60 test; Spring Boot 4.2.1) returned no advisory from the public OSV.dev API. This was read at `d1c6cf9`; `pom.xml` is the same at `eb2d19d`.
- The earlier `minimatch` acceptance is resolved; see [engineering-readiness.md](engineering-readiness.md#accepted-dependency-advisories).

These are point-in-time readings of particular databases.

## Not covered

- No CI job audits the dependencies already on `main`: Dependency review looks at changes, and Trivy at the built image (fixed HIGH and CRITICAL only).
- For Maven, GitHub's dependency graph sees only what `pom.xml` declares, not transitive libraries.
- No required review, workflow-security linting, penetration test or check of a deployed environment.
- Nothing tests these GitHub settings, so a change to them goes unnoticed until someone reads them again.
