/* Work fronts WF-1a: the board, crews, packages, scope, readiness and release (WorkFrontsService checks the rights). */
import { Body, Controller, Get, HttpCode, Inject, Param, Post, Put, Query } from '@nestjs/common';
import { z } from 'zod';
import { RNC_REASONS, type RncReason } from '@pax/domain';
import type { RequestContext } from '@pax/shared';
import { Authenticated } from '../../../kernel/access';
import { Ctx } from '../../../kernel/request-context';
import { ZodPipe } from '../../../kernel/validation';
import { WorkFrontsService } from '../application/work-fronts.service';
import { WeldingService } from '../application/welding.service';
import { SteelService } from '../application/steel.service';
import { FlangesService } from '../application/flanges.service';
import { BondedService } from '../application/bonded.service';
import { CablesService } from '../application/cables.service';

const uuid = z.string().uuid();
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const text = (max: number) => z.string().trim().max(max);
const version = z.number().int().min(0);
const kind = z.enum(['drawings', 'materials-list', 'materials', 'tools', 'scaffold', 'permit', 'predecessor', 'method', 'crew', 'other']);

@Controller('site')
export class WorkFrontsController {
  constructor(@Inject(WorkFrontsService) private readonly wf: WorkFrontsService, @Inject(CablesService) private readonly cab: CablesService, @Inject(WeldingService) private readonly weld: WeldingService, @Inject(SteelService) private readonly steel: SteelService, @Inject(FlangesService) private readonly flg: FlangesService, @Inject(BondedService) private readonly bond: BondedService) {}

