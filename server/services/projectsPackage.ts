// ============================================================================
// THE PROJECTS, IN ONE ZIP — docs/call-files.md → "Everything, to take away"
// ============================================================================
// For a coordination that wants to work its own way: the same content as the
// Projects page, as files anybody can open, edit and send. Built at the click
// from the records as they stand; nothing is stored.
//
// The pages are HTML because the server has no PDF printer: they open in any
// browser, print to PDF from there, and open in Word for editing. Contact
// emails and phones saved on the platform are never in it; the original files
// go in exactly as they were added, and START-HERE says so.
// ============================================================================

import JSZip from 'jszip';
import { amountRange, hazardWords, type CallOverview } from '@shared/call-overview';
import type { Lang } from '@shared/call-projects';
import { buildOverviewWorkbook, renderOverviewHtml, type ExtraSheet } from './callOverviewFiles';
import { esc, printShell } from './printShell';

export interface PackageGroup {
  title: string; organisations: string[]; solutions: string[]; budget: { low: number; high: number } | null; unpriced: string[];
  horizon: string; why: string; synergies: string[]; cautions: string[]; story: string;
}
export interface PackageOrg { name: string; bairro: string; solution: string; budget: { low: number; high: number } | null; facts: string; profileHtml: string | null }
export interface PackageInput {
  network: string; lang: Lang; at: Date;
  applications: Array<{ overview: CallOverview; originals: Array<{ filename: string; bytes: Buffer | null }> }>;
  groups: PackageGroup[]; suggestedHtml: string | null; reportHtml: string | null; reportAt: string | null;
  organisations: PackageOrg[];
}

/** A name every system can write as a file. */
export const fileName = (s: string, fallback: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9._ -]+/g, ' ').replace(/\s+/g, ' ').trim().replace(/^\.+/, '').slice(0, 80).trim() || fallback;
/** Two of one name never overwrite each other. */
const unique = () => {
  const used = new Set<string>();
  return (name: string, ext = '') => { let n = name, i = 2; while (used.has((n + ext).toLowerCase())) n = `${name} ${i++}`; used.add((n + ext).toLowerCase()); return n + ext; };
};
/** "Orçamento.xlsx" keeps its extension when its name is cleaned. */
const originalName = (f: string) => { const m = f.match(/^(.*?)(\.[A-Za-z0-9]{1,5})?$/)!; return [fileName(m[1], 'arquivo'), m[2] ?? ''] as const; };

