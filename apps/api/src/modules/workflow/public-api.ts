/* Public API of workflow: modules start and cancel requests inside their own transaction and consume
   workflow.request.decided (WORKFLOW_ENGINE 4-3, 11). */
export { WorkflowService, validateDefinition, type ActInput, type StartInput } from './application/workflow.service';
