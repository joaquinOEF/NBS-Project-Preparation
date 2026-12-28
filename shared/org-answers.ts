// What an organisation answered in its profile, as a yes or a no.
//
// ⚠️ These answers are stored as the words on the chip ("Sim, já recebemos"),
// not as ids. Seven places compared them with `=== 'yes'`, so every
// organisation that had run a funded project was treated as never funded: a
// call that asks for a track record was "out of reach" for all of them, and
// "com CNPJ" never printed (found 28 Dec 2026). Ask here, never compare.
import { resolveOrgProfileOptionId } from './cbo-field-catalog';

const id = (field: string, stored: string | null | undefined) => {
  const raw = String(stored ?? '').trim();
  return raw ? resolveOrgProfileOptionId(field, raw) ?? raw : null;
};

export const hasCnpj = (stored: string | null | undefined): boolean => id('has_cnpj', stored) === 'yes';

/** It has run a project with outside money: the question asked today, or the one older sessions answered. */
export const wasFunded = (org: { funding_history?: string | null; prior_project_scale?: string | null }): boolean =>
  id('funding_history', org.funding_history) === 'yes' || id('prior_project_scale', org.prior_project_scale) === 'funded';

/** It has worked with nature-based solutions. The activity answers of older sessions read as a yes. */
export const knowsNbs = (stored: string | null | undefined): boolean =>
  ['yes', 'env-education', 'gardens-and-greening', 'implemented-nbs'].includes(id('nbs_experience', stored) ?? '');

/** "6 a 15 pessoas" is the stored answer; a bare number still needs the word. */
export const peopleText = (stored: string, pt: boolean): string => (/pessoa|people/i.test(stored) ? stored : `${stored} ${pt ? 'pessoas' : 'people'}`);
