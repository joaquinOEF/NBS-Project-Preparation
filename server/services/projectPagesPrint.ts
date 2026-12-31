// Two pages a project prints: the sheet that goes back to the group ("did we
// get it right?") and the text for whoever may pay. Both from shared/project-view.ts.

import { doubts, draftFor, alsoTheirs, found, heldBack, mayShare, told, gapCount, inDanger, nextStep, outText, placeText, questionText, sectorText, sizeText, solutionBy, toldUs, type Lang, type OrgFacts, type ProjectGroup } from '@shared/project-view';
import { esc, printShell } from './printShell';

const CSS = `
  .orgpage{margin:0 0 26px}h2,h3{break-after:avoid}.q,.safe,.sig,table.who tr{break-inside:avoid}@media print{.three{gap:12px;margin:8px 0}.three p,table.who{font-size:12px!important}table.who td{padding:4px 6px!important}.q{padding:8px 12px!important;margin:8px 0!important}.q b{font-size:13.5px!important;margin-bottom:12px!important}.sig{margin-top:10px!important}.orgpage h2{font-size:16px;margin:6px 0}.orgpage h3{margin:8px 0 4px}}.orgpage+.orgpage{break-before:page}
  .three{display:grid;grid-template-columns:repeat(3,1fr);gap:18px;margin:14px 0}.three h3{margin:0 0 4px;font-size:14px}.three p{margin:0;font-size:14px;line-height:1.5}
  .q{border:1px solid #bbb;border-radius:8px;padding:12px 14px;margin:14px 0}.q b{display:block;font-size:16px;margin-bottom:26px}
  .safe{border:1px solid #b4532a;border-radius:8px;padding:8px 12px;font-size:14px}
  table.who{border-collapse:collapse;width:100%;font-size:14px;margin:8px 0}table.who th,table.who td{border-bottom:1px solid #ddd;padding:7px 6px;text-align:left}table.who td+td,table.who th+th{text-align:center;width:90px}
  table.left td+td{text-align:left;width:auto}table.left td:first-child{width:150px;font-weight:600}.three small{display:block;color:#666;font-size:11.5px;margin-top:2px}.three p+p{margin-top:6px}
  .box{display:inline-block;width:15px;height:15px;border:1.5px solid #333;border-radius:3px;vertical-align:middle}
  .gap{background:#fff3c4;padding:0 3px}.sig{margin-top:18px;font-size:14px}
  @media(max-width:640px){.three{grid-template-columns:1fr}}`;

const shell = (lang: Lang, x: { title: string; heading: string; sub: string; body: string; foot: string; doc: string; audience: string; draft: string }) => printShell({
  lang, title: x.title, draft: x.draft, docLabel: x.doc, heading: x.heading, sub: x.sub, audience: x.audience, bodyHtml: x.body, foot: x.foot,
  printed: lang === 'pt' ? 'Gerado em' : 'Generated on', printButton: lang === 'pt' ? 'Imprimir ou salvar em PDF' : 'Print or save as PDF', extraCss: CSS,
});

