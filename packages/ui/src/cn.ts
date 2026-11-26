/** Minimal class joiner (shadcn's `cn` without tailwind-merge: components avoid conflicting defaults instead). */
export function cn(...parts: Array<string | false | null | undefined | 0>): string {
  return parts.filter(Boolean).join(' ');
}
