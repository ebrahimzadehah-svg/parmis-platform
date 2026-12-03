# Dependency-security policy

Adopted 2026-12-03 in answer to AUD-005.

## What a green build means

A green build means the dependency-security gate passed. It **does not** mean the software is free of vulnerabilities. It means only that no **known** high or critical advisory affects a **production** dependency, or that each such advisory is covered by a valid exception.

## The gate

The gate is `tools/qa/deps-gate.mjs`. It runs `npm audit --omit=dev` and gives one of three outcomes:

| Outcome | Exit | Meaning | Effect |
|---|---|---|---|
| `pass` | 0 | No high/critical advisory without a valid exception | The build continues |
| `blocked` | 1 | A high or critical advisory in a production dependency, with no valid exception | The build fails (CI) |
| `no-scan` | 2 | The audit could not run or gave no readable result | The build fails; it is never read as "no findings" |

Where it runs:
- **In CI**, on every push and pull request (`.github/workflows/ci.yml`). The `deps-gate` artifact is kept 30 days.
- **In the release evidence** (`tools/qa/readiness.mjs`, field `dependencies`), shown in the owner console's readiness page.

Its rules are tested by `tools/qa/test/deps-gate.test.mjs`:
- pass;
- blocked;
- valid exception;
- expired exception;
- exception too long or without an owner;
- failed scan.

A mutation check counted only "critical" as blocking; the tests failed as expected.

## Severity and scope

- **Blocking:** high and critical advisories in production dependencies (`--omit=dev`). That is what runs on the server and in the user's browser.
- **Not blocking:**
  - Moderate and low advisories are reviewed at the monthly dependency update.
  - Development-only dependencies (build, test tools) are reviewed at the same update. They do not ship.
- **Exploitability:** it is judged per advisory. If an advisory is not reachable in PAX (for example, an affected function PAX never calls), or is mitigated, the case goes in an exception with the reasoning, not in a silent override.

## Exceptions

Exceptions live in `docs/security/DEPENDENCY_EXCEPTIONS.json`. Each one must have:
- the advisory id and package;
- the reason (why it is not exploitable here, or what mitigates it);
- an **accountable owner**;
- `approvedOn` and `until` dates, at most **90 days** apart.

An expired or incomplete exception covers nothing. Renewing an exception means a new review. Exceptions for a **commercial (Production) release** are approved by the owner.

## Commercial releases

A Production release requires a `pass` from the gate within 24 hours of the release, recorded in the release evidence. Staging releases record the gate outcome but are not stopped by it, so that a fix can be tested on staging.

## Limits

`npm audit` knows only advisories published in the npm advisory database. It does not detect unknown flaws, malicious packages without an advisory, or licence problems. An independent scanner, and dependency pinning for supply-chain integrity, are possible later additions. They are not adopted now: either can mean a new service or cost, which needs the owner's approval.

## State on adoption

On 2026-12-03, `npm audit --omit=dev` reported 0 advisories at every level. The gate's outcome was `pass`.