function forAi(i: PackageInput): string {
  const say = (pt: string, en: string) => (i.lang === 'en' ? en : pt), L: string[] = [];
  L.push(`# ${i.network}: ${say('projetos', 'projects')}`, '', say(
    `Dados da plataforma em ${i.at.toISOString().slice(0, 10)}. Valores de candidaturas são pedidos, não aprovados. Valores da plataforma são estimativas.`,
    `Platform data on ${i.at.toISOString().slice(0, 10)}. Amounts in applications are requested, not approved. Platform amounts are estimates.`), '');
  for (const { overview: o } of i.applications) {
    L.push(`## ${say('Candidatura', 'Application')}: ${o.label}`, '', `${say('Pedido ao todo', 'Requested in all')}: ${amountRange(o.asked, i.lang)}`);
    if (o.promised) L.push(`${say('Projetos previstos', 'Projects planned')}: ${o.promised.count}`);
    if (o.requirements.length) L.push(`${say('Exigido de cada projeto', 'Required of each project')}: ${o.requirements.map(r => r.text).join('; ')}`);
    if (o.findings.length) L.push('', `### ${say('O que os arquivos mostram', 'What the files show')}`, ...o.findings.map(f => `- ${f.text}`));
    for (const p of o.projects) {
      const of = (k: string) => (p.details ?? []).filter(d => d.kind === k).map(d => d.text);
      L.push('', `### ${p.title}`, `- ${say('Organização', 'Organisation')}: ${p.organisation}${p.likely ? ` (${say('na plataforma, provavelmente', 'probably, on the platform,')} ${p.likely})` : ''}`);
      const row = (label: string, v: string | null | undefined) => { if (v) L.push(`- ${label}: ${v}`); };
      row(say('O que faz', 'What it does'), p.summary); row(say('Lugar', 'Place'), p.place?.value); row(say('Pede', 'Asks for'), amountRange(p.asked, i.lang));
      row(say('Prazo', 'How long'), of('prazo').join('; ')); row(say('Pessoas', 'People'), of('pessoas').join('; ')); row(say('Entrega', 'Delivers'), of('entrega').join('; ')); row(say('Etapas', 'Steps'), of('etapa').join('; '));
      row(say('Partes', 'Parts'), p.parts.map(x => [x.name, x.size, x.amount != null ? amountRange({ low: x.amount, high: x.amount }, i.lang) : null].filter(Boolean).join(', ')).join('; '));
      row(say('Terreno', 'Land'), p.land?.value); row(say('Pontos em aberto', 'Open points'), p.points.map(q => q.text).join(' '));
      row(say('Respostas registradas', 'Recorded answers'), p.replies.map(r => `${r.point} “${r.answer}”`).join(' '));
      if (p.platform?.hazards.length) row(say('Risco oficial no lugar marcado', 'Official risk at the marked place'), p.platform.hazards.map(h => `${hazardWords(h, i.lang)} (${h.source})`).join('; '));
    }
    L.push('');
  }
  if (i.groups.length) {
    L.push(`## ${say('Projetos que as organizações podem fazer juntas (sugestão)', 'Projects the organisations could do together (suggestion)')}`);
    for (const g of i.groups) L.push('', `### ${g.title}`, `- ${say('Organizações', 'Organisations')}: ${g.organisations.join(', ')}`, `- ${say('Soluções', 'Solutions')}: ${g.solutions.join(', ') || '—'}`, `- ${say('Estimativa', 'Estimate')}: ${amountRange(g.budget, i.lang)}${g.unpriced.length ? ` (${say('sem valor', 'no amount')}: ${g.unpriced.join(', ')})` : ''}`,
      ...(g.why ? [g.why] : []), ...g.synergies.map(x => `- ${x}`), ...g.cautions.map(x => `- ${say('Atenção', 'Caution')}: ${x}`), ...(g.story ? [g.story] : []));
    L.push('');
  }
  L.push(`## ${say('Organizações', 'Organisations')}`, '', ...i.organisations.flatMap(o => [`### ${o.name}`, o.facts || say('Ainda sem registro.', 'Nothing recorded yet.'), '']));
  return L.join('\n');
}

