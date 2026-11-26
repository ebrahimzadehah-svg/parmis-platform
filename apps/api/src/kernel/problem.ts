/* Global error mapping to RFC 9457 problem details (API_STRATEGY). Internal errors never leak
   stack traces, SQL or messages; they are logged with the request id instead. */
import { type ArgumentsHost, Catch, type ExceptionFilter, HttpException } from '@nestjs/common';
import { PROBLEM_TYPES, type Problem } from '@pax/shared';
import { ZodError } from 'zod';
import { contextOf } from './request-context';

const TYPE_BY_STATUS: Record<number, { type: string; title: string }> = {
  400: { type: PROBLEM_TYPES.validation, title: 'Invalid request' },
  401: { type: PROBLEM_TYPES.unauthenticated, title: 'Authentication required' },
  403: { type: PROBLEM_TYPES.forbidden, title: 'Not allowed' },
  404: { type: PROBLEM_TYPES.notFound, title: 'Not found' },
  409: { type: PROBLEM_TYPES.conflict, title: 'Conflict' },
  429: { type: PROBLEM_TYPES.rateLimited, title: 'Too many requests' },
};

export type ErrorLogger = (requestId: string, err: unknown) => void;

/* An error with a specific problem type, e.g. 403 module-not-entitled (SUBSCRIPTION_MODEL 3-3) */
export class ProblemException extends HttpException {
  constructor(status: number, readonly slug: string, readonly title: string, readonly headers: Record<string, string> = {}, readonly errors?: Problem['errors']) {
    super(title, status);
  }
}

@Catch()
export class ProblemFilter implements ExceptionFilter {
  constructor(private readonly logError: ErrorLogger) {}

  catch(err: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const req = http.getRequest();
    type R = { header(n: string, v: string): R; send(body: string): void };
    const reply = http.getResponse<{ status(code: number): R }>();
    let requestId = 'unknown';
    try { requestId = contextOf(req).requestId; } catch { /* context hook not reached */ }

    const problem = toProblem(err, requestId);
    if (problem.status >= 500) this.logError(requestId, err);
    let r = reply.status(problem.status).header('content-type', 'application/problem+json');
    if (err instanceof ProblemException) for (const [k, v] of Object.entries(err.headers)) r = r.header(k, v);
    r.send(JSON.stringify(problem));
  }
}

export function toProblem(err: unknown, requestId: string): Problem {
  if (err instanceof ZodError) {
    return {
      ...TYPE_BY_STATUS[400]!, status: 400, requestId,
      errors: err.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
    };
  }
  if (err instanceof ProblemException) {
    return { type: `https://pax-parmis.fr/problems/${err.slug}`, title: err.title, status: err.getStatus(), requestId, ...(err.errors ? { errors: err.errors } : {}) };
  }
  if (err instanceof HttpException) {
    const status = err.getStatus();
    /* Forbidden on a record of another tenant is answered as 404 by the data layer (TENANCY_MODEL section 6) */
    const known = TYPE_BY_STATUS[status];
    if (known) return { ...known, status, requestId };
    if (status < 500) return { type: PROBLEM_TYPES.validation, title: 'Request failed', status, requestId };
  }
  return { type: PROBLEM_TYPES.internal, title: 'Internal error', status: 500, requestId };
}
