/* Staff roles in the console: owner > operator > viewer. Viewers read; operators set up and manage companies; owners also
   manage staff (4.4). Checked on every console action, on top of the signed-in second factor. */
import { Inject, Injectable } from '@nestjs/common';
import { ProblemException } from '../../../kernel/problem';
import { StaffService, type StaffRole } from '../../platform/public-api';

const RANK: Record<StaffRole, number> = { viewer: 1, operator: 2, owner: 3 };

@Injectable()
export class ConsoleAccess {
  constructor(@Inject(StaffService) private readonly staff: StaffService) {}

  async require(staffId: string, min: StaffRole): Promise<StaffRole> {
    const role = await this.staff.role(staffId);
    if (!role) throw new ProblemException(401, 'unauthenticated', 'Sign-in required');
    if (RANK[role] < RANK[min]) throw new ProblemException(403, 'permission-denied', 'Your console role does not allow this');
    return role;
  }
}
