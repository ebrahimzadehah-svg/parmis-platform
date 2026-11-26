/* Links stored with notifications are app paths (NOTIFICATION 2: "/requests/<id>", "/inbox/<id>"). Only known shapes
   become routes: a stored link never navigates outside the app. */
const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';

export function routeForLink(link: string | null | undefined): string | null {
  if (!link) return null;
  const m = new RegExp(`^/(?:inbox|requests)/(${UUID})$`, 'i').exec(link.trim());
  if (m) return `/requests/${m[1]!.toLowerCase()}`;
  if (/^\/(inbox|notifications|projects|members|structure|roles|company|account)$/.test(link.trim())) return link.trim();
  return null;
}
