# UI/UX Acceptance Criteria (mandatory for every professional workspace)

- **Status:** adopted with the design review (2026-11-27), together with the experience gate of [EXPERIENCE_PLAN](../strategy/EXPERIENCE_PLAN.md) §8 and the parity gate of ROADMAP §4-2.
- **Rule:** a screen is not complete because it renders, connects to the database, passes tests or supports CRUD. It is complete when it passes the checks below in a **representative workflow**, and the findings are written down.

| # | Criterion | How it is checked | Target |
|---|---|---|---|
| 1 | Visual hierarchy | Reviewer names the primary action and the key figure within 5 s | Yes, for every screen |
| 2 | Information density | Template density respected (executive / operational / specialist); no empty cards with zeros | Checklist |
| 3 | Navigation efficiency | Clicks from home to the task for the top 5 tasks of the role | ≤ 3 clicks or one ⌘K search |
| 4 | Discoverability | New user finds the main action without help in a moderated test | 4 of 5 testers |
| 5 | Interaction efficiency | Keyboard path for daily tasks in specialist workspaces; bulk actions where people repeat | Documented shortcuts work |
| 6 | Productivity | Representative workflow timed against the legacy app or the benchmark | Equal or faster |
| 7 | Accessibility | WCAG 2.2 AA: contrast, focus visible, keyboard only, screen-reader labels, reduced motion | axe-core clean + manual keyboard pass |
| 8 | Responsive | Desktop 1280–1920, tablet 768–1279, mobile 360–767 with a mobile-first task where relevant | No horizontal page scroll; core task possible |
| 9 | Localisation | fa (RTL), en, fr; mixed direction (codes, amounts, dates, tags) isolated; Persian calendar and digits | Reviewed in all three |
| 10 | Specialist suitability | Domain expert or legacy parity inventory signs the workflow | Parity inventory complete |
| 11 | Performance | Interaction response; list of 10,000 rows; schedule of 5,000 activities | < 100 ms input response, < 1 s data view on staging (measured, not claimed) |
| 12 | Consistency | Uses PAX design-system components and tokens only | No ad-hoc colours or components |
| 13 | Honesty | Concept and planned features labelled; no fictional figures in real consoles | Checklist |
| 14 | Empty, error, loading states | Each has a message and a next step | Checklist |

**Record:** for each workspace, a short usability note (what was tested, by whom, findings, limitations) is added to the module's design document. Compliance and performance claims are made only after measurement.