export async function buildProjectsZip(i: PackageInput): Promise<Buffer> {
  const en = i.lang === 'en', say = (pt: string, e: string) => (en ? e : pt);
  const zip = new JSZip(), list: Array<[string, string]> = [];
  const put = (path: string, body: string | Buffer, what?: string) => { zip.file(path, body); if (what) list.push([path, what]); };

  const extra: ExtraSheet[] = [
    { name: say('Projetos em conjunto', 'Joint projects'), widths: [38, 50, 40, 18, 18, 26, 70, 70], money: [3, 4],
      header: [say('Projeto sugerido', 'Suggested project'), say('Organizações', 'Organisations'), say('Soluções', 'Solutions'), say('Estimativa, menor (R$)', 'Estimate, lowest (R$)'), say('Estimativa, maior (R$)', 'Estimate, highest (R$)'), say('Quando pode começar', 'When it can start'), say('Por que juntas', 'Why together'), say('Atenção', 'Caution')],
      rows: i.groups.map(g => [g.title, g.organisations.join('\n'), g.solutions.join('\n'), g.budget?.low, g.budget?.high, g.horizon, g.why, g.cautions.join('\n')]) },
    { name: say('Organizações', 'Organisations'), widths: [38, 26, 34, 18, 18, 40], money: [3, 4],
      header: [say('Organização', 'Organisation'), say('Bairro', 'Neighbourhood'), say('Proposta', 'Proposal'), say('Estimativa, menor (R$)', 'Estimate, lowest (R$)'), say('Estimativa, maior (R$)', 'Estimate, highest (R$)'), say('Candidaturas em que está', 'Applications it is in')],
      rows: i.organisations.map(o => [o.name, o.bairro, o.solution, o.budget?.low, o.budget?.high, i.applications.filter(a => a.overview.projects.some(p => p.organisation === o.name)).map(a => a.overview.label).join(', ')]) },
  ];
  put(say('projetos.xlsx', 'projects.xlsx'), await buildOverviewWorkbook(i.applications.map(a => a.overview), i.lang, extra), say('uma linha por projeto e por organização, com o arquivo e o trecho de onde veio cada valor', 'one row per project and per organisation, with the file and passage each value came from'));
  if (i.reportHtml) put(say('relatorio.html', 'report.html'), i.reportHtml, say(`o que as organizações têm em comum (gerado em ${i.reportAt ?? '—'})`, `what the organisations have in common (made on ${i.reportAt ?? '—'})`));
  if (i.suggestedHtml) put(say('projetos-em-conjunto.html', 'joint-projects.html'), i.suggestedHtml, say('os projetos sugeridos, um por página', 'the suggested projects, one per page'));

  const profiles = say('organizacoes', 'organisations'), nameOrg = unique();
  const withProfile = i.organisations.filter(o => o.profileHtml);
  for (const o of withProfile) put(`${profiles}/${nameOrg(fileName(o.name, 'organizacao'), '.html')}`, o.profileHtml!);
  if (withProfile.length) list.push([`${profiles}/`, say(`o perfil de cada uma das ${withProfile.length} organizações`, `the profile of each of the ${withProfile.length} organisations`)]);

  const apps = say('candidaturas', 'applications'), nameApp = unique();
  const lost: string[] = [];
  for (const a of i.applications) {
    const dir = `${apps}/${nameApp(fileName(a.overview.label, 'candidatura'))}`, nameFile = unique();
    put(`${dir}/${say('o-que-foi-lido.html', 'what-was-read.html')}`, renderOverviewHtml(a.overview, i.lang));
    for (const f of a.originals) { if (f.bytes) put(`${dir}/${say('originais', 'originals')}/${nameFile(...originalName(f.filename))}`, f.bytes); else lost.push(f.filename); }
    list.push([`${dir}/`, say('o que a plataforma leu e os arquivos originais', 'what the platform read, and the original files')]);
  }
  put(say('para-ia.md', 'for-ai.md'), forAi(i), say('tudo em texto, para colar em um assistente de IA ou reaproveitar em outro documento', 'all of it as text, to paste into an AI assistant or reuse in another document'));

  const notes = [
    say('As páginas .html abrem no navegador (de lá, imprimir ou salvar em PDF) e também no Word, para editar. Os mapas precisam de internet.', 'The .html pages open in a browser (print or save as PDF from there) and also in Word, to edit. The maps need internet.'),
    say('Valores de candidaturas são pedidos, não aprovados. Valores da plataforma são estimativas.', 'Amounts in applications are requested, not approved. Platform amounts are estimates.'),
    say('Emails e telefones guardados na plataforma não estão aqui. Os arquivos originais vão exatamente como foram adicionados e podem ter dados pessoais: confira antes de enviar a alguém.', 'Contact emails and phones saved on the platform are not here. The original files go in exactly as they were added and may hold personal data: check before sending them to anyone.'),
    ...(lost.length ? [say(`Não foi possível incluir o original de: ${lost.join(', ')}.`, `The original could not be included for: ${lost.join(', ')}.`)] : []),
  ];
  zip.file(say('LEIA-PRIMEIRO.html', 'START-HERE.html'), printShell({
    lang: i.lang, title: i.network, draft: say('DOCUMENTO DE TRABALHO', 'WORKING DOCUMENT'), docLabel: say('Projetos', 'Projects'), heading: i.network,
    sub: say('O que há nesta pasta', 'What is in this folder'), audience: say('Para a coordenação da rede.', 'For the coordination of the network.'),
    bodyHtml: `<table><tbody>${list.map(([p, w]) => `<tr><td><strong>${esc(p)}</strong></td><td>${esc(w)}</td></tr>`).join('')}</tbody></table><ul>${notes.map(n => `<li>${esc(n)}</li>`).join('')}</ul>`,
    foot: say('Feito dos registros da plataforma no momento em que foi baixado.', 'Made from the platform’s records at the moment it was downloaded.'),
    printed: say('Gerado em', 'Generated on'), printButton: say('Imprimir ou salvar em PDF', 'Print or save as PDF'),
    extraCss: 'table{width:100%;border-collapse:collapse;font-size:13.5px;margin:14px 0}td{border-bottom:1px solid #d9e0da;padding:7px 12px 7px 0;vertical-align:top}ul{padding-left:20px;font-size:13.5px}li{margin:6px 0}',
  }));
  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}
