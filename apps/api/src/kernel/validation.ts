/* Zod validation for request bodies and queries: contracts live in @pax/shared and are the same
   ones the web app and (later) AI tools use, so there is one definition per input (PR-03, R-01). */
import { type PipeTransform } from '@nestjs/common';
import type { ZodType } from 'zod';

export class ZodPipe<T> implements PipeTransform<unknown, T> {
  constructor(private readonly schema: ZodType<T>) {}
  transform(value: unknown): T {
    /* Throws ZodError, mapped to a 400 problem by ProblemFilter */
    return this.schema.parse(value);
  }
}
