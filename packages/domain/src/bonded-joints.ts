/* AUD-RD #46 (docs/research/rnd/WORK-FRONTS-WF4.md §14): adhesive-bonded GRE/GRP joints. The joint keeps its identity;
   each attempt is kept (a rejected one is never overwritten) under an adopted method revision whose numbers (the
   allowed time from mix to application, the cure band, holding time, largest gap, uncertainty and channels) are the
   project's, from the approved manufacturer instruction, with their source: the code holds none, and metallic welding
   rules are never applied by analogy. The cure record is judged by the same engine as heat treatment (reviewTrace).
   Pure rules, no I/O. */

/* the time from mix to application, from two instants with their offsets: within the method's window, outside it, or
   invalid (missing, without an offset, or the application before the mix) */
export function mixWindow(mixAt: string | null | undefined, appliedAt: string | null | undefined, windowMin: number): { verdict: 'within' | 'outside' | 'invalid'; minutes: number | null } {
  const zoned = (s: string | null | undefined) => !!s && /(Z|[+-]\d{2}:?\d{2})$/i.test(s.trim()) && Number.isFinite(Date.parse(s));
  if (!zoned(mixAt) || !zoned(appliedAt)) return { verdict: 'invalid', minutes: null };
  const m = Math.round((Date.parse(appliedAt!) - Date.parse(mixAt!)) / 600) / 100;
  if (m < 0) return { verdict: 'invalid', minutes: m };
  return { verdict: m <= windowMin ? 'within' : 'outside', minutes: m };
}

/* the adhesive kit against the method: the exact series and kit code of the adopted method, not expired on the day it
   is used (not the day it is entered); anything unknown holds. No brand is equivalent to another */
export function kitIssues(kit: { series?: string | null; kitCode?: string | null; expiresOn?: string | null }, method: { series: string; kitCode: string }, useDay: string): ('series' | 'kit' | 'expired' | 'unknown-expiry')[] {
  const out: ('series' | 'kit' | 'expired' | 'unknown-expiry')[] = [];
  const norm = (s: string | null | undefined) => (s ?? '').trim().toUpperCase();
  if (norm(kit.series) !== norm(method.series)) out.push('series');
  if (norm(kit.kitCode) !== norm(method.kitCode)) out.push('kit');
  if (!kit.expiresOn) out.push('unknown-expiry');
  else if (kit.expiresOn < useDay) out.push('expired');
  return out;
}

/* joints, not attempts: a joint counts once when one of its attempts is accepted */
export function acceptedJoints(attempts: readonly { joint: string; accepted: boolean }[]): number {
  return new Set(attempts.filter((a) => a.accepted).map((a) => a.joint)).size;
}
