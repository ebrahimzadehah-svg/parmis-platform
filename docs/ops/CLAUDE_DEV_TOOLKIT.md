# Claude Code development toolkit for PAX (AUD #11)

Status 1405/09/22 (2026-12-13). Owner's rule: install only what helps the code, costs nothing and does not slow the work. Project scope only; nothing at user level; no paid service, no credential, no new hook. Everything below loads only when called, so a normal session is not slowed.

## Installed (`.claude/settings.json`)

The settings declare Anthropic's official marketplace `anthropics/claude-plugins-official` (Apache-2.0) and enable two of its plugins. A session that starts in this folder offers to install them; then they appear in `/plugin`.

| Plugin | What it adds | Use in PAX |
|---|---|---|
| `frontend-design` (Anthropic) | one skill: design guidance for building UI | new screens and the website; DESIGN.md and ADR-017 win where they differ |
| `pr-review-toolkit` (Anthropic) | `/review-pr` and on-demand agents: code-reviewer, silent-failure-hunter, type-design-analyzer, pr-test-analyzer, comment-analyzer, code-simplifier | review of a change before commit |

## PAX agents (`.claude/agents/`), read-only or report-only

| Agent | Tools | When |
|---|---|---|
| `pax-architecture` | Read, Grep, Glob | before a new module or a cross-module change |
| `pax-ui-ux` | Read, Grep, Glob | application screens against the PAX design system |
| `pax-marketing-website` | Read, Grep, Glob, Bash (build/test only) | `apps/site`: story, film, motion, mobile, SEO, performance |
| `pax-security-privacy` | Read, Grep, Glob | auth, tenant isolation, API, secrets, privacy; private reports only |

None commits, pushes, releases, merges or resets data. Trial runs on real code (2026-12-13): the UI/UX agent found a dark-mode contrast fault and Persian letter-spacing in `packages/ui/src/blocks/case.tsx`; the security agent reviewed the kernel access guard and outbound HTTP with no critical or high finding. Line numbers were verified by hand.

## Not installed

| Tool | Decision | Reason |
|---|---|---|
| `code-review` plugin | already covered | built-in `/code-review` |
| `code-simplifier` plugin | already covered | built-in `/simplify`, and the same agent is in `pr-review-toolkit` |
| `feature-dev` plugin | not needed | overlaps the built-in Explore/Plan agents and `pr-review-toolkit`'s reviewer |
| Playwright MCP | already covered | `@playwright/test` (tests/e2e*) and the built-in browser pane; visual regression via `toHaveScreenshot` |
| PAX code-quality and QA agents | not needed | covered by `pr-review-toolkit`, `/simplify` and the ADR-051 test process |
| `security-guidance` | not installed | hooks on every edit, turn end and commit; Opus reviews on the owner's account (usage, slower turns); ~450 MB SDK |
| Context7 MCP | not installed | third-party hosted service, account sign-in, data leaves the machine |
| GitHub MCP | not installed | needs a GitHub token; policy is no GitHub credentials in the shell |
| Figma MCP | not installed | needs a Figma account; PAX has no Figma files |
| `superpowers` | rejected | start-of-session hook that routes all work through its own workflow; conflicts with CLAUDE.md and ADR-051 |
