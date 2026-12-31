// What the platform knows of a group that a funder would ask about, one plain
// fact per line, each with an id. The matching may only answer by citing one.

import type { OrgFacts } from '@shared/project-view';
import type { OrgSheet } from '@shared/opportunities';
import { cboDisplayValue, cboFieldLabel } from '@shared/cbo-field-catalog';

/** Who they are. Never who answers for them: no person's name goes in. */
const PROFILE = ['mission_summary', 'main_activities', 'has_cnpj', 'legal_form', 'year_founded', 'team_size', 'paid_vs_volunteer', 'funding_history', 'funded_project_count', 'biggest_project_budget', 'nbs_experience', 'nbs_experience_detail', 'groups_served', 'proud_moment'];

const brl = (n: number) => Math.round(n).toLocaleString('pt-BR');

export function orgSheet(o: OrgFacts, sections: any, n: number): OrgSheet {
  const lines: string[] = [], say = (label: string, x: string | null | undefined) => { const t = x?.replace(/\s+/g, ' ').trim(); if (t) lines.push(`${label}: ${t.length > 500 ? `${t.slice(0, 499)}…` : t}`); };
  for (const f of PROFILE) { const v = sections?.org_profile?.fields?.[f]?.value; if (v) say(cboFieldLabel(f, 'pt'), cboDisplayValue('org_profile', f, String(v), 'pt')); }
  if (o.signer) say('Quem assina ou tem o CNPJ por eles', o.signer);
  say('O que acontece no lugar', o.words?.text);
  say('O que querem ver mudar', o.wish?.text ?? o.changes.join('; '));
  if (o.solution) say(o.solution.confirmed ? 'O que escolheram fazer' : 'Ideia em conversa, ainda não confirmada por eles', [o.solution.label, o.solution.wants].filter(Boolean).join('. '));
  say('O que contaram que querem', o.ownIdea?.text);
  say('Também fez sentido para eles', o.liked.map(l => l.label).join(', '));
  say('Também queriam', o.alsoWished);
  say('Lugar', [o.siteName, o.bairro].filter(Boolean).join(', '));
  say('Terreno', o.tenure?.label); say('O que já trazem', o.contribution); say('Parceiros', o.partners); say('Quem é atingido', o.people);
  say('Com o poder público', o.city); say('Orçamento deles', o.ownBudget?.text);
  for (const c of o.calls) say(`Já pediram a ${c.label}`, [c.title, c.asked ? `R$ ${c.asked.low === c.asked.high ? brl(c.asked.low) : `${brl(c.asked.low)} a ${brl(c.asked.high)}`}` : ''].filter(Boolean).join(', '));
  return { memberId: o.memberId, orgName: o.orgName, facts: lines.map((text, i) => ({ id: `O${n + 1}.${i + 1}`, text })) };
}