/** One page per organisation, in the words of the room: what they told us, what we found, what we thought. */
export function groupSheetHtml(g: ProjectGroup, orgs: OrgFacts[], lang: Lang): string {
  const pt = lang === 'pt';
  const pages = orgs.map(o => {
    const step = nextStep([o], !!g.joint);
    const seen = found(o, lang).map(x => `${esc(x.text)}.<small>${esc(x.source)}</small>`);
    const none = o.official ? (pt ? 'Nenhum mapa oficial marca nível alto no ponto. Vocês conhecem o lugar melhor do que o mapa.' : 'No official map marks a high level at the point. You know the place better than the map does.') : (pt ? 'Falta marcar o lugar no mapa.' : 'The place is not on the map yet.');
    const noted: Array<[string, string | null]> = [
      [pt ? 'Lugar' : 'Place', o.lat == null ? null : placeText(o)],
      [pt ? 'Tamanho' : 'Size', g.joint ? null : sizeText(o, lang, true)], [pt ? 'Terreno' : 'Land', o.tenure ? o.you?.land ?? o.tenure.label : heldBack(o, 'land', lang)], [pt ? 'Quem cuida depois' : 'Who looks after it', o.care || o.careSoFar ? o.you?.care ?? o.care?.label ?? o.careSoFar ?? null : heldBack(o, 'care', lang)], [pt ? 'Quem é atingido' : 'Who is affected', o.people ? o.you?.people ?? o.people : heldBack(o, 'people', lang)],
      ...(o.city ? [[pt ? 'Com o poder público' : 'With public bodies', o.you?.city ?? o.city] as [string, string]] : []), ...(o.watch?.length ? [[pt ? 'Antes de mexer no lugar' : 'Before any work there', (o.you?.watch.length ? o.you.watch : o.watch.map(w => w.text)).join(' ')] as [string, string]] : []),
    ];
    const idea = g.joint?.label ?? o.solution?.label;
    const col = (h: string, html: string) => `<div><h3>${esc(h)}</h3><p>${html}</p></div>`;
    return `<section class="orgpage"><h2>${esc(o.orgName)}: ${pt ? 'a gente entendeu direito?' : 'did we get it right?'}</h2>
      ${o.urgent ? `<p class="safe"><b>${pt ? 'Antes de tudo.' : 'Before anything else.'}</b> ${esc(o.urgent.you)} ${pt ? 'A Defesa Civil já viu?' : 'Has Civil Defence seen it?'}</p>` : ''}
      <div class="three">${col(pt ? 'Vocês nos contaram' : 'You told us', esc(toldUs(o, lang)))}
      ${col(pt ? 'Encontramos' : 'We found', seen.join('</p><p>') || esc(none))}
      ${col(pt ? 'Pensamos' : 'We thought', idea ? `<b>${esc(idea)}</b>${g.joint ? '.' : o.solution?.wantsYou ? `. ${esc(o.solution.wantsYou)}` : o.solution?.plain && !o.solution.kind ? `: ${esc(o.solution.plain)}.` : '.'}${o.solution && !g.joint ? `<small>${esc(solutionBy(o, lang, true))}</small>${o.ownIdea ? `${pt ? 'E vocês contaram:' : 'And you told us:'} ${esc(told(o.ownIdea.you))}` : ''}${alsoTheirs(o, lang, true) ? ` ${esc(alsoTheirs(o, lang, true))}` : ''}` : ''}` : (pt ? 'Vocês é que dizem por onde começar.' : 'You say where to start.'))}</div>
      <h3>${pt ? 'O que temos anotado' : 'What we have noted'}</h3><table class="who left">${noted.map(([l, v]) => `<tr><td>${esc(l)}</td><td>${v ? esc(v) : `<i>${pt ? 'ainda não sabemos' : 'we do not know yet'}</i>`}</td></tr>`).join('')}</table>
      ${o.awaiting && !mayShare(o) ? `<p><b>${pt ? 'O que vocês esperam de nós:' : 'What you are waiting for from us:'}</b> ${esc(told(o.awaiting.you))}</p>` : ''}
      ${doubts(o, lang).map(d => `<div class="q"><b>${esc(d)}</b></div>`).join('')}
      ${inDanger(o) ? `<p class="safe"><b>${pt ? 'Água subindo ou terra se mexendo?' : 'Water rising or ground moving?'}</b> ${pt ? 'Saiam, e liguem para a Defesa Civil: 199.' : 'Leave, and call Civil Defence: 199.'}</p>` : ''}
      ${step.id !== 'ready' && step.id !== 'consent' ? `<div class="q"><b>${esc(questionText(step.id, o, lang, true))}</b></div>` : ''}
      <div class="q"><b>${pt ? 'O que está errado ou falta aqui?' : 'What is wrong or missing here?'}</b></div>
      <p><span class="box"></span> ${pt ? 'Podem mostrar o nosso projeto para quem financia e para a prefeitura.' : 'You may show our project to funders and to the city.'}</p>
      <p class="sig">${pt ? 'Nome, função e data' : 'Name, role and date'}: ______________________________________</p></section>`;
  }).join('');
  return shell(lang, { title: `${g.title} · ${pt ? 'para o grupo' : 'for the group'}`, heading: g.title, sub: orgs.map(o => o.orgName).join(', '), body: pages, doc: pt ? 'Para conversar com o grupo' : 'To talk through with the group', audience: pt ? 'para as organizações do projeto' : 'for the project’s organisations', draft: pt ? 'PARA CONFERIR' : 'TO CHECK',
    foot: pt ? 'Feito com o que cada organização registrou e com mapas oficiais.' : 'Built from what each organisation recorded and from official maps.' });
}

/** The text for a funder or the city, its gaps marked. */
export function draftHtml(g: ProjectGroup, orgs: OrgFacts[], lang: Lang): string {
  const pt = lang === 'pt';
  const blocks = draftFor(g, orgs, lang), n = gapCount(blocks), heading = g.title;
  const body = blocks.map(b => `<h2>${esc(b.title)}</h2>${b.paras.map(p => `<p>${p.map(x => (x.kind === 'text' ? esc(x.text) : `<span class="gap">${esc(outText(x))}</span>`)).join('')}</p>`).join('')}`).join('');
  return shell(lang, { title: heading, heading, sub: n ? (pt ? `${n} ${n === 1 ? 'trecho a completar, marcado' : 'trechos a completar, marcados'}` : `${n} ${n === 1 ? 'part' : 'parts'} to complete, marked`) : '', body, doc: pt ? 'Apresentação do projeto' : 'Project presentation', audience: '', draft: pt ? 'RASCUNHO' : 'DRAFT',
    foot: pt ? 'Valores são estimativas, a não ser quando o texto diz que o orçamento é da organização. Riscos: fontes oficiais citadas no texto.' : 'Amounts are estimates, unless the text says the budget is the organisation’s own. Risks: official sources named in the text.' });
}
