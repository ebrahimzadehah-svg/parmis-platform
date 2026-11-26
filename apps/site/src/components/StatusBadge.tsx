import { Clock, CircleCheck } from 'lucide-react';
import { Badge } from '@pax/ui';

/* Honest module status (SITEMAP §1): "In development" until the module passes its parity gate. */
export function StatusBadge({ status, label }: { status: 'in-development' | 'available'; label: string }) {
  return status === 'available'
    ? <Badge tone="success" icon={<CircleCheck />}>{label}</Badge>
    : <Badge tone="info" icon={<Clock />}>{label}</Badge>;
}
