# Testing

What test layers exist, how to run them, and what they do not cover. Counts of tests and files are not recorded here, and neither is pass/fail status, because both change often.

## Layers

### Backend (`backend/src/test`)

JUnit 5 with Spring Boot test support, in two kinds:

- **Integration tests** (most of them, named `*IntegrationTest` or `*Tests`) start the Spring application against a real PostgreSQL 17 container through Testcontainers (`TestcontainersConfiguration`). Flyway runs the real migrations, so schema and queries are exercised for real. Areas: auth and roles, catalogue, checkout, order lifecycle, options and discounts, promotions and loyalty, vouchers and adjustments, customers, register and timecards, reports, multi-outlet, customer display, dashboard, and static web app serving.
- **Unit tests** for isolated rules: `DiscountCalculatorTest`, `SaleOrderTest`, `LoginAttemptLimiterTest`, `PhoneNumbersTest`.

Test data comes from SQL fixtures in `backend/src/test/resources` (`catalog-fixture.sql`, `options-fixture.sql`, `promotions-fixture.sql`) and a stub web app page under `static/`. Test configuration (`application-test.yml`) uses throwaway secrets.

### Frontend (`frontend/src`)

Vitest in a jsdom environment with Testing Library; setup in `src/test/setup.ts`. Test files are colocated with the code (`*.test.ts` / `*.test.tsx`):

- Component and workflow tests for POS screens (selling, payment, past orders, customers, register, reports, receipts, timecards), the customer display and the dashboard. Workflow tests click through whole sales, hence the 15 s timeout in `vite.config.ts`.
- Unit tests for helpers in `lib/` (money, dates, privacy masking, countdown) and the cart logic.

The API is not running in these tests; the frontend tests do not prove that the two sides agree.

### End-to-end smoke tests (`frontend/e2e`)

Playwright tests (`@playwright/test`, Chromium only, one worker, line and HTML reporters; configuration in `frontend/playwright.config.ts`) drive a real browser against an already-running application. They start nothing themselves: the base URL is `http://localhost:8090` unless `E2E_BASE_URL` says otherwise, which is where the Compose `app` profile (the packaged image, `local` profile) listens. The files are named `*.e2e.ts`, so Vitest does not discover them. They use only the `local` profile's synthetic sample accounts and catalogue (README, "Run locally") and introduce no separate fixtures or seed data; the suite does record two synthetic sales per full run (see below). The suite runs with one worker, set in `playwright.config.ts`, so a plain `npm run test:e2e` needs no extra flag: the till and accessibility specs share the sample outlet's one seeded till, and each test resets and re-sets it up.

