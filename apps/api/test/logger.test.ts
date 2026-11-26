/* ST-16 (SECURITY_ARCHITECTURE 14): the log holds no password, token, cookie, second factor or assistant prompt (PR-13);
   no full IP address; database errors without bound values; daily files with mode 600 and a retention. */
import { mkdtempSync, readdirSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Writable } from 'node:stream';
import { Body, Controller, Post } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { createApp } from '../src/app';
import { Public } from '../src/kernel/access';
import { Database } from '../src/kernel/db';
import { createLogger, DailyFileStream, pruneLogs, scrubIp, serializeError } from '../src/kernel/logger';
import { ZodPipe } from '../src/kernel/validation';
import { MODULES } from '../src/modules';

function memory() {
  const lines: string[] = [];
  const stream = new Writable({ write(chunk, _e, done) { lines.push(String(chunk)); done(); } });
  return { lines, logger: createLogger(stream, { proc: 'test' }) };
}

describe('log redaction (ST-16, PR-13)', () => {
  it('secrets never reach the log, at any of the first three levels', () => {
    const { lines, logger } = memory();
    logger.info({
      password: 'P-ONE', newPassword: 'P-TWO', token: 'T-ONE', csrfToken: 'T-TWO', code: '123456', recoveryCode: 'R-ONE',
      req: { headers: { cookie: 'C-ONE', authorization: 'A-ONE', 'x-csrf-token': 'X-ONE' } },
      ai: { prompt: 'PR-ONE', completion: 'CO-ONE', messages: [{ role: 'user', content: 'M-ONE' }] },
      deep: { a: { secret: 'S-THREE' } },
    }, 'probe');
    const out = lines.join('');
    for (const v of ['P-ONE', 'P-TWO', 'T-ONE', 'T-TWO', '123456', 'R-ONE', 'C-ONE', 'A-ONE', 'X-ONE', 'PR-ONE', 'CO-ONE', 'M-ONE', 'S-THREE']) expect(out).not.toContain(v);
    expect(out).toContain('[redacted]');
    expect(JSON.parse(lines[0]!)).toMatchObject({ level: 'info', proc: 'test', msg: 'probe' });
  });
  it('IP addresses are shortened', () => {
    expect(scrubIp('203.0.113.77')).toBe('203.0.113.0');
    expect(scrubIp('::ffff:198.51.100.9')).toBe('198.51.100.0');
    expect(scrubIp('2001:db8:85a3:8d3:1319:8a2e:370:7348')).toBe('2001:db8:85a3::');
    expect(scrubIp(undefined)).toBeUndefined();
  });
  it('database errors lose their values and statement', () => {
    const e = Object.assign(new Error("Duplicate entry 'ali@example.com' for key 'uq'"), { code: 'ER_DUP_ENTRY', sql: 'INSERT ... ali@example.com', sqlMessage: "Duplicate entry 'ali@example.com' for key 'uq'" });
    const s = JSON.stringify(serializeError(e));
    expect(s).not.toContain('ali@example.com');
    expect(s).toContain('ER_DUP_ENTRY');
  });
});

describe('log files', () => {
  it('one file per day, readable by the owner only, pruned after the retention', () => {
    const dir = mkdtempSync(join(tmpdir(), 'pax-log-'));
    const logger = createLogger(new DailyFileStream(dir, 'api'), {});
    logger.info('hello');
    const today = `api-${new Date().toISOString().slice(0, 10)}.log`;
    expect(readdirSync(dir)).toEqual([today]);
    expect(statSync(join(dir, today)).mode & 0o777).toBe(0o600);
    const old = join(dir, 'api-2020-01-01.log'); writeFileSync(old, 'x');
    utimesSync(old, new Date('2020-01-02'), new Date('2020-01-02'));
    expect(pruneLogs(dir)).toEqual(['api-2020-01-01.log']);
    expect(readdirSync(dir)).toEqual([today]);
  });
});

@Controller('v1/search/logprobe')
class LogProbe {
  @Post() @Public()
  take(@Body(new ZodPipe(z.object({ email: z.string(), password: z.string() }))) b: { email: string }) { return { ok: b.email.length > 0 }; }
}

describe('request lines', () => {
  it('carry id, path and status; no body, no query string, no IP', async () => {
    const { lines, logger } = memory();
    const probe = { manifest: { id: 'search', version: '0.0.0', kind: 'shared-service', tablePrefix: 'srch_', entitlement: null, permissions: [] }, controllers: [LogProbe] };
    const { app } = await createApp({ modules: [...MODULES, probe as never], database: new Database(() => { throw new Error('no db'); }), logger, logError: () => undefined, release: 'test' });
    const http = app.getHttpAdapter().getInstance();
    await http.ready();
    const res = await http.inject({ method: 'POST', url: '/v1/search/logprobe?ref=QUERY-SECRET', payload: { email: 'someone@example.com', password: 'BODY-SECRET' }, remoteAddress: '203.0.113.77' });
    expect(res.statusCode).toBe(201);
    await app.close();
    const out = lines.join('');
    const line = lines.map((l) => JSON.parse(l)).find((l) => l.msg === 'request');
    expect(line).toMatchObject({ method: 'POST', path: '/v1/search/logprobe', status: 201 });
    expect(typeof line.requestId).toBe('string');
    for (const v of ['BODY-SECRET', 'someone@example.com', 'QUERY-SECRET', '203.0.113.77']) expect(out).not.toContain(v);
  });
});
