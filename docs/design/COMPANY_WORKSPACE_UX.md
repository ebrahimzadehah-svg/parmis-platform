# Company Workspace UX (Business Command Center)

- **Status:** proposal (2026-11-27), extends [EXPERIENCE_PLAN](../strategy/EXPERIENCE_PLAN.md) §2–4 (audit of the current app and the new structure). Preview screens 3, 4, 5, 9 and 11 in `apps/design-review`.
- **Principle:** the company workspace answers "what needs me now, and how is the business doing" for every role, and works for companies without projects or a head office (ADR-006). Company Core is always present; Advanced Company Management stays optional (ADR-029).

## 1. Areas

| Area | Content |
|---|---|
| My day (home) | Task feed first: approvals waiting with due state, my projects with health, this week's milestones and activities, exceptions (late critical work, open NCRs, documents awaiting client response), team activity; then widgets (S-curve, KPIs); Ask PAX prompt; customise panel |
| Approvals | Role workspace: tiles that filter the list, tabs by kind, list and detail side by side, workflow stepper with authority limit, actions with reasons, bulk approve with totals, separation-of-duties notice |
| Inbox and notifications | Everything addressed to me, read state, snooze (planned) |
| Projects | Cards with health, progress against plan, SPI/CPI, next milestone; only projects the user may see |
| Modules | Entitled modules the user may use; launcher for the rest (active / available to add / coming soon) |
| Organisation | Legal entities, units, people (administrators) |
| Reports and documents | Company-level reports and document registers of entitled modules |
| Company settings | Roles and access, approval flows, organisation, forms, notifications — administrators only |

## 2. Rules

1. No project or head office is required; project items appear only when projects exist and the user may see one.
2. A module the company does not have never shows data or fake indicators; it appears only in the launcher as "available to add".
3. Every widget enforces the same tenant, role and scope checks as the API it reads.
4. Plain language: "where" instead of "scope", "role" instead of "template", explanations next to any technical term administrators must use.

## 3. Roles and access (screen 11)

Role list (template vs custom, member counts) · permission matrix by module with sensitive permissions marked and unsaved-change bar · members of the role and where they hold it · effective access checker with the reason path (role → where → individual exception) · template update proposal for an edited role (ADR-031).
