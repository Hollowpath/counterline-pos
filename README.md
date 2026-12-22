# Counterline POS

[![CI](https://github.com/Hollowpath/counterline-pos/actions/workflows/ci.yml/badge.svg)](https://github.com/Hollowpath/counterline-pos/actions/workflows/ci.yml) [![CodeQL](https://github.com/Hollowpath/counterline-pos/actions/workflows/github-code-scanning/codeql/badge.svg?branch=main)](https://github.com/Hollowpath/counterline-pos/actions/workflows/github-code-scanning/codeql) [![XERJ Corpus Hub contributor](https://hub.xerj.org/contributors/Hollowpath/badge.svg)](https://hub.xerj.org/contributors/Hollowpath)

A multi-outlet retail point-of-sale system built with Spring Boot, PostgreSQL, React and TypeScript. One API serves three web apps: a tablet **POS** for the till, a customer-facing **display**, and a back-office **dashboard** for head office and managers.

All data is synthetic. Payments are recorded, not processed, and the project is a demo, not production-ready (see [Status and limits](#status-and-limits)).

## Try the central flow

A cashier records a sale at one outlet, and head office sees the resulting business data. This is the shortest path through that story, using the packaged local application.

1. Start it from the repository root in its own Compose project, so it gets a fresh demo database: `docker compose -p counterline-demo --profile app up --build -d app` (needs Docker; port 8090 must be free, so stop or move any other app already using it first). Naming only the `app` service starts just the packaged app and its own database, not the development database. Wait until `http://localhost:8090/actuator/health` reports `"status":"UP"`; if it does not, read `docker compose -p counterline-demo --profile app logs app`. More under [Run in Docker](#run-in-docker).
2. Open the POS at `http://localhost:8090/` and choose **Counterline Bukit Bintang**.
3. Set up the till with manager PIN `999999`.
4. Sign in as cashier **Aisyah Rahman** with PIN `111111`.
5. Open the register if it is closed: open the menu (the button at the bottom-left of the till), choose **Manage Register**, choose **Open Register** if the register is closed, confirm the opening float of RM0.00, then choose **Point of Sale** in the menu to go back to the till.
6. Add **White Stand Pouch → WSP Caramel**.
7. Choose **Pay → Cash → Confirm payment**.
8. Expect **Sale complete**, showing RM16.00 paid.
9. Open the dashboard at `http://localhost:8090/dashboard.html` and sign in as Head Office with `admin@counterline.test` / `counterline-demo`.
10. On **Overview**, choose the **Today** period (the page opens on **7 days**) and the **Counterline Bukit Bintang** outlet filter (it starts on **All outlets**). On a fresh demo database where this was the only sale recorded, expect **Orders 1** and **Net sales RM16.00**. Optionally open **Items & Prices** and confirm WSP Caramel is RM16.00.

Every credential here is a public, localhost-only demo credential for synthetic data. No private account is needed.

**Fresh database, and cleanup.** A Compose project keeps its database in its own volume, and that database starts empty the first time a new project name is used. Reusing `counterline-demo` keeps its data, so re-running the walkthrough in it, or running the Playwright smoke tests against it (each full run records two sales), adds to the Overview figures. Use the same `-p counterline-demo` on every command for this walkthrough. When you are done, stop it with `docker compose -p counterline-demo --profile app down`, which removes the containers and network and preserves the volumes. Deleting the demo data is a separate, explicit choice for this disposable project only: `docker compose -p counterline-demo --profile app down -v` removes the volumes of the `counterline-demo` project and no other project's. The demo seeds a catalogue, outlets and staff but no sales, and Overview counts an order on the day it was paid, less refunds, so a single cash sale of RM16.00 is expected to give one order and RM16.00 net sales (`SalesOverviewService`). A sale is filed under its date in the business time zone (`Asia/Kuala_Lumpur` by default, set with `POS_OUTLET_TIME_ZONE`), and the server counts Overview's **Today**, **Yesterday**, **7 days**, **30 days** and **This month** from today in that zone, so they do not depend on the browser's time zone. This expectation comes from reading the code, and it was also observed on 3 December 2026: an automated Chromium walkthrough against commit `abd4481`, on a fresh local Compose database, showed "RM16.00 paid" at the till and, on the Head Office dashboard, one order and RM16.00 net sales for Counterline Bukit Bintang. That was a one-off run, separate from the checked-in smoke tests and their assertions described below. **Reports**, on the till and on the dashboard, also opens on today in that zone, as the server has it; a Reports screen left open past midnight keeps its dates until it is opened again.

**What is checked how.**

- *Expected results of this walkthrough:* the Sale complete dialog reads RM16.00 paid, and Overview shows one order and RM16.00 net sales for Counterline Bukit Bintang today.
- *Verified by the Playwright smoke tests:* `till.e2e.ts` sets up the till, signs in, opens the register if needed, adds WSP Caramel, checks the cart total is RM16.00, pays in cash and checks that the **Sale complete** dialog appears. `dashboard.e2e.ts` checks head-office sign-in, that the sales overview appears and that WSP Caramel is priced at 16.00 in Items & Prices. The Overview test in `a11y.e2e.ts` walks the whole path: it reads Today's figures for Counterline Bukit Bintang, records an RM16.00 cash sale at the till, checks the "RM16.00 paid" text, and checks that orders rose by exactly one and net sales by exactly RM16.00, so earlier sales in the database do not matter. It runs the dashboard in a browser time zone whose date differs from the business date. Each full run of the suite records two sales in the database it runs against (one from `till.e2e.ts`, one from the Overview test in `a11y.e2e.ts`). CI runs these files against the packaged image, and also three axe accessibility scans (the till with a cart, the payment dialog after a Visa payment submitted without a reference, and the Head Office Overview). A scan fails the run on any axe violation; axe's "incomplete" items are listed for manual review and never fail it. Only those three states are scanned, and automated rules catch only part of what accessibility needs. The scan findings are in the Playwright HTML report, kept as a CI artifact for 14 days, including when a scan fails.
- To rerun the smoke tests yourself, follow the full setup (building the image, waiting for health, installing frontend dependencies and Playwright Chromium) in [docs/testing.md](docs/testing.md#end-to-end-smoke-tests-frontende2e).

## Inspectable engineering decisions

- **Separate authorization channels.** Till, dashboard, display and single-action approval tokens are different channels, so a token for one is refused on another. A manager approval token is short-lived, tied to one operation and single-use, and protects discounts, voids and refunds. See `CustomerDisplayIntegrationTest.aDisplayTokenOpensOnlyTheDisplayApiAndAStaffTokenCannotUseIt`, `ManagerApprovalIntegrationTest.onlyADiscountApprovalApprovesADiscount` and `StaffSessionRevocationIntegrationTest`. To see it, void or refund an order in the POS: it asks for a manager PIN (`999999`).
- **Money and order state.** Recording a payment is idempotent: a retried request with the same client request id returns the already-paid order instead of paying twice. Optimistic locking guards orders, registers, staff and outlets, and pessimistic locks guard loyalty balances. See `CheckoutApiIntegrationTest` (`retryingWithTheSameClientRequestIdReturnsTheOriginalOrder`, `concurrentDuplicateSubmissionsRecordTheSaleOnce`). These tests run against a real PostgreSQL container: `(cd backend && ./mvnw test)`.
- **One packaged image, tested as shipped.** The Docker image serves the API and all three web apps from one origin. The CI packaged-image job builds it, scans it with Trivy, starts it with Compose and runs the Playwright smoke tests against it. To reproduce locally, follow the smoke-test setup in [docs/testing.md](docs/testing.md#end-to-end-smoke-tests-frontende2e).

The rest of the engineering detail (multi-outlet model, database, CI, AWS) is under [Engineering details](#engineering-details).

## The three interfaces

| Interface | Used by | What it does |
| --- | --- | --- |
| **POS** (`/`) | Cashiers and managers at the till | PIN sign-in, catalogue grid and cart, split cash/cashless payments, place-now-pay-later orders, voids and refunds with manager approval, members, loyalty points and vouchers, register open/close, clock-in/out, receipts |
| **Customer display** (`/display.html`) | Customer, on a paired second screen | Shows the current sale, member sign-up/sign-in by phone number, and rotating posters while idle |
| **Dashboard** (`/dashboard.html`) | Head office and outlet managers | Outlets, staff, catalogue and prices, discounts and vouchers, customers, till devices, sales reports |

| POS: an RM48 example sale in progress (not the RM16 walkthrough) | POS: taking payment for that RM48 sale |
| --- | --- |
| ![POS with three items (two lines) in the cart](docs/screenshots/pos-sale.png) | ![Payment dialog with cash selected](docs/screenshots/pos-payment.png) |

| Customer display showing the same RM48 order | Dashboard overview: earlier synthetic sales, 7 days, all outlets |
| --- | --- |
| ![Customer display showing the order and member prompt](docs/screenshots/customer-display.png) | ![Dashboard overview with sales figures for the outlets](docs/screenshots/dashboard-overview.png) |

Screenshots show the local sample catalogue and synthetic sales, captured from the packaged app. The first three show one RM48 example cart (two WSP Caramel and one WSP BBQ), which is different from the single RM16.00 sale in the walkthrough above. The dashboard screenshot shows four earlier synthetic orders (RM230.00) for the 7-day period across all outlets, not the result of the walkthrough. The full feature list is in [docs/features.md](docs/features.md).

## Engineering details

- **Multi-outlet model.** Each outlet has its own staff, till devices and cash registers. All outlets share one configured business time zone, which defines report days, receipts and promotion dates.
- **Authentication and authorization.** Stateless JWT with separate channels for till, dashboard, display and single-action approval, so a token for one cannot be used on another. Staff PINs are hashed with a server-side pepper, dashboard passwords with BCrypt, and failed attempts are throttled with counts stored in PostgreSQL. Tokens end when a person is deactivated or their PIN, role or outlet changes.
- **Sensitive actions need a manager.** Discount approvals, voids and refunds take a short-lived, single-use approval token tied to one operation; used tokens are recorded in the database.
- **Transaction handling.** Money is `BigDecimal` in the API and integer sen in the browser. Recording a payment is idempotent: a retried request with the same client request id returns the already-paid order instead of recording the payment a second time (there is no payment gateway). Optimistic locking guards orders, registers, staff and outlets, and pessimistic locks guard loyalty balances. Catalogue edits are version-checked and a stale edit gets a 409. Reports count events on the day they happened.
- **Database.** PostgreSQL 17 with Flyway-managed migrations and Hibernate set to validate only. Staff changes are written to an audit table in the same transaction.
- **Testing.** Backend integration tests run against a real PostgreSQL container with Testcontainers; frontend tests use Vitest and Testing Library; Playwright smoke tests drive the packaged app in a browser. What each layer does and does not prove is in [docs/testing.md](docs/testing.md).
- **CI.** GitHub Actions runs five jobs on every push to `main` and every pull request: backend `verify` (including the Testcontainers tests); frontend lint, tests and build; infrastructure (CDK) build and tests; and a packaged-image job that builds the Docker image, scans it with Trivy (fixable HIGH and CRITICAL vulnerabilities fail the job), starts it with Compose, waits for the health check and runs the Playwright smoke tests; and a check of the links, anchors and image paths in the Markdown files. Pull requests also get GitHub Dependency Review, which fails on a newly introduced HIGH or CRITICAL advisory. Third-party actions are pinned to commit hashes.
- **Docker.** One multi-stage image runs the API and serves the three web apps from the same origin, as a non-root user with a health check. Docker Compose runs it locally.
- **AWS infrastructure as code.** A CDK (TypeScript) stack defines ECR, a two-AZ VPC, an owner-restricted load balancer, Fargate, an encrypted PostgreSQL instance on RDS, Secrets Manager and CloudWatch logs. It was deployed on demand and exercised end to end, then destroyed: see the [dated verification record](docs/deployment-verification-2026-10-31.md). Nothing is hosted continuously.

## Stack

| Layer | Technology |
| --- | --- |
| API | Java 21, Spring Boot 4.1, Spring Security (stateless JWT), Spring Data JPA, Flyway |
| Database | PostgreSQL 17 |
| Web apps | React 19, TypeScript, Vite 7, Tailwind CSS 4 (three entry pages from one codebase) |
| Tests | JUnit with Testcontainers; Vitest with Testing Library; Playwright |
| Packaging and delivery | Multi-stage Docker image, Docker Compose, GitHub Actions |
| Infrastructure | AWS CDK (TypeScript) |

```
Browser (POS / display / dashboard) ──HTTP /api/v1──▶ Spring Boot API ──JDBC──▶ PostgreSQL
       static files served by the same API process ◀──┘
```

More in [docs/architecture.md](docs/architecture.md).

## Run locally

Prerequisites: JDK 21, Node.js (the image builds with Node 22), Docker.

Steps 1 and 2 run in a first terminal and step 3 in a second. Each terminal starts in the repository root, and the API in step 2 keeps running, so step 3 needs its own terminal.

```bash
# Terminal 1, from the repository root
# 1. Database
docker compose up -d

# 2. API on :8080 (the "local" profile loads the sample catalogue, sample staff and throwaway secrets)
cd backend
./mvnw spring-boot:run -Dspring-boot.run.profiles=local
```

```bash
# Terminal 2, from the repository root
# 3. Web apps on :5173 (proxies /api to :8080)
cd frontend
npm ci
npm run dev
```

On Windows PowerShell, run step 2 as follows, from the repository root (the quotes stop PowerShell splitting the `-D` argument):

```powershell
cd backend
.\mvnw.cmd spring-boot:run "-Dspring-boot.run.profiles=local"
```

Open `http://localhost:5173/` (POS), `/display.html` (customer display) and `/dashboard.html` (dashboard).

Local-only sample accounts (seeded by the `local` profile, outlet codes `O1` and `O2`):

| Where | Who | Credential |
| --- | --- | --- |
| POS, outlet `O1` (Counterline Bukit Bintang) | Staff (Aisyah Rahman) / Manager (Daniel Lim) | PIN `111111` / `999999` |
| POS, outlet `O2` (Counterline Cheras) | Staff (Farid Hassan) / Manager (Mei Ling Tan) | PIN `222222` / `888888` |
| Dashboard | Head office | `admin@counterline.test` / `counterline-demo` |
| Dashboard | Managers | `daniel@counterline.test` (`O1`), `meiling@counterline.test` (`O2`) / `counterline-demo` |

**Localhost only.** The sample accounts above, the `pos`/`pos` database credentials in `docker-compose.yml` and the `local` profile's PIN pepper and JWT key are public in this repository, so anyone can sign in with them or forge tokens. Use them only on your own machine with synthetic data: never run the `local` profile, or this Compose file, on a reachable host or with real data. Compose publishes its ports on `127.0.0.1` only. Outside the `local` profile, `POS_SECURITY_PIN_PEPPER` and `POS_SECURITY_JWT_SECRET` must be supplied; there are no defaults.

### Run in Docker

```bash
docker compose --profile app up --build
```

Run from the repository root, this builds the single image and starts it with its own database at `http://localhost:8090` (POS), `/display.html` and `/dashboard.html`. This database is separate from the one in step 1 above and starts empty of sales; the container runs with the `local` profile, so the sample catalogue and accounts above apply. Set up the device with an outlet and manager PIN on first load.

To build the image only: `docker build -t counterline-pos .`

Compose credentials are for localhost only.

### Tests

From the repository root: `(cd backend && ./mvnw test)` (needs Docker) and `(cd frontend && npm test)`. See [docs/testing.md](docs/testing.md).

## Status and limits

- A demo with synthetic data. There is no payment-gateway integration, tax or fiscal printing, offline till mode or multi-tenant isolation.
- The AWS stack is temporary and owner-run: HTTP only, one task, a single-AZ database, no alarms or autoscaling, and no automated deployment pipeline. CI never publishes an image or touches AWS.
- Deliberately deferred controls, each with the trigger that would bring it in, are listed in [docs/engineering-readiness.md](docs/engineering-readiness.md).

## Documentation

- [Features](docs/features.md): the full feature list
- [Architecture](docs/architecture.md): components, security model, design decisions, AWS topology
- [Testing](docs/testing.md): test layers, commands and what they do not cover
- [Configuration and first-run set-up](docs/configuration.md): environment variables and bootstrapping a fresh database
- [AWS deployment status and roadmap](docs/aws-deployment.md): what the stack defines, cost, and what is planned
- [AWS release checklist](docs/aws-release-checklist.md): on-demand deploy and teardown runbook
- [Deployment verification, 2026-10-31](docs/deployment-verification-2026-10-31.md): record of one temporary deployment and its checks
- [Deployment verification, 2026-12-03](docs/deployment-verification-2026-12-03.md): record of a second temporary deployment, first-run bootstrap and a manual till and dashboard check
- [Engineering readiness](docs/engineering-readiness.md): scope, evidence policy, known gaps
- [infrastructure/README.md](infrastructure/README.md): operator guide for the CDK stack
- [Security policy](SECURITY.md): supported version and how to report a vulnerability

## License

[MIT](LICENSE).