  @Get('projects/:id/work-fronts') @Authenticated()
  board(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Query(new ZodPipe(z.strictObject({ from: date, weeks: z.coerce.number().int().min(1).max(12).default(4) }))) q: { from: string; weeks: number }) { return this.wf.board(ctx, id, q); }
  @Post('projects/:id/work-fronts/evaluate') @Authenticated() @HttpCode(200)
  evaluate(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string) { return this.wf.evaluate(ctx, id); }
  /* WF-3: the cable schedule (import a revision, read it) and a package's cutting plan (propose, prepare, approve) */
  @Post('projects/:id/cables/import') @Authenticated() @HttpCode(201)
  importCables(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(z.strictObject({ workItemId: uuid, docRef: text(120).nullable().optional(),
    rows: z.array(z.strictObject({ tag: z.string().trim().min(1).max(80), from: text(80).nullable().optional(), to: text(80).nullable().optional(), size: z.string().trim().min(1).max(40), route: text(300).nullable().optional(), system: text(80).nullable().optional(), design: z.number().min(0).max(100_000) })).min(1).max(5000),
    rules: z.strictObject({ slack: z.number().min(0).max(0.5).optional(), tailFrom: z.number().min(0).max(50).optional(), tailTo: z.number().min(0).max(50).optional(), minRemnant: z.number().min(0).max(1000).optional(), trim: z.number().min(0).max(10).optional(), longestDrum: z.number().positive().max(100_000).optional() }).nullable().optional() }))) b: Parameters<CablesService['importSchedule']>[2]) { return this.cab.importSchedule(ctx, id, b); }
  @Get('projects/:id/cables') @Authenticated()
  cables(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Query(new ZodPipe(z.strictObject({ workItemId: uuid }))) q: { workItemId: string }) { return this.cab.cables(ctx, id, q.workItemId); }
  @Post('cables/:id/cut') @Authenticated() @HttpCode(200)
  recordCut(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(z.strictObject({ unitId: uuid, marks: z.strictObject({ before: z.number().min(0).max(1e7), after: z.number().min(0).max(1e7) }).nullable().optional(), typed: z.strictObject({ length: z.number().positive().max(100_000), reason: z.string().trim().min(5).max(300) }).nullable().optional() }))) b: { unitId: string; marks?: { before: number; after: number } | null; typed?: { length: number; reason: string } | null }) { return this.cab.recordCut(ctx, id, b); }
  /* WF-3d: the project's insulation acceptance and test part of a cable work; a test on site and a cable's tests */
  @Put('projects/:id/cables/settings') @Authenticated() @HttpCode(204)
  async cableSettings(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(z.strictObject({ workItemId: uuid, testComponentId: uuid.nullable(), insulationMin: z.number().positive().max(1e7).nullable(), testVoltage: z.number().int().positive().max(100_000).nullable(), source: text(200).nullable().optional(), instrumentRequired: z.boolean().optional() }))) b: Parameters<CablesService['saveSettings']>[2]) { await this.cab.saveSettings(ctx, id, b); }
  @Post('cables/:id/tests') @Authenticated() @HttpCode(201)
  recordTest(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(z.strictObject({ voltage: z.number().positive().max(100_000), readings: z.array(z.number().min(0).max(1e9)).min(1).max(60), qualifiers: z.array(z.enum(['>', '<']).nullable()).max(60).nullable().optional(), instrument: text(120).nullable().optional(), note: text(500).nullable().optional() }))) b: Parameters<CablesService['recordTest']>[2]) { return this.cab.recordTest(ctx, id, b); }
  @Get('projects/:id/cables/shortage') @Authenticated()
  cableShortage(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Query(new ZodPipe(z.strictObject({ workItemId: uuid }))) q: { workItemId: string }) { return this.cab.shortage(ctx, id, q.workItemId); }
  @Get('cables/:id/tests') @Authenticated()
  cableTests(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string) { return this.cab.tests(ctx, id); }
  /* WF-4a: piping: the classes of the lines, the lines, the weld list, welders and their qualifications, a weld recorded */
  @Get('projects/:id/piping') @Authenticated()
  piping(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string) { return this.weld.setup(ctx, id); }
  @Put('projects/:id/piping/classes') @Authenticated() @HttpCode(200)
  pipeClass(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(z.strictObject({ code: z.string().trim().min(1).max(20), processes: z.array(z.string().trim().min(2).max(10)).min(1).max(4), material: z.string().trim().min(1).max(20),
    ndtBw: z.number().min(0).max(100).nullable().optional(), ndtOther: z.number().min(0).max(100).nullable().optional(), ndtMethod: text(10).nullable().optional(), testBar: z.number().positive().max(10_000).nullable().optional(), holdMin: z.number().int().positive().max(10_000).nullable().optional(), pwhtMm: z.number().positive().max(500).nullable().optional(), hardnessMax: z.number().positive().max(2000).nullable().optional(), hardnessScale: text(6).nullable().optional(), source: text(200).nullable().optional() }))) b: Parameters<WeldingService['saveClass']>[2]) { return this.weld.saveClass(ctx, id, b); }
  @Put('projects/:id/piping/lines') @Authenticated() @HttpCode(200)
  pipeLines(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(z.strictObject({ rows: z.array(z.strictObject({ line: z.string().trim().min(1).max(60), classCode: z.string().trim().min(1).max(20), system: text(60).nullable().optional() })).min(1).max(5000) }))) b: Parameters<WeldingService['saveLines']>[2]) { return this.weld.saveLines(ctx, id, b); }
  @Put('projects/:id/welds/settings') @Authenticated() @HttpCode(204)
  async weldSettings(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(z.strictObject({ workItemId: uuid, weldComponentId: uuid.nullable(), testComponentId: uuid.nullable().optional(), continuityMonths: z.number().int().min(1).max(36), ndtExtra: z.number().int().min(0).max(20).optional(), ndtEscalate: z.boolean().optional(), repairLimit: z.number().min(0).max(100).optional() }))) b: Parameters<WeldingService['saveSettings']>[2]) { await this.weld.saveSettings(ctx, id, b); }
  @Post('projects/:id/welds/import') @Authenticated() @HttpCode(201)
  importWelds(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(z.strictObject({ workItemId: uuid, docRef: text(120).nullable().optional(),
    rows: z.array(z.strictObject({ tag: z.string().trim().min(1).max(80), line: z.string().trim().min(1).max(60), spool: text(60).nullable().optional(), type: z.string().trim().min(1).max(4), size: z.number().min(0).max(200), schedule: text(20).nullable().optional(), material: z.string().trim().max(20), field: z.boolean().optional(), pwht: z.boolean().optional(), thickness: z.number().positive().max(300).nullable().optional() })).min(1).max(20_000) }))) b: Parameters<WeldingService['importWelds']>[2]) { return this.weld.importWelds(ctx, id, b); }
  @Get('projects/:id/welds') @Authenticated()
  welds(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Query(new ZodPipe(z.strictObject({ workItemId: uuid }))) q: { workItemId: string }) { return this.weld.welds(ctx, id, q.workItemId); }
  @Put('projects/:id/welders') @Authenticated() @HttpCode(200)
  welder(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(z.strictObject({ stamp: z.string().trim().min(1).max(20), name: z.string().trim().min(2).max(120), active: z.boolean().optional() }))) b: Parameters<WeldingService['saveWelder']>[2]) { return this.weld.saveWelder(ctx, id, b); }
  @Post('welders/:id/quals') @Authenticated() @HttpCode(200)
  welderQual(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(z.strictObject({ id: uuid.nullable().optional(), process: z.string().trim().min(2).max(10), material: z.string().trim().min(1).max(20), sizeMin: z.number().min(0).max(200), sizeMax: z.number().min(0).max(200), testedOn: date, certRef: text(80).nullable().optional(), suspended: z.boolean().optional() }))) b: Parameters<WeldingService['saveQual']>[2]) { return this.weld.saveQual(ctx, id, b); }
  @Post('welds/:id/record') @Authenticated() @HttpCode(200)
  recordWeld(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(z.strictObject({ on: date.nullable().optional(), welders: z.array(z.strictObject({ stamp: z.string().trim().min(1).max(20), process: z.string().trim().min(2).max(10), lot: text(60).nullable().optional(), readings: z.strictObject({ volts: z.number().max(1000), amps: z.number().max(5000), lengthMm: z.number().max(100_000), seconds: z.number().max(100_000) }).nullable().optional() })).min(1).max(4) }))) b: Parameters<WeldingService['recordWeld']>[2]) { return this.weld.recordWeld(ctx, id, b); }
  /* WF-4b: NDT by lot: the picks, a result (a reject calls its follow-up by itself), a repair's re-examination, a substitution */
  @Get('projects/:id/ndt') @Authenticated()
  ndt(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Query(new ZodPipe(z.strictObject({ workItemId: uuid }))) q: { workItemId: string }) { return this.weld.ndt(ctx, id, q.workItemId); }
  @Post('projects/:id/ndt/select') @Authenticated() @HttpCode(200)
  ndtSelect(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(z.strictObject({ workItemId: uuid }))) b: { workItemId: string }) { return this.weld.select(ctx, id, b.workItemId); }
  @Post('ndt/:id/result') @Authenticated() @HttpCode(200)
  ndtResult(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(z.strictObject({ result: z.enum(['accept', 'reject']), reportRef: z.string().trim().min(2).max(80) }))) b: { result: 'accept' | 'reject'; reportRef: string }) { return this.weld.recordNdt(ctx, id, b); }
  @Post('ndt/:id/substitute') @Authenticated() @HttpCode(200)
  ndtSubstitute(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(z.strictObject({ tag: z.string().trim().min(1).max(80), reason: z.string().trim().min(10).max(300) }))) b: { tag: string; reason: string }) { return this.weld.substitute(ctx, id, b); }
  @Post('welds/:id/repaired') @Authenticated() @HttpCode(200)
  weldRepaired(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string) { return this.weld.repairDone(ctx, id); }
  /* WF-4c: pressure test packs: their readiness, the pack, the test */
  @Get('projects/:id/test-packs') @Authenticated()
  testPacks(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Query(new ZodPipe(z.strictObject({ workItemId: uuid }))) q: { workItemId: string }) { return this.weld.packs(ctx, id, q.workItemId); }
  @Put('projects/:id/test-packs') @Authenticated() @HttpCode(200)
  testPack(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(z.strictObject({ workItemId: uuid, code: z.string().trim().min(1).max(40), lines: z.array(z.string().trim().min(1).max(60)).min(1).max(500) }))) b: Parameters<WeldingService['savePack']>[2]) { return this.weld.savePack(ctx, id, b); }
  @Post('test-packs/:id/test') @Authenticated() @HttpCode(200)
  packTest(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(z.strictObject({ bar: z.number().positive().max(10_000), minutes: z.number().int().min(1).max(10_000), gaugeRef: z.string().trim().min(2).max(80), calibRef: z.string().trim().min(2).max(80), passed: z.boolean() }))) b: Parameters<WeldingService['recordPackTest']>[2]) { return this.weld.recordPackTest(ctx, id, b); }
  /* AUD-RD #46: bonded GRE joints: adopted methods, joints, attempts with cure records, review */
  @Put('projects/:id/bond-methods') @Authenticated()
  saveBondMethod(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(z.strictObject({ code: z.string().trim().min(1).max(40), series: z.string().trim().min(1).max(60), kitCode: z.string().trim().min(1).max(60), windowMin: z.number().positive().max(1440), low: z.number().min(-50).max(500), high: z.number().min(-50).max(500), holdMin: z.number().int().positive().max(10_000), maxGapMin: z.number().positive().max(1440), uncertainty: z.number().min(0).max(100), channels: z.array(z.string().trim().min(1).max(20)).min(1).max(24), source: z.string().trim().min(2).max(200) }))) b: Parameters<BondedService['saveMethod']>[2]) { return this.bond.saveMethod(ctx, id, b); }
  @Get('projects/:id/bond-joints') @Authenticated()
  bondJoints(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string) { return this.bond.joints(ctx, id); }
  @Post('projects/:id/bond-joints/import') @Authenticated() @HttpCode(200)
  importBondJoints(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(z.strictObject({ rows: z.array(z.strictObject({ ref: z.string().trim().min(1).max(60), line: z.string().trim().min(1).max(60), drawing: text(80).nullable().optional(), size: z.number().positive().max(200), series: z.string().trim().min(1).max(60) })).min(1).max(5000) }))) b: Parameters<BondedService['importJoints']>[2]) { return this.bond.importJoints(ctx, id, b); }
  @Post('bond-joints/:id/attempts') @Authenticated() @HttpCode(200)
  bondAttempt(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(z.strictObject({ methodId: uuid, kitLot: z.string().trim().min(1).max(80), kitSeries: z.string().trim().min(1).max(60), kitCode: z.string().trim().min(1).max(60), kitExpires: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(), fitterRef: z.string().trim().min(1).max(80), qualRef: z.string().trim().min(1).max(80), mixedAt: z.string().trim().min(10).max(40), appliedAt: z.string().trim().min(10).max(40), env: z.strictObject({ airC: z.number().min(-60).max(80).nullable().optional(), surfaceC: z.number().min(-60).max(150).nullable().optional(), humidity: z.number().min(0).max(100).nullable().optional() }).nullable().optional(), unit: z.enum(['C', 'F']).optional(), trace: z.string().max(2_000_000).nullable().optional() }))) b: Parameters<BondedService['recordAttempt']>[2]) { return this.bond.recordAttempt(ctx, id, b); }
  @Post('bond-attempts/:id/review') @Authenticated() @HttpCode(200)
  bondReview(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(z.strictObject({ accept: z.boolean(), note: z.string().trim().max(300).nullable().optional() }))) b: { accept: boolean; note?: string | null }) { return this.bond.reviewAttempt(ctx, id, b); }
  /* AUD-RD #26: bolting procedures, flange joints, assembly cycles, bolt readings, review */
  @Put('projects/:id/bolting-procedures') @Authenticated()
  saveBolting(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(z.strictObject({ code: z.string().trim().min(1).max(40), quantity: z.enum(['torque', 'tension', 'elongation']), unit: z.string().trim().min(1).max(10), target: z.number().min(0).max(1e8), low: z.number().min(0).max(1e8), high: z.number().min(0).max(1e8), finalPass: z.number().int().min(1).max(10), source: z.string().trim().min(2).max(200) }))) b: Parameters<FlangesService['saveProcedure']>[2]) { return this.flg.saveProcedure(ctx, id, b); }
  @Get('projects/:id/flange-joints') @Authenticated()
  flangeJoints(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string) { return this.flg.joints(ctx, id); }
  @Post('projects/:id/flange-joints/import') @Authenticated() @HttpCode(200)
  importJoints(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(z.strictObject({ rows: z.array(z.strictObject({ ref: z.string().trim().min(1).max(60), line: z.string().trim().min(1).max(60), drawing: text(80).nullable().optional(), size: z.number().positive().max(200), rating: z.string().trim().min(1).max(20), bolts: z.number().int().min(2).max(96) })).min(1).max(5000) }))) b: Parameters<FlangesService['importJoints']>[2]) { return this.flg.importJoints(ctx, id, b); }
  @Post('flange-joints/:id/cycles') @Authenticated() @HttpCode(200)
  startCycle(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(z.strictObject({ procedureId: uuid, config: z.enum(['temporary', 'final']), gasketRef: z.string().trim().min(1).max(80), boltLot: z.string().trim().min(1).max(80), toolRef: z.string().trim().min(1).max(80), calibRef: z.string().trim().min(1).max(80), reason: text(200).nullable().optional() }))) b: Parameters<FlangesService['startCycle']>[2]) { return this.flg.startCycle(ctx, id, b); }
  @Post('flange-cycles/:id/readings') @Authenticated() @HttpCode(200)
  boltReadings(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(z.strictObject({ readings: z.array(z.strictObject({ position: z.string().trim().min(1).max(10), pass: z.number().int().min(1).max(10), value: z.number().min(0).max(1e8), correctionOf: uuid.nullable().optional() })).min(1).max(200) }))) b: Parameters<FlangesService['addReadings']>[2]) { return this.flg.addReadings(ctx, id, b); }
  @Post('flange-cycles/:id/submit') @Authenticated() @HttpCode(200)
  submitCycle(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string) { return this.flg.submitCycle(ctx, id); }
  @Post('flange-cycles/:id/review') @Authenticated() @HttpCode(200)
  reviewCycle(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(z.strictObject({ accept: z.boolean(), note: z.string().trim().max(300).nullable().optional() }))) b: { accept: boolean; note?: string | null }) { return this.flg.reviewCycle(ctx, id, b); }
  @Get('projects/:id/pwht-procedures') @Authenticated()
  pwhtProcedures(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string) { return this.weld.pwhtProcedures(ctx, id); }
  @Put('projects/:id/pwht-procedures') @Authenticated()
  savePwhtProcedure(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(z.strictObject({ code: z.string().trim().min(1).max(40), low: z.number().min(-50).max(1500), high: z.number().min(-50).max(1500), holdMin: z.number().int().positive().max(10_000), maxGapMin: z.number().positive().max(1440), uncertainty: z.number().min(0).max(100), channels: z.array(z.string().trim().min(1).max(20)).min(1).max(48), source: z.string().trim().min(2).max(200) }))) b: Parameters<WeldingService['savePwhtProcedure']>[2]) { return this.weld.savePwhtProcedure(ctx, id, b); }
  @Get('welds/:id/pwht') @Authenticated()
  pwhtCycles(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string) { return this.weld.pwhtCycles(ctx, id); }
  @Post('welds/:id/pwht') @Authenticated() @HttpCode(200)
  weldPwht(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(z.strictObject({ procedureId: uuid, method: z.enum(['resistance', 'induction', 'furnace']), chartRef: z.string().trim().min(2).max(80), unit: z.enum(['C', 'F']).optional(), trace: z.string().max(2_000_000).nullable().optional() }))) b: Parameters<WeldingService['recordPwht']>[2]) { return this.weld.recordPwht(ctx, id, b); }
  @Post('pwht-cycles/:id/review') @Authenticated() @HttpCode(200)
  reviewPwht(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(z.strictObject({ accept: z.boolean(), note: z.string().trim().max(300).nullable().optional(), hardness: z.array(z.number().positive().max(2000)).max(50).nullable().optional() }))) b: { accept: boolean; note?: string | null; hardness?: number[] | null }) { return this.weld.reviewPwht(ctx, id, b); }
  @Post('welds/:id/pwht-decision') @Authenticated() @HttpCode(200)
  decidePwht(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(z.strictObject({ decision: z.enum(['required', 'exempt']), note: z.string().trim().min(3).max(300) }))) b: { decision: 'required' | 'exempt'; note: string }) { return this.weld.decidePwht(ctx, id, b); }
  /* AUD-RD #20 (MAT-1): the two pieces a weld joins, and the project's traceability coverage */
  @Post('welds/:id/ends') @Authenticated() @HttpCode(200)
  weldEnds(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(z.strictObject({ ends: z.tuple([z.string().trim().max(60).nullable(), z.string().trim().max(60).nullable()]) }))) b: { ends: [string | null, string | null] }) { return this.weld.setWeldEnds(ctx, id, b); }
  @Get('projects/:id/material-trace') @Authenticated()
  materialTrace(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string) { return this.weld.materialTrace(ctx, id); }
  /* WF-4d: plates and profiles: the cut list, the stock settings, the plan (prepared by one, approved by another) */
  @Get('projects/:id/steel') @Authenticated()
  steelView(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Query(new ZodPipe(z.strictObject({ workItemId: uuid }))) q: { workItemId: string }) { return this.steel.view(ctx, id, q.workItemId); }
  @Put('projects/:id/steel/settings') @Authenticated() @HttpCode(204)
  async steelSettings(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(z.strictObject({ kerf: z.number().min(0).max(50), minRemnant: z.number().min(0).max(20_000), barLength: z.number().positive().max(30_000), sheetW: z.number().positive().max(30_000), sheetH: z.number().positive().max(30_000), plateKerf: z.number().min(0).max(50) }))) b: Parameters<SteelService['saveSettings']>[2]) { await this.steel.saveSettings(ctx, id, b); }
  @Post('projects/:id/steel/import') @Authenticated() @HttpCode(201)
  steelImport(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(z.strictObject({ workItemId: uuid, rows: z.array(z.strictObject({ mark: z.string().trim().min(1).max(60), kind: z.enum(['profile', 'plate']), section: z.string().trim().max(40), grade: text(20).nullable().optional(), length: z.number().min(0).max(30_000).nullable().optional(), w: z.number().min(0).max(30_000).nullable().optional(), h: z.number().min(0).max(30_000).nullable().optional(), qty: z.number().int().min(0).max(10_000) })).min(1).max(5000) }))) b: Parameters<SteelService['importParts']>[2]) { return this.steel.importParts(ctx, id, b); }
  @Post('projects/:id/steel/plans') @Authenticated() @HttpCode(201)
  steelPlan(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(z.strictObject({ workItemId: uuid }))) b: { workItemId: string }) { return this.steel.savePlan(ctx, id, b.workItemId); }
  @Post('steel-plans/:id/approve') @Authenticated() @HttpCode(200)
  steelApprove(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(z.strictObject({ expectedVersion: version }))) b: { expectedVersion: number }) { return this.steel.approvePlan(ctx, id, b); }
  /* WF-4e: the 3D model link (viewer address and each tag's object) */
  @Get('projects/:id/model-links') @Authenticated()
  modelLinks(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string) { return this.wf.modelLinks(ctx, id); }
  @Put('projects/:id/model-links') @Authenticated() @HttpCode(200)
  saveModelLinks(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(z.strictObject({ viewerUrl: z.string().trim().max(500).nullable().optional(), rows: z.array(z.strictObject({ tag: z.string().trim().min(1).max(80), ref: z.string().trim().min(1).max(120) })).max(20_000).optional() }))) b: { viewerUrl?: string | null; rows?: { tag: string; ref: string }[] }) { return this.wf.saveModelLinks(ctx, id, b); }
  /* AUD-RD #24: a pack's temporary items put back and verified, then its release */
  @Post('test-packs/:id/items') @Authenticated() @HttpCode(201)
  packItem(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(z.strictObject({ ref: z.string().trim().min(1).max(60), kind: z.string().trim().min(2).max(20), note: text(300).nullable().optional() }))) b: { ref: string; kind: string; note?: string | null }) { return this.weld.addPackItem(ctx, id, b); }
  @Post('test-pack-items/:id/reinstate') @Authenticated() @HttpCode(204)
  async packItemReinstate(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(z.strictObject({ verify: z.boolean() }))) b: { verify: boolean }) { await this.weld.reinstateItem(ctx, id, b); }
  @Post('test-packs/:id/release') @Authenticated() @HttpCode(200)
  packRelease(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string) { return this.weld.releasePack(ctx, id); }
  @Get('work-packages/:id/cut-plan') @Authenticated()
  proposePlan(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string) { return this.cab.proposePlan(ctx, id); }
  @Get('work-packages/:id/cut-plans') @Authenticated()
  plans(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string) { return this.cab.plans(ctx, id); }
  @Post('work-packages/:id/cut-plans') @Authenticated() @HttpCode(201)
  savePlan(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string) { return this.cab.savePlan(ctx, id); }
  @Post('cut-plans/:id/approve') @Authenticated() @HttpCode(200)
  approvePlan(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(z.strictObject({ expectedVersion: version, reason: text(500).nullable().optional() }))) b: { expectedVersion: number; reason?: string | null }) { return this.cab.approvePlan(ctx, id, b); }
  /* WF-2: norms, the weekly proposal, and the technical office's decision on a proposed package */
  @Get('projects/:id/norms') @Authenticated()
  norms(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string) { return this.wf.norms(ctx, id); }
  @Put('projects/:id/norms') @Authenticated() @HttpCode(204)
  async saveNorm(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(z.strictObject({ workItemId: uuid, componentId: uuid.nullable().optional(), mhPerCell: z.number().positive().max(100_000), factor: z.number().positive().max(10).optional(), sample: z.boolean().optional(), note: text(300).nullable().optional() }))) b: { workItemId: string; componentId?: string | null; mhPerCell: number; factor?: number; sample?: boolean; note?: string | null }) { await this.wf.saveNorm(ctx, id, b); }
  @Post('projects/:id/work-fronts/propose') @Authenticated() @HttpCode(201)
  propose(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(z.strictObject({ workItemId: uuid, componentId: uuid.nullable().optional(), crewId: uuid, weekStart: date.nullable().optional() }))) b: { workItemId: string; componentId?: string | null; crewId: string; weekStart?: string | null }) { return this.wf.propose(ctx, id, b); }
  @Post('work-packages/:id/draft') @Authenticated() @HttpCode(200)
  decideDraft(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(z.strictObject({ accept: z.boolean(), expectedVersion: version }))) b: { accept: boolean; expectedVersion: number }) { return this.wf.decideDraft(ctx, id, b); }
  @Get('projects/:id/work-fronts/documents') @Authenticated()
  documents(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string) { return this.wf.documents(ctx, id); }
  @Post('projects/:id/crews') @Authenticated() @HttpCode(201)
  crew(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(z.strictObject({ code: text(20).min(1), name: text(120).min(2), discipline: text(40).nullable().optional(), foremanUserId: uuid.nullable().optional(), members: z.number().int().min(1).max(500), weekHours: z.number().min(1).max(100).optional(), availability: z.number().gt(0).max(1).optional() }))) b: { code: string; name: string; discipline?: string | null; foremanUserId?: string | null; members: number; weekHours?: number; availability?: number }) { return this.wf.saveCrew(ctx, id, null, b); }
  @Post('projects/:id/work-packages') @Authenticated() @HttpCode(201)
  create(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(z.strictObject({ title: text(200).min(3), discipline: text(40).nullable().optional(), crewId: uuid.nullable().optional(), weekStart: date.nullable().optional(), estMh: z.number().min(0).max(1e7).nullable().optional(), areaLocationId: uuid.nullable().optional() }))) b: { title: string; discipline?: string | null; crewId?: string | null; weekStart?: string | null; estMh?: number | null; areaLocationId?: string | null }) { return this.wf.createPackage(ctx, id, b); }
  @Get('work-packages/:id') @Authenticated()
  card(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string) { return this.wf.card(ctx, id); }
  @Put('work-packages/:id/scope') @Authenticated()
  scope(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(z.strictObject({ cells: z.array(z.strictObject({ workItemId: uuid, componentId: uuid.nullable().optional(), placeKey: text(64).min(1), estMh: z.number().min(0).max(1e6).nullable().optional() })).max(2000), expectedVersion: version }))) b: { cells: { workItemId: string; componentId?: string | null; placeKey: string; estMh?: number | null }[]; expectedVersion: number }) { return this.wf.setScope(ctx, id, b); }
  @Post('work-packages/:id/constraints') @Authenticated() @HttpCode(201)
  addConstraint(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(z.strictObject({ kind, title: text(200).min(3), mandatory: z.boolean().optional(), alwaysBlocking: z.boolean().optional(), leadDays: z.number().int().min(0).max(120).nullable().optional(), validUntil: date.nullable().optional(), ownerUserId: uuid.nullable().optional(), cells: z.array(text(200)).max(2000).nullable().optional(), source: z.enum(['manual', 'eng', 'sched', 'qc']).optional(), documents: z.array(text(64)).max(200).nullable().optional() }))) b: Parameters<WorkFrontsService['addConstraint']>[2]) { return this.wf.addConstraint(ctx, id, b); }
  @Post('work-package-constraints/:id/confirm') @Authenticated() @HttpCode(200)
  confirm(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(z.strictObject({ confirmed: z.boolean(), reference: text(100).nullable().optional(), note: text(500).nullable().optional(), validUntil: date.nullable().optional(), notApplicable: z.boolean().optional(), naReason: text(500).nullable().optional(), expectedVersion: version }))) b: Parameters<WorkFrontsService['confirmConstraint']>[2]) { return this.wf.confirmConstraint(ctx, id, b); }
  @Post('work-packages/:id/release') @Authenticated() @HttpCode(200)
  release(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(z.strictObject({ expectedVersion: version }))) b: { expectedVersion: number }) { return this.wf.release(ctx, id, b.expectedVersion); }
  @Post('work-packages/:id/risk') @Authenticated() @HttpCode(200)
  risk(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(z.strictObject({ reason: text(1000), expectedVersion: version }))) b: { reason: string; expectedVersion: number }) { return this.wf.requestRisk(ctx, id, b); }
  @Post('work-packages/:id/risk/decide') @Authenticated() @HttpCode(200)
  decide(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(z.strictObject({ approve: z.boolean(), reason: text(500).nullable().optional(), expectedVersion: version }))) b: { approve: boolean; reason?: string | null; expectedVersion: number }) { return this.wf.decideRisk(ctx, id, b); }
  @Post('work-packages/:id/resume') @Authenticated() @HttpCode(200)
  resume(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(z.strictObject({ expectedVersion: version }))) b: { expectedVersion: number }) { return this.wf.resume(ctx, id, b.expectedVersion); }
  @Post('work-packages/:id/move') @Authenticated() @HttpCode(200)
  move(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(z.strictObject({ crewId: uuid.nullable(), weekStart: date.nullable(), overCapacityReason: text(500).nullable().optional(), expectedVersion: version }))) b: { crewId: string | null; weekStart: string | null; overCapacityReason?: string | null; expectedVersion: number }) { return this.wf.move(ctx, id, b); }
  @Post('work-packages/:id/split') @Authenticated() @HttpCode(201)
  split(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(z.strictObject({ expectedVersion: version }))) b: { expectedVersion: number }) { return this.wf.split(ctx, id, b.expectedVersion); }
  @Post('work-packages/:id/close') @Authenticated() @HttpCode(200)
  close(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(z.strictObject({ carry: z.boolean().optional(), missReason: z.enum(RNC_REASONS).nullable().optional(), expectedVersion: version }))) b: { carry?: boolean; missReason?: RncReason | null; expectedVersion: number }) { return this.wf.close(ctx, id, b); }
}
