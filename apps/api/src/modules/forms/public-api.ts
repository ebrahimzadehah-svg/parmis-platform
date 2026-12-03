/* Public API of forms: owner modules (hr, engineering, hse-quality...) will use the definitions and the renderer of this
   module for their records (WORKFLOW_ENGINE 5-1). */
export { FormsService, PERSONNEL } from './application/forms.service';
export { FormGuards, type FormGuard } from './application/guards';
export { BuilderService } from './application/builder.service';
export { ActionsService, type ActionItem } from './application/actions.service';
