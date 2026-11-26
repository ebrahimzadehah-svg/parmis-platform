import type { PaxModule } from '../../kernel/module';
import { NotificationService } from './application/notification.service';
import { NotificationController } from './http/notification.controller';
import { manifest } from './manifest';
import { notificationCore } from './migrations/0009_notification_core';
import { notificationEmail } from './migrations/0012_notification_email';

export const notificationModule: PaxModule = {
  manifest, controllers: [NotificationController], providers: [NotificationService],
  migrations: { '0009_notification_core': notificationCore, '0012_notification_email': notificationEmail },
  jobHandlers: {
    'notification.email': async (c) => { await c.get<NotificationService>(NotificationService).sendEmail(c.ctx, (c.payload as { notificationId: string }).notificationId); },
  },
};
