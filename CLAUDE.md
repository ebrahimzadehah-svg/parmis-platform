# PAX — development instructions (read at the start of every session)

## Independent technical audit (owner's permanent policy, 1405/09/11 — 2026-12-02)

ChatGPT is the independent, **comment-only** technical auditor of PAX, appointed by the owner. GitHub is the official channel: https://github.com/ebrahimzadehah-svg/parmis-platform (issues titled `AUD-…`, and PR review comments).

- **At the start of each development session**, check the open audit issues and new review comments. **After each significant implementation milestone**, check again for new findings.
- **Evaluate every finding independently** against the actual code, architecture, business requirements and evidence. Do not implement suggestions blindly.
- **Answer in the issue or review thread itself**, with one of: Accepted, Already addressed, Alternative proposed, Deferred (with the phase), Rejected (with evidence). Cite commits, files, ADRs and test results.
- **Implement accepted improvements** when appropriate. Keep the architectural principles and the quality gates (ADR-051, ADR-053).
- **Escalate to the owner only:** material strategic disagreements, destructive changes, new costs, or significant business or security risks. Routine technical disagreements are not escalated.
- **Roles stay separate:** the auditor never edits code, docs, the database or branches, and never merges or deploys. Claude remains responsible for implementation, technical decisions, tests and documentation. Audit recommendations are advisory and do not block development.
- **Public issues:** no secrets, customer data or exploitable security details.
- **QA company for the auditor:** the auditor tests only in the isolated staging company `qa-audit` (`docs/qa/QA_TENANT.md`), with its own staging gate user `qa-auditor`. Rebuild it with `tools/deploy/api-staging.sh demo qa-reset` only when the owner or the auditor asks; releases never reset it. Never put its passwords in GitHub or the repository.
- **Practical note:** this Mac has no `gh` CLI and no GitHub credentials in the shell. Issues are read and answered through the built-in browser, where the owner is signed in to GitHub. Pushes go through GitHub Desktop (Fetch origin, then Push origin).

## Standing rules (details in DECISION_LOG.md and docs/quality)

- Explanations and reports to the owner are in **Persian**, in plain language, whatever language the owner writes in.
- **Staging first.** No Production release, new paid service, destructive data change or change of commercial scope without the owner's explicit approval.
- Routine technical decisions inside an approved architecture need no new approval. Document the important ones (ADR or the design document).
- **Quality (ADR-051, permanent after ADR-053).** Before reporting, test every changed page as an auditor would: links, buttons and tabs, automated and mutation-checked. Each module's main lifecycle needs a browser test, preferably on real Staging. Each defect is recorded in `docs/quality/DEFECT_REGISTER.md` with a regression test. Release with `tools/deploy/api-staging.sh release`.
- The tender module is built last, with the owner. Charts go only through the viz layer. Never copy other products or the text of standards.
