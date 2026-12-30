import type { TFunction } from 'i18next';

// What the server answers when it refuses is an English code for developers.
// People read this instead, in their language; the code goes to the console.
const KNOWN: Array<[RegExp, string]> = [
  [/only an admin|admin only/i, 'serverErrors.adminOnly'],
  [/email already exists/i, 'serverErrors.emailTaken'],
  [/at least 6 characters/i, 'serverErrors.passwordShort'],
  [/not a snapshot/i, 'serverErrors.notSnapshot'],
  [/no linked session|no session/i, 'serverErrors.noSession'],
  [/no record yet/i, 'serverErrors.noRecord'],
  [/already in Encontro 4/i, 'serverErrors.alreadyE4'],
  [/Encontro 1 not started/i, 'serverErrors.e1NotStarted'],
  [/not taken to Encontro 4/i, 'serverErrors.notSkipped'],
  [/initial proposal is already closed/i, 'serverErrors.prenoteClosed'],
];
export const serverErrorKey = (raw: unknown) => KNOWN.find(([re]) => re.test(String(raw ?? '')))?.[1] ?? 'serverErrors.generic';
export function serverErrorText(t: TFunction, raw: unknown): string {
  console.warn('[server]', String(raw ?? ''));
  return t(serverErrorKey(raw));
}
