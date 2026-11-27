/* Staff accounts managed by an owner in the console (PHASE4_PLAN 4.4): invite (account + one-time setup link by e-mail),
   new link (forgotten password or lost authenticator: the old second factor is removed when the link is used), role and
   status. The link opens the console's own setup page; nobody else ever sees it (the mailer logs no bodies). */
import { Inject, Injectable } from '@nestjs/common';
import { consoleOrigin } from '../../../kernel/env';
import { MAILER, type Mailer } from '../../../kernel/tokens';
import { StaffService, type StaffRole } from '../../platform/public-api';

export const setupLink = (token: string, origin = consoleOrigin()) => `${origin}/#/setup?token=${token}`;

export function setupMail(to: string, name: string, link: string) {
  return {
    to, kind: 'staff-setup', subject: 'PAX Console: choose your password / انتخاب گذرواژه',
    text: [
      `${name},`,
      '',
      'یک حساب کنسول مدیریت PAX برای شما آماده است. با این پیوند (اعتبار ۲۴ ساعت) گذرواژه‌ی خود را انتخاب کنید؛',
      'سپس با گذرواژه وارد شوید و ورود دومرحله‌ای را با برنامه‌ی Authenticator تلفن خود فعال کنید.',
      '',
      'A PAX Owner Console account is ready for you. Choose your password with this link (valid 24 hours),',
      'then sign in and set up two-step sign-in with the authenticator app on your phone.',
      '',
      link,
      '',
      'اگر این درخواست را انتظار نداشتید، این پیام را نادیده بگیرید. / If you did not expect this, ignore this message.',
    ].join('\n'),
  };
}

@Injectable()
export class StaffAdminService {
  constructor(
    @Inject(StaffService) private readonly staff: StaffService,
    @Inject(MAILER) private readonly mailer: Mailer,
  ) {}

  async invite(email: string, name: string, role: StaffRole, byStaffId: string) {
    const { staffId, setupToken } = await this.staff.createStaff(email, name, role, byStaffId);
    await this.mailer.send(setupMail(email.trim(), name, setupLink(setupToken)));
    return { staffId };
  }

  async newLink(staffId: string, byStaffId: string) {
    const u = (await this.staff.list()).find((s) => s.id === staffId);
    if (!u || u.status !== 'active') return false;
    const token = await this.staff.issueSetup(staffId);
    await this.mailer.send(setupMail(u.email, u.displayName, setupLink(token)));
    await this.staff.record(byStaffId, 'staff-link-sent', { target: staffId });
    return true;
  }
}