- **Display posters (`posters.e2e.ts`):** the display app is opened with its own API answered by Playwright route interception and moved with the page clock (the machine clock is never changed): named keys show only their accurate posters, unknown keys are ignored, and a missing, failed, already-expired or expired answer leaves only neutral posters.
- **Other files:** the security headers and Content-Security-Policy (`csp.e2e.ts`), and, in `till.e2e.ts`, the register's opening float and pay-out limit and the phone-width cart.
- **Dashboard:** head office signs in, the sales overview appears, and Items & Prices shows a seeded folder and WSP Caramel at 16.00. This test does not check any figure in Overview; the Overview test in `a11y.e2e.ts` does (below).
- **Till:** the iPad is set up for the sample outlet with the manager PIN, the cashier signs in, the register is opened if it is closed, WSP Caramel is added, the cart total is checked to be RM16.00, it is paid for in cash, and the "Sale complete" dialog is checked to appear. The test does not assert the dialog's amount text ("RM16.00 paid"). An outlet has one till, so a till left over from an earlier run against the same database is reset first through the dashboard, as head office would.
- **Accessibility (`a11y.e2e.ts`):** three rendered states are scanned with axe (`@axe-core/playwright`, every rule at its defaults, whole page, no exclusions): the till with a populated cart, the payment dialog after submitting Visa with an empty Reference, and the Head Office Overview with a sale recorded. Each state is allowed to settle first (fonts loaded, "Loading…" gone, finite animations finished). The scans are **blocking on violations**: after each scan (`scanForAccessibility` in `e2e/axe.ts`) the test fails if axe reported any violation, at any impact level, with the rule and the affected elements in the failure message. The findings are attached to the test before that assertion (a readable summary and the full JSON), so a failing CI run still carries its evidence in the Playwright HTML report. Axe's **incomplete** results (items it cannot decide by itself, such as text over a gradient) are attached too, listed in the summary under "Needs manual review", and never fail the run. The behaviour assertions in the same tests block as well. For the Visa test these are: the error is associated with Reference (`aria-invalid` and its accessible description), Amount stays valid with no error description and keeps its value, and keyboard focus stays inside the dialog. The Overview test also covers the README walkthrough from till to head office. It reads Today's order count and net sales for Counterline Bukit Bintang, records an RM16.00 cash sale (checking the "RM16.00 paid" text), reloads the dashboard, checks that the default view is populated and scans it, then checks that Today's figures rose by exactly one order and RM16.00. It waits for the server's answer to each outlet and period selection before reading figures. Its dashboard browser is put in a time zone whose calendar date differs from the business date at that moment, so the test covers the case where the two disagree (with a UTC browser and the default zone, 16:00 to 24:00 UTC). If midnight passes in the business zone during the test, it adds Today and Yesterday together, which holds the sale on either side of midnight. It takes the business zone to be `Asia/Kuala_Lumpur`; for an app started with another `POS_OUTLET_TIME_ZONE`, set `E2E_BUSINESS_TIME_ZONE` to the same value. It assumes nothing else sells at that outlet while it runs. No rule is disabled and nothing is excluded. Limits: automated axe rules cover only part of what accessibility needs, so a passing scan does not make a screen accessible; only these three states are scanned (other screens, such as Past Orders, Reports, Register and Customer Display, are not, beyond a unit test of their landmark and heading structure); the incomplete items are for a person to review and are not tracked by any test (one known open question: whether the `%` Order discounts button, whose visible label is not in its accessible name, needs a name that includes it); `@axe-core/playwright` is a caret dependency, so an update can bring new rules and fail the run without a code change here.

  The date rule itself is tested without a browser: `OverviewPeriodIntegrationTest` puts the server's clock at 23:59:45 UTC, already the next day in Kuala Lumpur, and `Dashboard.test.tsx` checks that a UTC browser at that moment sends the period's name and no dates.

Prerequisites: Docker (running), Node.js 22 and a free port 8090 (stop or move any other app using it first). This uses a dedicated Compose project, `counterline-demo`, so the run gets a fresh database and never touches the development database; use the same `-p counterline-demo` on every command. From the repository root:

```bash
# 1. Build the image Compose runs (the tests do not build or start anything)
docker build -t counterline-pos:local .

# 2. Start only the packaged app and its own database (not the development database)
docker compose -p counterline-demo --profile app up --no-build -d app

# 3. Wait for the health check: up to 36 attempts, each request capped at 5 seconds, with a 5-second pause after a failed attempt.
#    Steps 4 and 5 run only if the app reported UP; otherwise the app's logs are printed and no tests run.
ok=; for i in $(seq 1 36); do if curl -fsS --connect-timeout 2 --max-time 5 http://localhost:8090/actuator/health | grep -q '"status":"UP"'; then ok=1; break; fi; sleep 5; done
if [ -z "$ok" ]; then
  echo "Not healthy, so the tests were not run. The app's logs follow:"
  docker compose -p counterline-demo --profile app logs app
else
  # 4. Frontend dependencies and the browser Playwright drives
  #    (once; on Linux use `npx playwright install --with-deps chromium`)
  # 5. Run the smoke tests
  (cd frontend && npm ci && npx playwright install chromium && npm run test:e2e)
fi

# 6. Stop the app: removes its containers and network and keeps the volumes, so the database survives
docker compose -p counterline-demo --profile app down
```

