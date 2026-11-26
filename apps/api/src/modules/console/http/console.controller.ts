/* Console routes for signed-in staff (second factor done). Role checks: owner > operator > viewer. Grows with 4.2 and 4.3. */
import { Controller, Get, Inject } from '@nestjs/common';
import { Authenticated } from '../../../kernel/access';
import { CurrentSession, type RequestSession } from '../../../kernel/request-context';
import { StaffService } from '../../platform/public-api';

@Controller('v1/console')
export class ConsoleController {
  constructor(@Inject(StaffService) private readonly staff: StaffService) {}

  @Get('me') @Authenticated()
  me(@CurrentSession() s: RequestSession) { return this.staff.profile(s.userId); }
}
