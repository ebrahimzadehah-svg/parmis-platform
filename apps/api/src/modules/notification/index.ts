import type { PaxModule } from '../../kernel/module';
import { NotificationService } from './application/notification.service';
import { NotificationController } from './http/notification.controller';
import { manifest } from './manifest';
import { notificationCore } from './migrations/0009_notification_core';

export const notificationModule: PaxModule = {
  manifest, controllers: [NotificationController], providers: [NotificationService], migrations: { '0009_notification_core': notificationCore },
};
