import { FieldCipher } from '../../kernel/crypto';
import type { PaxModule } from '../../kernel/module';
import { SESSION_RESOLVER } from '../../kernel/tokens';
import { FIELD_CIPHER, IdentityService, type CipherSource } from './application/identity.service';
import { IdentityController } from './http/identity.controller';
import { manifest } from './manifest';
import { identityCore } from './migrations/0005_identity_core';

/* Keys are read on first use, so the app boots (and health answers) without them; MFA then fails closed */
let cipher: FieldCipher | undefined;
const cipherFromEnv: CipherSource = { get: () => (cipher ??= FieldCipher.fromEnv()) };

export const identityModule: PaxModule = {
  manifest,
  controllers: [IdentityController],
  providers: [
    IdentityService,
    { provide: SESSION_RESOLVER, useExisting: IdentityService },
    { provide: FIELD_CIPHER, useValue: cipherFromEnv },
  ],
  migrations: { '0005_identity_core': identityCore },
};