Only if you want the demo data gone, and only for this disposable project: `docker compose -p counterline-demo --profile app down -v` deletes the volumes of the `counterline-demo` project and no other project's.

To use another address, set `E2E_BASE_URL`. If port 8090 is already taken or the health check never reports `UP`, look at `docker compose -p counterline-demo --profile app logs app`.

Each full run of the suite records two synthetic sales in the database it runs against: one cash sale in `till.e2e.ts` and one in the Overview test of `a11y.e2e.ts`. The Visa test submits nothing. A run writes the HTML report to `frontend/playwright-report` (open it with `npx playwright show-report`), which is not committed. The database starts empty the first time a new Compose project name is used. Reusing `counterline-demo` keeps its data, because ordinary `down` removes containers and networks but preserves volumes, so repeated runs accumulate sales; a new project name, or the explicit `down -v` above, gives an empty one. These tests prove that the packaged application serves all three web apps (POS, customer display and dashboard) and completes one sign-in and a sale; they are not a regression suite.

### A recorded walkthrough

Besides the checked-in tests, an automated Chromium walkthrough of the README path was run once, on 3 December 2026, against commit `abd4481` on a fresh local Compose database: the till showed "RM16.00 paid" and the Head Office dashboard one order and RM16.00 net sales for Counterline Bukit Bintang. It is an observation of that commit, not a test that repeats.

### Static checks

- `npm run lint` (ESLint with TypeScript and React hooks rules).
- `npm run build` runs `tsc -b` before Vite, so type errors fail the build.

## Commands

```bash
# Backend, from the repository root: needs Docker running (Testcontainers pulls postgres:17-alpine)
cd backend
./mvnw test
./mvnw test -Dtest=CheckoutApiIntegrationTest   # one class

# Backend on Windows PowerShell (quote -D arguments)
.\mvnw.cmd test
.\mvnw.cmd test "-Dtest=CheckoutApiIntegrationTest"

# Frontend (the commands above leave you in backend/; from the repository root use `cd frontend`)
cd ../frontend
npm ci
npm test            # vitest run
npm run test:watch
npm run lint
npm run build
```

The Docker image build skips tests (`-DskipTests`); run them separately before building an image.

## Continuous integration

`.github/workflows/ci.yml` (GitHub Actions, workflow `CI`) runs on pushes to `main`, on pull requests and on manual dispatch. It has six independent jobs on `ubuntu-24.04` (the last of them on pull requests only), with read-only repository permissions and no secrets:

