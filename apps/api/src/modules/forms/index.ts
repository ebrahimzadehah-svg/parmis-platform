import { DEFAULT_CUSTOM_ROUTE, FORM_TEMPLATES, formRoute } from '@pax/domain';
import type { EventHandler, PaxModule } from '../../kernel/module';
import { ActionsService } from './application/actions.service';
import { BuilderService } from './application/builder.service';
import { FormsService } from './application/forms.service';
import { FormsController } from './http/forms.controller';
import { FormGuards } from './application/guards';
import { manifest } from './manifest';
import { formsCore } from './migrations/0029_forms_core';
import { formsUnits } from './migrations/0034_forms_units';
import { formsBuilder } from './migrations/0036_forms_builder';
import { formsArchive } from './migrations/0038_forms_archive';

/* the form follows its approval request (the service also reads the request's state at once on every read) */
const follow: EventHandler = async (e, c) => {
  const p = e.payload as { subject?: { module: string; type: string; id: string } };
  if (p.subject) await c.get<FormsService>(FormsService).onRequestClosed(c.ctx, p.subject);
};

export const formsModule: PaxModule = {
  manifest,
  controllers: [FormsController],
  providers: [FormGuards, FormsService, BuilderService, ActionsService],
  migrations: { '0029_forms_core': formsCore, '0034_forms_units': formsUnits, '0036_forms_builder': formsBuilder, '0038_forms_archive': formsArchive },
  /* one request type per ready-made form that is approved; the company changes the route in the workflow definitions */
  requestTypes: [...FORM_TEMPLATES.filter((t) => t.approval).map((t) => ({
    key: `forms.${t.key}`, money: t.definition.fields.some((f) => f.amount), approvePermission: 'forms.approval.decide',
    template: { name: t.name.en, version: formRoute(t) },
  })),
    /* F-2: the forms a company builds; each one is forms.custom.<key> with a route of its own */
    { key: 'forms.custom', family: true, money: true, approvePermission: 'forms.approval.decide', template: { name: 'Company form', version: DEFAULT_CUSTOM_ROUTE } },
  ],
  eventHandlers: {
    'workflow.request.decided': { follow },
    'workflow.request.returned': { follow },
    'workflow.request.withdrawn': { follow },
    'workflow.request.cancelled': { follow },
  },
};
