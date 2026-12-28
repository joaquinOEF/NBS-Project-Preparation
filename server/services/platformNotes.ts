// What the platform holds about each organisation, as the review of an
// application reads it (docs/call-files.md → "Words").
//
// The writer was asked to point out "something the organisation said it does
// not want and the application includes", and was given the solution, the place
// and the estimate: it could not know. These are short lines, the
// organisation's own words and what it tried in Encontro 3, attributed.
import type { SynergyFacts } from '@shared/w3-synergies';
import { getSolution } from '@shared/nbs-catalog';
import { REACTION } from '@shared/w3-tests';
import { cboDisplayValue } from '@shared/cbo-field-catalog';
import { neutraliseInjected } from '@shared/untrusted-content';

const name = (id: string) => getSolution(id)?.pt.label ?? id;

export function platformNotes(f: SynergyFacts): string[] {
  const L: string[] = [];
  if (f.siteName) L.push(`lugar marcado: ${f.siteName}`);
  if (f.tenure) L.push(`de quem é o terreno, segundo a organização: ${cboDisplayValue('intervention_site', 'land_tenure', f.tenure, 'pt') || f.tenure}`);
  if (f.ownWords.story) L.push(`nas palavras da organização, sobre o lugar: "${f.ownWords.story.slice(0, 500)}"`);
  if (f.ownWords.whyHere) L.push(`por que ali, nas palavras da organização: "${f.ownWords.whyHere.slice(0, 400)}"`);
  if (f.tested?.length) L.push(`testou no Encontro 3: ${f.tested.map(t => `${name(t.id)}${t.reaction ? ` (${REACTION[t.reaction].pt.toLowerCase()})` : ''}`).join('; ')}`);
  for (const d of (f.ownWords.dug ?? []).slice(0, 4)) L.push(`perguntamos e a organização respondeu: ${d.slice(0, 350)}`);
  for (const n of (f.fileNotesPt ?? []).slice(0, 6)) L.push(`dos arquivos da organização: ${n.slice(0, 300)}`);
  if (f.studiesDone?.length) L.push(`estudos que a organização já tem: ${f.studiesDone.join(', ')}`);
  if (f.visitPt) L.push(`visita técnica da coordenação: ${f.visitPt.slice(0, 400)}`);
  return L.map(l => neutraliseInjected(l).text.replace(/\s+/g, ' ').trim()).filter(Boolean);
}

/** Whose the land is, in the words of the option they chose. */
export const platformTenure = (f: SynergyFacts, lang: 'pt' | 'en'): string | null => (f.tenure ? cboDisplayValue('intervention_site', 'land_tenure', f.tenure, lang) || f.tenure : null);

/** The same, short and labelled in the reader's language, for a coordinator's page (shared/call-overview.ts). Never the organisation's contact, never a score. */
export function platformSaid(f: SynergyFacts, lang: 'pt' | 'en'): Array<{ label: string; text: string }> {
  const say = (pt: string, en: string) => (lang === 'en' ? en : pt);
  const label = (id: string) => (lang === 'en' && getSolution(id)?.en.label) || name(id);
  const L: Array<{ label: string; text: string }> = [];
  if (f.tested?.length) L.push({ label: say('Testou no Encontro 3', 'Tried in Workshop 3'), text: f.tested.map(t => `${label(t.id)}${t.reaction ? ` (${REACTION[t.reaction][lang].toLowerCase()})` : ''}`).join('; ') });
  const tenure = platformTenure(f, lang);
  if (tenure) L.push({ label: say('Terreno, segundo a organização', 'Land, according to the organisation'), text: tenure });
  if (f.visitPt) L.push({ label: say('Visita técnica', 'Technical visit'), text: f.visitPt });
  return L;
}
