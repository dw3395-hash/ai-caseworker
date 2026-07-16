# Reentry Navigator product review

## Product thesis

Build a trusted reentry operating system, not merely a chat wrapper. Each
conversation should become a verified, owned action plan with deadlines,
resources, evidence, and a safe human escalation path.

## Architecture direction

```text
Clerk identity + organizations
            |
            v
API authorization boundary
            |
   +--------+---------+
   |                  |
Case workspace    AI orchestration
   |                  |
   +--------+---------+
            |
Verified resource directory + audit log
```

Keep identity in Clerk. Keep profiles, consent, cases, goals, tasks, notes,
documents, referrals, and audit events in an application database. Scope every
record to a user and, where applicable, an organization. Case managers receive
access through explicit assignments, never client-provided IDs.

## Build sequence

1. **Trust foundation:** authentication, organizations and roles, consent,
   audit events, cost limits, structured errors, and tests.
2. **Case workspace:** durable cases, 30/60/90-day plans, tasks, reminders,
   timelines, case-manager assignments, and exports.
3. **Verified help:** state and county resources with provenance, freshness
   dates, eligibility rules, citations, and a correction workflow.
4. **Human collaboration:** secure notes, referrals, appointment handoffs,
   supervisor review, and escalation playbooks.
5. **Program intelligence:** outcome dashboards, service gaps, referral
   completion, cohorts, and privacy-preserving exports.

## Non-negotiables

- Never rely on model memory for changing legal, benefits, or supervision rules.
- Separate user-authored facts, model suggestions, and verified source facts.
- Require consent and least-privilege access to sensitive reentry information.
- Make failed AI calls, stale resources, denied access, and escalation visible.
- Evaluate unsafe advice, hallucinated resources, prompt injection, crisis
  language, and cross-tenant access before production use.

## Immediate engineering backlog

- Split configuration, middleware, routes, services, and repositories as each
  area gains real behavior; avoid abstractions that only rename one function.
- Add PostgreSQL migrations with ownership and organization constraints.
- Store conversation summaries server-side instead of unlimited raw history.
- Add idempotency, cancellation, timeouts, request IDs, and cost budgets.
- Add CSP, per-user rate limits, redaction-aware logs, and alerts.
- Add unit, API, browser, accessibility, and AI behavior tests.
- Add CI for formatting, linting, tests, dependency review, and secret scanning.
