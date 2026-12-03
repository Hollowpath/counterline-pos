# Deployment verification, 2026-12-03

A dated record of a second temporary AWS deployment, of commit `2f493c8`, and a short manual check made against it. The environment was destroyed afterwards; nothing described here is running. This is evidence about that single run, not a claim about production readiness, availability or security. It sits alongside the earlier [2026-10-31 record](deployment-verification-2026-10-31.md), which is unchanged. See also [engineering-readiness.md](engineering-readiness.md).

## Scope

- **Source:** commit `2f493c8`, image tag `2f493c8`, region `ap-southeast-1`.
- **Image digest:** `sha256:1ce1f1ae19615f6ae4045c8f88aa5ca3dbe875cc50c7bbea0e6fd4840454dce9`.
- **Method:** the first-deployment path in [aws-release-checklist.md](aws-release-checklist.md) (section 5a), run by hand by the owner in an already bootstrapped region with no active Counterline stack or ECR repository (the CDK toolkit stack and an older helper log group were present): paused stack, image push, secret write, first-run bootstrap, then bootstrap off.
- **Conditions:** HTTP only, reachable only from the owner's single `/32` address, one Fargate task, synthetic data and disposable logins. No URL, address, account identifier, resource identifier or credential is recorded here.

## Bootstrap sequence

1. With bootstrap enabled, the first start created the head-office account and the manager account for the existing outlet.
2. Bootstrap was then disabled and the bootstrap references removed from the container definition. Head-office sign-in was confirmed after that deployment.
3. The current secret value was trimmed to its two runtime keys, `pinPepper` and `jwtSecret`, and a new deployment was forced.
4. The replacement ECS task was reported `UP`, and a screenshot of the authenticated dashboard was supplied as evidence. That screenshot is not reproduced here, and the record does not claim a separate sign-in was made after the trimmed-secret deployment.

The earlier secret version, which held the bootstrap credentials, is retained by Secrets Manager until the secret is deleted. Only synthetic, temporary credentials were used (see [configuration.md](configuration.md)).

## Manual smoke check

One order was taken at the till and then viewed in both places by hand. This was not a scripted run.

- **Till:** a closed order for one WSP Cheese item showed RM16.00 paid and RM0.00 remaining.
- **Head office:** the dashboard showed one order, one item sold and RM16.00 net sales for Outlet 1 on 3 December.
- **Payment method:** both showed DuitNow QR as the recorded payment method.

The payment method is a value the till records against the order. No payment gateway or bank was contacted and no QR payment was processed; the check says nothing about payment integrations. It is also a different check from the cash-only browser run in the October record: one manually entered order, one payment method, one outlet.

## Teardown

- The stack reached `DELETE_COMPLETE`.
- The retained ECR repository was deleted.
- The CloudWatch log group left by the CDK helper function for this run was deleted.
- A final sweep of the resources checked listed only the older helper log group from the October deployment, which was still present at the end of the sweep.

Billing was not verified here.

## What this does not show

- No negative cases, report reconciliation, receipt or audit-table inspection, or concurrency.
- One order and two views of it, one outlet, over plain HTTP from one address. It says nothing about performance, availability, cost or security.
- Nothing about payment processing: no payment provider was involved.
