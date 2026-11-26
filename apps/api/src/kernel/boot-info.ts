export interface BootInfo { readonly release: string; readonly bootAt: string; readonly modules: readonly string[] }
export const BOOT_INFO = Symbol('BOOT_INFO');