- **Backend:** Java 21 (Temurin) with the Maven repository and distribution from the GitHub Actions cache, then `sh ./mvnw -B verify` in `backend`. This runs the full backend suite, with PostgreSQL provided by Testcontainers through the runner's Docker, and packages the Spring Boot jar. Before it, `sh .mvn/fetch-maven.sh` installs the Maven distribution if the cache has none (the image build does the same in the `Dockerfile`). The Maven wrapper checks each download against `distributionSha256Sum` in `maven-wrapper.properties` (not an already installed copy), and itself tries a download three times, 1s and 2s apart, on a network error, a 429 or a 5xx. If it still fails with HTTP 408, 425, 429 or 5xx, the script waits 30s and runs the wrapper once more, so six requests at most. A 404, a certificate, checksum or archive error is not retried by the script, a connection failure gets only the wrapper's own three tries, and the tests are never re-run. Neither covers the project's dependencies, which Maven resolves itself; Maven has its own retries for those, and the cache is what keeps most of them from being requested at all. The repository cache is keyed on `pom.xml` and `maven-wrapper.properties`. After either changes, the job starts from the newest earlier copy, downloads what is new and, if it passes, saves a copy for the new key. A pull request can restore the caches of `main` and of itself, but its own are not visible to `main` or to other pull requests. Old versions stay in the copies handed on; raising `v1` in the two keys in `ci.yml` starts from nothing. A Maven version bump must change the checksum with it: Dependabot recalculates it from the file it downloads, so compare it with Apache's signed release when reviewing.
- **Frontend:** Node.js 22 with the npm cache, then `npm ci`, `npm run lint`, `npm test` and `npm run build` in `frontend`, as separate steps.
- **Infrastructure:** Node.js 22 with the npm cache, then `npm ci`, `npm run build` (type-check) and `npm test` in `infrastructure`. These are the synthesis tests described below. The job needs no AWS credentials, contacts no AWS service, and runs no `cdk diff`, `synth` or `deploy`.
- **Documentation links:** `node .github/scripts/check-doc-links.mjs` (Node.js 22, no dependencies; its own tests run first) fails when a Markdown file links to a repository file, image or heading anchor that does not exist, matching case as GitHub does. Run the same command from the repository root to check locally. Addresses with a scheme (`https:`, `mailto:`) are not fetched, so a dead external link is not found, and neither is a line anchor such as `#L10` checked. It reads the Markdown with patterns rather than a full parser: a link written inside a four-space indented code block is still checked.
- **Dependency review** (pull requests only): `actions/dependency-review-action`, pinned to a commit SHA, compares the pull request's dependencies with its base through GitHub's dependency graph and fails on a HIGH or CRITICAL advisory in a dependency the pull request adds or changes, in runtime, development or unknown scope. Advisories already on `main` do not fail it, and it does not check licences. It sees what the dependency graph sees: the npm lockfiles in full, but for Maven only what `backend/pom.xml` declares, not the transitive libraries (the image scan below covers what ships).
- **Packaged image:** builds the root `Dockerfile` as `counterline-pos:local` with Docker Buildx. Two things come from the GitHub Actions cache. The `maven-dist` stage, which downloads Maven, is cached as image layers, so a run with a cached copy does not ask Maven Central for the distribution. The Maven repository cached by the backend job is restored (never saved) and passed to the build as the `m2seed` context, so Maven Central is asked only for what that copy lacks. Because the two jobs run side by side, the first run after a `pom.xml` change starts from the previous copy. Without any copy the build downloads everything, as `docker build` and `docker compose` do on their own, where `m2seed` is an empty stage. From a seeded repository the build skips `dependency:go-offline`, which fetches several hundred files that packaging does not use. The `maven-dist` cache is rebuilt when `mvnw`, `maven-wrapper.properties`, `fetch-maven.sh` or the JDK base image changes, and GitHub may also evict it. The job builds that stage first and then the full image, and both builds import the cache: without it the second would run the download again after a cache hit. In the log of the second build the Maven step then shows the cached layers being pulled, and may end in `DONE` rather than `CACHED`. No other stage is cached as layers, so the runtime stage takes the current OS security updates on each run. The job then scans that image with Trivy (`aquasecurity/trivy-action`, pinned to a commit SHA; table output in the job log only; its cache is off, so every run downloads the current vulnerability databases and depends on their registry being reachable) for OS-package and application-library vulnerabilities, and fails the job for any HIGH or CRITICAL vulnerability that has a fix available (vulnerabilities with no fix available are excluded by the configured `ignore-unfixed` policy; there is no project-specific ignore file and no CVE is suppressed). Only if the scan passes does it start the Compose `app` profile with `--no-build` (so that exact image runs, with its own database and the `local` profile), and polls `http://localhost:8090/actuator/health` for `"status":"UP"` for up to three minutes. Container status and application logs are printed only if that fails, and the containers and their volumes are always removed on the runner. Once the app is healthy, the same job runs the end-to-end smoke tests against it (below): Node.js 22 with the npm cache, `npm ci` in `frontend`, Chromium installed with `npx playwright install --with-deps chromium`, then `npm run test:e2e`. A final step uploads the Playwright HTML report (`frontend/playwright-report`, which includes the accessibility scan findings) as the `playwright-report` artifact whether or not the tests passed, and GitHub retains it for 14 days. The job does not rerun the backend or frontend unit tests, push an image, or use AWS or credentials, and uploads no other artifacts. Trivy itself is installed by a separate CI step (release v0.70.0, tarball pinned by SHA-256, up to five bounded download attempts with the HTTP status, size and hash logged), and the action is run with `skip-setup-trivy`; the scan still reads the exact image built above and keeps the same threshold and failure behavior. Dependabot does not update that version or hash, so a Trivy upgrade is a manual change to `ci.yml` (verify the new hash against the release checksums). A run on `main` on 9 November 2026 (run 42580942297) completed this job, including the Trivy installation and the smoke tests; whether later runs passed is shown by GitHub Actions.

