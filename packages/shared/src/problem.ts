/* Problem details for HTTP APIs (RFC 9457; API_STRATEGY). Every error response uses this shape
   with Content-Type application/problem+json. Messages never include stack traces or SQL. */
import { z } from 'zod';

export const problemSchema = z.object({
  type: z.string(),
  title: z.string(),
  status: z.number().int().min(400).max(599),
  detail: z.string().optional(),
  instance: z.string().optional(),
  requestId: z.string(),
  /* Field-level validation issues */
  errors: z.array(z.object({ path: z.string(), message: z.string() })).optional(),
});
export type Problem = z.infer<typeof problemSchema>;

export const PROBLEM_TYPES = {
  validation: 'https://pax-parmis.fr/problems/validation',
  unauthenticated: 'https://pax-parmis.fr/problems/unauthenticated',
  forbidden: 'https://pax-parmis.fr/problems/forbidden',
  notFound: 'https://pax-parmis.fr/problems/not-found',
  conflict: 'https://pax-parmis.fr/problems/conflict',
  rateLimited: 'https://pax-parmis.fr/problems/rate-limited',
  internal: 'https://pax-parmis.fr/problems/internal',
} as const;
