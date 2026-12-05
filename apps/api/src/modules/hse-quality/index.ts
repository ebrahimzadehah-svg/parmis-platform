import type { PaxModule } from '../../kernel/module';
import { HseService } from './application/hse.service';
import { IncidentService } from './application/incident.service';
import { InvestigationService } from './application/investigation.service';
import { LessonService } from './application/lesson.service';
import { ValidationService } from './application/validation.service';
import { HSE_PROCEDURE_CONTROLS, hseIncidentProcedure } from '@pax/domain';
import { HseController } from './http/hse.controller';
import { manifest } from './manifest';
import { hseCore } from './migrations/0041_hse_core';
import { hseCategory } from './migrations/0042_hse_category';
import { hseCase } from './migrations/0044_hse_case';
import { hseInvestigation } from './migrations/0045_hse_investigation';
import { hsePlaces } from './migrations/0048_hse_places';
import { hseLessons } from './migrations/0052_hse_lessons';
import { hseValidation } from './migrations/0053_hse_validation';
import { hseStageSheets } from './migrations/0059_hse_stage_sheets';
import { hseQuality } from './migrations/0054_hse_quality';

export const hseQualityModule: PaxModule = {
  manifest,
  controllers: [HseController],
  /* ADR-047: the starter incident procedures, one per management profile (PAX templates a company may change) */
  procedures: (['essentials', 'professional', 'enterprise'] as const).map((p) => ({
    key: `hse-quality.incident.${p}`, subject: { module: 'hse-quality', type: 'incident' }, viewPermission: 'hse-quality.record.view',
    name: { en: `Incident management (${p})`, fr: `Gestion des incidents (${p})`, fa: `مدیریت حادثه (${p === 'essentials' ? 'پایه' : p === 'professional' ? 'حرفه‌ای' : 'سازمانی'})` },
    graph: hseIncidentProcedure(p), mandatoryControls: HSE_PROCEDURE_CONTROLS,
  })),
  providers: [HseService, InvestigationService, IncidentService, LessonService, ValidationService],
  /* every hour: reminders to read the safety alerts and lessons sent with a date (ADR-047 phase 5b) */
  cronTasks: [{ name: 'hse-quality.lesson-follow-up', everyMinutes: 60, run: async (get) => { await get<LessonService>(LessonService).followUpAll(Date.now() + 15_000); } }],
  migrations: { '0041_hse-quality_core': hseCore, '0042_hse-quality_category': hseCategory, '0044_hse-quality_case': hseCase, '0045_hse-quality_investigation': hseInvestigation, '0048_hse-quality_places': hsePlaces, '0052_hse-quality_lessons': hseLessons, '0053_hse-quality_validation': hseValidation, '0054_hse-quality_quality': hseQuality, '0059_hse-quality_sheets': hseStageSheets },
};
