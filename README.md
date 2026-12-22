# Counterline POS

[![Latest release](https://img.shields.io/github/v/release/Hollowpath/counterline-pos)](https://github.com/Hollowpath/counterline-pos/releases/latest) [![CI](https://github.com/Hollowpath/counterline-pos/actions/workflows/ci.yml/badge.svg)](https://github.com/Hollowpath/counterline-pos/actions/workflows/ci.yml) [![CodeQL](https://github.com/Hollowpath/counterline-pos/actions/workflows/github-code-scanning/codeql/badge.svg?branch=main)](https://github.com/Hollowpath/counterline-pos/actions/workflows/github-code-scanning/codeql) [![XERJ Corpus Hub contributor](https://hub.xerj.org/contributors/Hollowpath/badge.svg)](https://hub.xerj.org/contributors/Hollowpath)

A multi-outlet retail point-of-sale system built with Spring Boot, PostgreSQL, React and TypeScript. One API serves three web apps: a tablet **POS** for the till, a customer-facing **display**, and a back-office **dashboard** for head office and managers.

All data is synthetic. Payments are recorded, not processed, and the project is a demo, not production-ready (see [Status and limits](#status-and-limits)).

**In five minutes:** [see the three interfaces](#the-three-interfaces), [record a sale and find it at head office](#try-the-central-flow), then check [the engineering decisions](#engineering-decisions) and [what has been verified](#verification).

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

Screenshots show the local sample catalogue and synthetic sales, captured from the packaged app; none was taken on AWS. The first three show one RM48 example cart (two WSP Caramel and one WSP BBQ), which is different from the single RM16.00 sale in the [walkthrough below](#try-the-central-flow). The dashboard screenshot shows four earlier synthetic orders (RM230.00) for the 7-day period across all outlets, not the result of the walkthrough. The full feature list is in [docs/features.md](docs/features.md).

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

**Database and cleanup.** A Compose project keeps its database in its own volume, which starts empty the first time a project name is used, so reusing `counterline-demo` adds to the Overview figures. `docker compose -p counterline-demo --profile app down` stops the app and keeps the data; adding `-v` also deletes this project's volumes, and no other project's. "Today" is the date in the business time zone (`Asia/Kuala_Lumpur` by default), not the browser's.

This path is also an automated test: it records an RM16.00 cash sale and checks that Today's orders and net sales for that outlet rise by exactly one and RM16.00 ([what the tests assert](docs/testing.md#end-to-end-smoke-tests-frontende2e)).

## Engineering decisions

- **Separate authorization channels.** Till, dashboard, display and single-action approval tokens are different channels, so a token for one is refused on another. Tokens end when a person is deactivated or their PIN, role or outlet changes. Tests: `CustomerDisplayIntegrationTest.aDisplayTokenOpensOnlyTheDisplayApiAndAStaffTokenCannotUseIt`, `StaffSessionRevocationIntegrationTest`.
- **Sensitive actions need a manager.** Discount approvals, voids and refunds take a short-lived, single-use token tied to one operation; used tokens are recorded in the database. Test: `ManagerApprovalIntegrationTest.onlyADiscountApprovalApprovesADiscount`. To see it, void or refund an order in the POS (manager PIN `999999`).
- **Money and order state.** Money is `BigDecimal` in the API and integer sen in the browser. A retried payment with the same client request id returns the already-paid order instead of recording it twice. Optimistic locking guards orders, registers, staff and outlets; pessimistic locks guard loyalty balances. Tests: `CheckoutApiIntegrationTest` (`retryingWithTheSameClientRequestIdReturnsTheOriginalOrder`, `concurrentDuplicateSubmissionsRecordTheSaleOnce`), against a real PostgreSQL container.
- **One business time zone.** Report days, receipts and promotion dates follow the configured zone, not the server's or the browser's.
- **One packaged image, tested as shipped.** The Docker image serves the API and all three web apps from one origin, as a non-root user. CI builds it, scans it, starts it and drives it in a browser.
- **Temporary AWS deployments.** An AWS CDK stack (ECR, two-AZ VPC, owner-restricted load balancer, Fargate, encrypted RDS PostgreSQL, Secrets Manager, CloudWatch logs) is deployed only for an exercise and then destroyed. Nothing is hosted continuously.

The reasoning and the trade-offs are in [docs/architecture.md](docs/architecture.md#design-decisions).

## Verification

| Evidence | What it covers | What it does not |
| --- | --- | --- |
| [CI](.github/workflows/ci.yml), on pull requests and `main` | Backend tests against real PostgreSQL, frontend lint, tests and build, infrastructure synthesis tests, documentation links, and a Trivy-scanned image driven by Playwright with blocking axe scans of three states. Pull requests also get Dependency Review | No deployed environment, load or cross-browser testing; axe finds only some accessibility problems |
| [CodeQL and repository settings](docs/repository-security.md) | Code scanning, secret scanning, Dependabot and the rules for `main`, with open findings listed | A dated reading of settings that can change without a commit |
| [AWS, 31 October 2026](docs/deployment-verification-2026-10-31.md), commit `9cc8d2e813e9` | A temporary deployment driven through a 21-step browser run, then destroyed | One run, one address, plain HTTP, cash only, no negative cases |
| [AWS, 3 December 2026](docs/deployment-verification-2026-12-03.md), commit `2f493c8` | A second temporary deployment: first-run bootstrap and one manual till-to-dashboard check, then destroyed | One order; no payment provider was contacted. Later changes are in no recorded deployment |

## Stack

[![Java 21](https://img.shields.io/badge/Java-21-437291?logo=openjdk&logoColor=white)](backend/pom.xml)
[![Spring Boot 4](https://img.shields.io/badge/Spring_Boot-4-6db33f?logo=springboot&logoColor=white)](backend/pom.xml)
[![PostgreSQL 17](https://img.shields.io/badge/PostgreSQL-17-4169e1?logo=postgresql&logoColor=white)](docker-compose.yml)
[![React 19](https://img.shields.io/badge/React-19-20232a?logo=react&logoColor=61dafb)](frontend/package.json)
[![TypeScript](https://img.shields.io/badge/TypeScript-3178c6?logo=typescript&logoColor=white)](frontend/tsconfig.json)
[![Docker](https://img.shields.io/badge/Docker-2496ed?logo=docker&logoColor=white)](Dockerfile)
[![AWS CDK](https://img.shields.io/badge/AWS_CDK-ff9900)](infrastructure/README.md)
[![Playwright](https://img.shields.io/badge/Playwright-2ead33)](frontend/e2e)

| Layer | Technology |
| --- | --- |
| API | Java 21, Spring Boot 4.2, Spring Security (stateless JWT), Spring Data JPA, Flyway |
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
- No formal accessibility audit, load or penetration test, or tested database restore.
- Deliberately deferred controls, each with the trigger that would bring it in, are listed in [docs/engineering-readiness.md](docs/engineering-readiness.md).

## Documentation

The [documentation index](docs/README.md) lists every page. Start with [features](docs/features.md), [architecture](docs/architecture.md), [testing](docs/testing.md), [repository security](docs/repository-security.md) or [engineering readiness](docs/engineering-readiness.md). Vulnerabilities: [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE).
