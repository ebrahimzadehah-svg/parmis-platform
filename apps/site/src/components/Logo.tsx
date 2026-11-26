import { PaxWordmark } from '@pax/ui/logo';

/* The owner's logo, unchanged geometry and colours (navy outline, Sky beam; white outline on dark).
   Both versions are rendered and CSS picks one by theme, so no client JS is needed. */
export function SiteLogo({ height = 22 }: { height?: number }) {
  return (
    <span className="inline-flex items-center">
      <span className="dark:hidden"><PaxWordmark height={height} on="light" title="PAX" /></span>
      <span className="hidden dark:inline"><PaxWordmark height={height} on="dark" title="PAX" /></span>
    </span>
  );
}
