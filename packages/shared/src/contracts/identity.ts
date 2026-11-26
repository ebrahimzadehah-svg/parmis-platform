/* Request bodies of the identity API (API_STRATEGY: one Zod contract shared by the API, the web app and, later, AI tools). */
import { z } from 'zod';

const email = z.string().trim().min(3).max(254).email();
/* Length rules live in the password policy (3-1); the contract only bounds the size */
const password = z.string().min(1).max(512);
const totp = z.string().regex(/^\d{6}$/);
const recoveryCode = z.string().min(10).max(20);
const token = z.string().regex(/^[A-Za-z0-9_-]{43}$/);

export const signInBody = z.strictObject({ email, password });
export const mfaBody = z.union([z.strictObject({ code: totp }), z.strictObject({ recoveryCode })]);
export const totpConfirmBody = z.strictObject({ code: totp });
export const reauthenticateBody = z.strictObject({ password, code: totp.optional() });
export const changePasswordBody = z.strictObject({ newPassword: password });
export const resetRequestBody = z.strictObject({ email });
export const resetRedeemBody = z.strictObject({ token, newPassword: password, code: totp.optional(), recoveryCode: recoveryCode.optional() });
export const acceptInvitationBody = z.strictObject({ token, displayName: z.string().trim().min(1).max(200).optional(), password: password.optional() });

export type SignInBody = z.infer<typeof signInBody>;
