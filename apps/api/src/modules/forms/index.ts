import { FORM_TEMPLATES, formRoute } from '@pax/domain';
import type { EventHandler, PaxModule } from '../../kernel/module';
import { FormsService } from './application/forms.service';
import { FormsController } from './http/forms.controller';
import { manifest } from './manifest';
import { formsCore } from './migrations/0029_forms_core';
import { formsUnits } from './migrations/0034_forms_units';

/* the form follows its approval request (the service also reads the request's state at once on every read) */
const follow: EventHandler = async (e, c) => {
  const p = e.payload as { subject?: { module: string; type: string; id: string } };
  if (p.subject) await c.get<FormsService>(FormsService).onRequestClosed(c.ctx, p.subject);
};

export const formsModule: PaxModule = {
  manifest,
  controllers: [FormsController],
  providers: [FormsService],
  migrations: { '0029_forms_core': formsCore, '0034_forms_units': formsUnits },
  /* one request type per ready-made form that is approved; the company changes the route in the workflow definitions */
  requestTypes: FORM_TEMPLATES.filter((t) => t.approval).map((t) => ({
    key: `forms.${t.key}`, money: t.definition.fields.some((f) => f.amount), approvePermission: 'forms.approval.decide',
    template: { name: t.name.en, version: formRoute(t) },
  })),
  eventHandlers: {
    'workflow.request.decided': { follow },
    'workflow.request.returned': { follow },
    'workflow.request.withdrawn': { follow },
    'workflow.request.cancelled': { follow },
  },
};