A newer run on the same ref cancels an older one still in progress. Dependency version updates are proposed by Dependabot, configured in `.github/dependabot.yml` for Maven (`backend`), npm (`frontend` and `infrastructure`), GitHub Actions and the Dockerfile's base images and Compose's images. Only minor and patch updates are proposed: Java 21, Node 22 and PostgreSQL 17 stay pinned. Dependabot opens pull requests that run this workflow and is not part of it.

## Infrastructure (`infrastructure/test`)

Tests (the Node.js test runner, `node:test`, run through `tsx`) synthesise the CDK stack locally with `Template.fromStack` and assert on the generated CloudFormation. They need no AWS account or credentials and do not deploy anything. They cover the ECR repository (immutability, scan on push, lifecycle rule, retention), the VPC (two AZs, no NAT gateway), the security-group rules (no `0.0.0.0/0` ingress; the owner address parameter on port 80; 8080 and 5432 only between the tiers), the database (encryption, no public access, single AZ, short backup retention), the secrets and log retention, and the Fargate service, load balancer and health check.

```bash
cd infrastructure
npm ci
npm test
```

Synthesis tests show what the template asks for, not what AWS does with it. They say nothing about whether anything is deployed: the repository provides no continuously hosted environment, and deployments are external, owner-managed and created on demand. After a deploy the owner checks the result by hand; these checks are not automated and their results are not recorded here, apart from two dated deployments ([31 October](deployment-verification-2026-10-31.md) and [3 December 2026](deployment-verification-2026-12-03.md)). The checks are: the load balancer target is healthy, `/actuator/health` answers through the load balancer from the owner's address, the application logs reach CloudWatch, sign-in works after first-run bootstrap, and the database is not reachable from outside the VPC.

## Limitations

- **CI is a set of checks, not a release gate for AWS.** It builds and tests the backend, frontend and CDK synthesis, scans the packaged image with Trivy (fixed HIGH/CRITICAL only; a point-in-time check, so a new advisory can fail a later run of unchanged code), starts that image and runs the Playwright smoke tests against it. It never deploys, and nothing automated verifies a deployed AWS environment or its runtime behaviour; the synthesis tests show what the template asks for, not what AWS does with it. Whether a given run passed is shown by GitHub Actions, not recorded here.
- **Browser coverage is smoke tests plus three blocking accessibility scans** (above): the scans fail CI on axe violations only, and axe finds only some accessibility problems, so a clean scan would not prove a screen accessible. No other screen, role, payment method or failure path is driven through a browser, there is no cross-browser run, and the only phone-width coverage is the cart test in `till.e2e.ts`.
- **No contract tests** between frontend and backend types or between the dashboard and the API.
- **No coverage measurement** is configured, so coverage is unknown.
- **No full source-dependency audit in CI.** Dependency review checks only what a pull request changes, and the Trivy scan covers the built image, not the lock files as such. Alert settings and the advisories currently known are in [repository-security.md](repository-security.md).
- **No performance, load or penetration testing.** Concurrency behaviour (locking, idempotent payments) is covered only to the extent the integration tests exercise it.
- **Docker is a hard requirement** for the backend tests. They fail without a running Docker daemon.
- **Local state.** Running the API (not the tests) against the shared Compose database runs migrations on it.
