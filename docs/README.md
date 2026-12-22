# Documentation

The [project README](../README.md) is the short tour: screenshots, the till-to-dashboard walkthrough and how to run the application. This index groups everything else by what it is for. **Current guides** describe the application as it is now; **engineering evidence** records what was checked, when and how; **operations** covers the temporary AWS deployment.

All data in this repository is synthetic. Dated records are kept as written; where something later changed, a dated note says so.

## Current guides

| Page | Read it for |
| --- | --- |
| [Features](features.md) | What each of the three interfaces does |
| [Architecture](architecture.md) | Components, security model, consistency guarantees, design decisions |
| [Configuration](configuration.md) | Environment variables and first-run set-up of a fresh database |
| [Testing](testing.md) | Test layers, commands, CI jobs and what none of them covers |
| [Security policy](../SECURITY.md) | How to report a vulnerability, and what is out of scope |

## Engineering evidence

| Page | Read it for |
| --- | --- |
| [Repository security](repository-security.md) | Automated checks, GitHub security settings, the rules for `main`, code scanning findings and dependency advisories |
| [Engineering readiness](engineering-readiness.md) | Scope, what exists, deferred controls with their triggers, advisory and CSRF assessments |
| [Deployment verification, 2026-10-31](deployment-verification-2026-10-31.md) | First temporary AWS deployment and its 21-step browser run |
| [Deployment verification, 2026-12-03](deployment-verification-2026-12-03.md) | Second temporary AWS deployment, first-run bootstrap and a manual till and dashboard check |

## Operations (temporary AWS deployment)

| Page | Read it for |
| --- | --- |
| [AWS deployment status and roadmap](aws-deployment.md) | The deployment model, what the stack defines, cost, and what is planned |
| [Infrastructure README](../infrastructure/README.md) | CDK commands, first deploy and bootstrap, teardown |
| [AWS release checklist](aws-release-checklist.md) | The step-by-step runbook from a clean checkout to a final sweep |

Deployments are manual and made by the owner; nothing in this repository deploys automatically.
