# AWS deployment status and roadmap

**Runtime state.** The repository provides no continuously hosted environment. Deployments are external, owner-managed and created on demand; the repository describes what can be deployed, and these docs cannot assert live external state.

**Deployment model.** A deployment is an exercise with an end: the owner deploys the stack by hand, checks it, and destroys it. It is not a service that is updated in place. The image tag written in the stack source is only what was last committed there, not a sign that anything is running; a new deployment builds an image from the chosen commit and sets the tag ([checklist](aws-release-checklist.md)).

**Recorded deployments.** Each is evidence about its own commit and run:

| Record | Commit | Checked | Torn down |
| --- | --- | --- | --- |
| [31 October 2026](deployment-verification-2026-10-31.md) | `9cc8d2e813e9` | A 21-step browser run against the live application | Stack and repository deleted; one empty log group remained |
| [3 December 2026](deployment-verification-2026-12-03.md) | `2f493c8` | First-run bootstrap and one manual sale seen at the till and head office | Stack, repository and that run's log group deleted; the older October log group remained |

Changes merged after `2f493c8`, including later dependency upgrades and the business-date and time-zone fixes, are in neither record.

**What exists.** A GitHub Actions workflow (`.github/workflows/ci.yml`) builds and tests the backend, frontend and CDK stack, and scans and smoke-tests the packaged image. The owner-managed AWS CDK stack in `infrastructure/` (TypeScript) is reproducible and was designed for temporary, owner-run deployments. It defines:

- a private Amazon ECR repository for the application image (immutable tags, scan on push, the five most recent images kept, retained if the stack is deleted);
- a two-AZ VPC with public and isolated database subnets and no NAT gateway;
- an internet-facing Application Load Balancer serving HTTP only, reachable only from the owner's IPv4 address (a single `/32`, supplied as a stack parameter);
- one Fargate task with a public IP, receiving traffic from the load balancer on port 8080;
- an encrypted, single-AZ Amazon RDS for PostgreSQL 17 instance in the isolated subnets, not publicly accessible;
- AWS Secrets Manager secrets for the database credentials and the application's keys;
- CloudWatch application logs with seven-day retention.

**What this is not.** This is a temporary, owner-run deployment, not production-ready: HTTP only, one task, a single-AZ database with one day of backups, no alarms, no autoscaling, and resources that are deleted with the stack (except the ECR repository). There is no automated deployment pipeline: CI builds the image only to scan and smoke-test it on the runner and never publishes it or touches AWS, and the owner pushes images and deploys the stack by hand. The operator steps are in [infrastructure/README.md](../infrastructure/README.md), and an end-to-end on-demand checklist (build, push, deploy, smoke checks, rollback, teardown, final sweep) is in [aws-release-checklist.md](aws-release-checklist.md).

**Deploy briefly, then destroy.** The load balancer, Fargate task, database and public IPv4 addresses are billed while they exist, even when idle, so deploy only for testing or demonstrations and tear the stack down afterwards with `cdk destroy`. Before any deployment, set up AWS budget notifications and a billing-review routine in the account: they are external to this repository, which neither creates nor checks them, and they notify only. Teardown deletes the synthetic database and the secrets. The ECR repository is retained by the stack and must be deleted separately for a complete teardown, and the log group of one CDK helper function is also left behind (see [infrastructure/README.md](../infrastructure/README.md#teardown-and-cost)).

**Planned, not built.** Region `ap-southeast-1`, one small environment. Each item is added only when it is needed:

- HTTPS on a domain the owner controls, before any access beyond the owner.
- Automated delivery from GitHub Actions (image publishing, then deployment using GitHub OIDC rather than stored AWS keys).
- A small set of CloudWatch alarms.
- Production availability and backups for the database.

Cost is a design constraint: the plan avoids services that bill while idle unless they are required. See [engineering-readiness.md](engineering-readiness.md) for what is deliberately not yet in place.
