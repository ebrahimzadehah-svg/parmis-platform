/* Lessons learned and safety alerts (ADR-047 phase 5b; docs/architecture/LESSONS_LEARNED_AND_SAFETY_ALERTS.md).
   A lesson says what happened, why, what was learnt and what others should do; a safety alert is the urgent kind,
   sent at once to the people who run the same work. Both are written as a draft, reviewed, and published by a manager
   of the safety records (in the profiles that require it, by someone other than its author); the publisher confirms
   that no person can be recognised from it. Publishing sends it to its audience; when it asks for acknowledgment,
   each person confirms they have read it by a date, and those who have not are reminded. A published lesson is not
   edited: it is withdrawn with its reason, and a corrected one published. Pure rules, no I/O. */

export const LESSON_KINDS = ['lesson', 'alert'] as const;
export type LessonKind = (typeof LESSON_KINDS)[number];
export const LESSON_STATES = ['draft', 'review', 'published', 'withdrawn'] as const;
export type LessonState = (typeof LESSON_STATES)[number];
export const LESSON_URGENCY = ['routine', 'important', 'critical'] as const;
export type LessonUrgency = (typeof LESSON_URGENCY)[number];
export type LessonStep = 'submit' | 'return' | 'publish' | 'withdraw';

export interface LessonFacts {
  state: LessonState;
  author: boolean;
  /* manages the safety records where the lesson comes from */
  manage: boolean;
  /* its audience is set: the whole company, or at least one place */
  hasAudience: boolean;
  /* the publisher confirms that nobody can be recognised from it */
  anonymised: boolean;
  /* the profile asks for someone other than the author to publish (hse.independent-verification) */
  independent: boolean;
}
export type LessonIssue = 'not-allowed' | 'state' | 'audience' | 'anonymise' | 'self-approval';

export function checkLessonStep(step: LessonStep, f: LessonFacts): LessonIssue | null {
  switch (step) {
    case 'submit':
      if (!(f.author || f.manage)) return 'not-allowed';
      if (f.state !== 'draft') return 'state';
      return f.hasAudience ? null : 'audience';
    case 'return': return !f.manage ? 'not-allowed' : f.state !== 'review' ? 'state' : null;
    case 'publish':
      if (!f.manage) return 'not-allowed';
      if (f.state !== 'review') return 'state';
      if (!f.hasAudience) return 'audience';
      if (f.independent && f.author) return 'self-approval';
      return f.anonymised ? null : 'anonymise';
    case 'withdraw': return !f.manage ? 'not-allowed' : f.state !== 'published' ? 'state' : null;
  }
}
export const lessonTarget = (step: LessonStep): LessonState =>
  step === 'submit' ? 'review' : step === 'return' ? 'draft' : step === 'publish' ? 'published' : 'withdrawn';

/* the days given to read it: an alert is read at once, a lesson within two weeks; the company may choose others */
export function defaultAckDays(kind: LessonKind, urgency: LessonUrgency): number {
  if (kind === 'alert') return urgency === 'critical' ? 1 : urgency === 'important' ? 2 : 5;
  return urgency === 'critical' ? 3 : 14;
}

export interface AckSummary { total: number; acknowledged: number; pending: number; late: number; rate: number | null; overdue: boolean }
/* who has read it, by its date: "late" are those who read it after the date, "pending" those who still have not */
export function ackSummary(recipients: readonly string[], acks: readonly { userId: string; at: string }[], due: string | null, today: string): AckSummary {
  const who = new Set(recipients);
  const done = acks.filter((a) => who.has(a.userId));
  const late = due ? done.filter((a) => a.at.slice(0, 10) > due).length : 0;
  const pending = who.size - new Set(done.map((a) => a.userId)).size;
  return { total: who.size, acknowledged: who.size - pending, pending, late, rate: who.size ? Math.round(((who.size - pending) / who.size) * 100) : null, overdue: !!due && today > due && pending > 0 };
}

/* hints, not a judgement: an e-mail address or a phone number in a text that is about to be shared widely. The
   publisher still confirms; names cannot be recognised by a rule and are left to the person. */
export type PersonalHint = 'email' | 'phone';
export function personalDataHints(...texts: (string | null | undefined)[]): PersonalHint[] {
  const t = texts.filter(Boolean).join('\n');
  const out: PersonalHint[] = [];
  if (/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i.test(t)) out.push('email');
  if (/(?:\+|00)?\d[\d\s().-]{7,}\d/.test(t.replace(/\b\d{4}-\d{2}-\d{2}\b/g, ''))) out.push('phone');
  return out;
}

/* where a lesson applies: the same activities or hazards (simple shared tags), so the people who run the same work
   find it. Tags are compared without case or surrounding spaces. */
export const normaliseTags = (tags: readonly string[]) => [...new Set(tags.map((t) => t.trim().toLowerCase()).filter(Boolean))].slice(0, 20);
export const sharesTag = (a: readonly string[], b: readonly string[]) => { const s = new Set(normaliseTags(a)); return normaliseTags(b).some((t) => s.has(t)); };

/* follow-up of the reading: on its date those who have not read it are reminded; three days later once more, and the
   publisher hears how many still have not. Each stage once (the key of the last is kept). */
export function ackFollowUp(due: string, today: string, last: string | null): { stage: 'due' | 'late'; key: string } | null {
  const d = Math.round((Date.parse(`${today}T12:00:00Z`) - Date.parse(`${due}T12:00:00Z`)) / 86_400_000);
  if (d < 0) return null;
  const out = d < 3 ? { stage: 'due' as const, key: `due:${due}` } : { stage: 'late' as const, key: `late:${due}` };
  return out.key !== last ? out : null;
}
