/* Management profiles API (ADR-046). Reading the settings and changing them need their permissions at company level
   (checked in the service); the effective profile of a place needs only to see that place. */
import { Body, Controller, Delete, Get, HttpCode, Inject, Param, Put, Query } from '@nestjs/common';
import { idParam, profilePlaceQuery, profileSettingBody, type ProfileSettingBody, type RequestContext } from '@pax/shared';
import { Authenticated, StepUp } from '../../../kernel/access';
import { Ctx } from '../../../kernel/request-context';
import { ZodPipe } from '../../../kernel/validation';
import { ProfileService } from '../application/profile.service';

const id = new ZodPipe(idParam);

@Controller('v1/company-core/management-profiles')
export class ProfileController {
  constructor(@Inject(ProfileService) private readonly profiles: ProfileService) {}

  @Get() @Authenticated({ self: true })
  list(@Ctx() ctx: RequestContext) { return this.profiles.list(ctx); }

  @Get('effective') @Authenticated({ self: true })
  effective(@Ctx() ctx: RequestContext, @Query(new ZodPipe(profilePlaceQuery)) q: { module: string; projectId?: string; unitId?: string; legalEntityId?: string }) {
    return this.profiles.preview(ctx, q.module, { projectId: q.projectId, unitId: q.unitId, legalEntityId: q.legalEntityId });
  }

  /* a lower profile switches controls off: a fresh sign-in is asked (SECURITY_ARCHITECTURE 3-4) */
  @Put() @Authenticated() @StepUp()
  set(@Ctx() ctx: RequestContext, @Body(new ZodPipe(profileSettingBody)) b: ProfileSettingBody) { return this.profiles.set(ctx, b); }

  @Delete(':id') @Authenticated() @StepUp() @HttpCode(204)
  async remove(@Ctx() ctx: RequestContext, @Param('id', id) pid: string) { await this.profiles.remove(ctx, pid); }
}
