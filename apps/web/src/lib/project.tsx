/* Projects the user can see (the API filters by scope) and the project in context (#/p/<id>/...). "Whole company" is
   a scope, not a place (ADR-005): leaving a project goes back to the company workspace. */
import { api } from './api';
import { useResource } from './data';
import { useRoute } from './router';
import { useReady } from './session';
import type { Project } from './types';

export function useProjects() {
  const { can, ready } = useReady();
  return useResource((signal) => (can('company-core.project.view') ? api<{ items: Project[] }>('GET', '/company-core/projects', { signal }) : Promise.resolve({ items: [] as Project[] })), [ready.company.tenantId], ['projects']);
}

export function useCurrentProjectId(): string | null {
  const route = useRoute();
  return route.segments[0] === 'p' && route.segments[1] ? route.segments[1] : null;
}
