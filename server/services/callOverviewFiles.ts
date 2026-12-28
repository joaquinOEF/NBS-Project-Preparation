// An application's overview, to take away: a workbook and a printable page
// (docs/call-files.md → "The overview"). The same data as the screen
// (shared/call-overview.ts), nothing computed here. Every value keeps the file
// and the passage it came from, so it can be checked without the platform.

import { amountRange, DETAIL_LABEL, fileWords, hazardWords, type CallOverview, type OverviewProject } from '@shared/call-overview';
import type { CallDetail, Lang, Source } from '@shared/call-projects';
import { esc as escape, printShell } from './printShell';

/** An amount never breaks between "R$" and its number. */
const esc = (s: string) => escape(s).replace(/R\$ (?=\d)/g, 'R$&nbsp;');

const months = (p: OverviewProject) => Array.from(new Set((p.details ?? []).filter(d => d.kind === 'prazo').map(d => d.number)));
/** A cell a spreadsheet program would run as a formula is text here: these words come from files. */
const cell = (v: string | number | null | undefined) => typeof v === 'string' && /^[=+\-@\t\r]/.test(v) ? `'${v}` : v ?? '';

type Cell = string | number | null | undefined;
export interface ExtraSheet { name: string; header: string[]; rows: Cell[][]; widths: number[]; money?: number[] }

/** `extra` goes after the applications' sheets, or stands alone when there is no application. */
export async function buildOverviewWorkbook(overviews: CallOverview[], lang: Lang, extra: ExtraSheet[] = []): Promise<Buffer> {
  const mod: any = await import('exceljs');
  const ExcelJS = mod.Workbook ? mod : mod.default;
  const wb = new ExcelJS.Workbook();
  const say = (pt: string, en: string) => (lang === 'en' ? en : pt);
  const sheet = (name: string, header: string[], rows: Cell[][], widths: number[], money: number[] = []) => {
    const ws = wb.addWorksheet(name);
    ws.addRow(header);
    ws.getRow(1).font = { bold: true };
    ws.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE6E2D6' } };
    for (const r of rows) ws.addRow(r.map(cell));
    ws.columns.forEach((col: any, i: number) => { col.width = widths[i] ?? 18; col.alignment = { wrapText: true, vertical: 'top' }; if (money.includes(i)) col.numFmt = '"R$" #,##0'; });
    ws.views = [{ state: 'frozen', xSplit: 1, ySplit: 1 }];
    ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: header.length } };
  };
  const from = (s: Source | null | undefined) => [s?.filename ?? '', s?.quote ?? ''];
  const each = <T,>(f: (o: CallOverview, p: OverviewProject) => T[]) => overviews.flatMap(o => o.projects.flatMap(p => f(o, p)));

  if (overviews.length) {
  sheet(say('Projetos', 'Projects'), [
    say('Projeto', 'Project'), say('Organização', 'Organisation'), say('Candidatura', 'Application'), say('Lugar', 'Place'), say('Pedido, menor (R$)', 'Requested, lowest (R$)'), say('Pedido, maior (R$)', 'Requested, highest (R$)'),
    say('Meses', 'Months'), say('Pessoas', 'People'), say('O que vai entregar', 'What it will deliver'), say('Documento do terreno nos arquivos', 'Land document in the files'), say('O que faz', 'What it does'),
    say('Proposta na plataforma', 'Proposal on the platform'), say('Estimativa da plataforma', 'Platform estimate'), say('Risco oficial no lugar', 'Official risk at the place'), say('Pontos em aberto', 'Open points'),
  ], each((o, p) => [[
    p.title, p.organisation, o.label, p.place?.value, p.asked?.low, p.asked?.high, months(p).join(say(' ou ', ' or ')),
    (p.details ?? []).filter(d => d.kind === 'pessoas').map(d => d.text).join('\n'), (p.details ?? []).filter(d => d.kind === 'entrega').map(d => d.text).join('\n'),
    p.land?.documented ? say('sim', 'yes') : p.land ? say('não', 'no') : say('não informado', 'not stated'), p.summary,
    p.platform?.solution, p.platform?.budget ? amountRange(p.platform.budget, lang) : '', (p.platform?.hazards ?? []).map(h => `${hazardWords(h, lang)} (${h.source})`).join('\n'), p.points.map(q => q.text).join('\n'),
  ]]), [34, 30, 18, 34, 18, 18, 9, 40, 48, 18, 50, 28, 26, 30, 60], [4, 5]);

  sheet(say('Valores por arquivo', 'Amounts by file'), [say('Projeto', 'Project'), say('Organização', 'Organisation'), say('Valor (R$)', 'Amount (R$)'), say('Como', 'How'), say('Arquivo', 'File'), say('Trecho', 'Passage')],
    each((_, p) => p.money.map(m => [p.title, p.organisation, m.amount, m.how === 'stated' ? say('total escrito no arquivo', 'total written in the file') : say(`soma de ${m.lines} linhas que citam “${m.name}”`, `sum of ${m.lines} lines that name “${m.name}”`), m.filename, m.source?.quote ?? ''])),
    [34, 30, 18, 34, 40, 70], [2]);

  sheet(say('Partes e orçamento', 'Parts and budget'), [say('Projeto', 'Project'), say('Organização', 'Organisation'), say('Parte', 'Part'), say('Valor (R$)', 'Amount (R$)'), say('Tamanho', 'Size'), say('Baseada na natureza', 'Nature-based'), say('Arquivo', 'File'), say('Trecho', 'Passage')],
    each((_, p) => p.parts.map(x => [p.title, p.organisation, x.name, x.amount, x.size, x.nature ? say('sim', 'yes') : say('não', 'no'), ...from(x.source)])), [34, 30, 44, 16, 16, 14, 40, 70], [3]);

  sheet(say('Prazo, pessoas, entregas', 'Time, people, deliverables'), [say('Projeto', 'Project'), say('Organização', 'Organisation'), say('Sobre', 'About'), say('O que está escrito', 'What is written'), say('Arquivo', 'File'), say('Trecho', 'Passage')],
    each((_, p) => (p.details ?? []).map(d => [p.title, p.organisation, DETAIL_LABEL[d.kind][lang === 'en' ? 1 : 0], d.text, ...from(d.source)])), [34, 30, 20, 60, 40, 70]);

  sheet(say('Pontos em aberto', 'Open points'), [say('Projeto', 'Project'), say('Organização', 'Organisation'), say('Ponto', 'Point'), say('Resposta registrada', 'Recorded answer'), say('Arquivo', 'File'), say('Trecho', 'Passage')],
    each((_, p) => [...p.points.map(q => [p.title, p.organisation, q.text, '', ...from(q.source)]), ...p.replies.map(r => [p.title, p.organisation, r.point, r.answer, '', ''])]), [34, 30, 80, 40, 40, 70]);

  sheet(say('Sobre a candidatura', 'About the application'), [say('Candidatura', 'Application'), say('O que', 'What'), say('Texto', 'Text'), say('Arquivo', 'File'), say('Trecho', 'Passage')],
    overviews.flatMap(o => [
      ...(o.promised ? [[o.label, say('Projetos previstos', 'Projects planned'), String(o.promised.count), ...from(o.promised.source)]] : []),
      ...o.requirements.map(r => [o.label, say('Exigido de cada projeto', 'Required of each project'), r.text, ...from(r.source)]),
      ...o.findings.map(f => [o.label, say('Diferença ou falta', 'Difference or gap'), f.text, f.files.join('\n'), '']),
      ...o.others.map(x => [o.label, say('Na plataforma, fora desta candidatura', 'On the platform, not in this application'), [x.orgName, x.bairro, x.solution, x.budget ? amountRange(x.budget, lang) : null].filter(Boolean).join(' · '), '', '']),
      [o.label, say('Leitura', 'Reading'), say(`Valores pedidos, não aprovados. Lido em ${o.readAt.slice(0, 10)} dos arquivos: ${o.files.join(', ')}.`, `Amounts are requested, not approved. Read on ${o.readAt.slice(0, 10)} from: ${o.files.join(', ')}.`), '', ''],
    ]), [20, 34, 90, 40, 70]);
  }
  for (const x of extra) sheet(x.name, x.header, x.rows, x.widths, x.money);
  return Buffer.from(await wb.xlsx.writeBuffer());
}

const CSS = `
  h2 { font-size: 18px; margin: 30px 0 4px; } h3 { font-size: 14px; margin: 18px 0 4px; } p { margin: 4px 0; } ul { margin: 4px 0; padding-left: 20px; } li { margin: 3px 0; }
  table { width: 100%; border-collapse: collapse; font-size: 12.5px; margin: 8px 0; } th { text-align: left; color: #5c665f; font-weight: 600; } th, td { border-bottom: 1px solid #d9e0da; padding: 6px 8px 6px 0; vertical-align: top; } .n { text-align: right; white-space: nowrap; }
  .meta { color: #5c665f; font-size: 13px; } .big { font-size: 16px; } .proj { break-before: page; } .proj:first-of-type { break-before: auto; } h2, h3 { break-after: avoid; } li, tr { break-inside: avoid; }`;

/** The whole application, or only the projects whose keys are given. */
export function renderOverviewHtml(o: CallOverview, lang: Lang, only?: string[]): string {
  const say = (pt: string, en: string) => (lang === 'en' ? en : pt), n = lang === 'en' ? 1 : 0;
  const shown = only?.length ? o.projects.filter(p => only.includes(p.key)) : o.projects;
  const single = shown.length === 1 && !!only?.length ? shown[0] : null;
  const at = fileWords(o.files, lang);
  const who = (p: OverviewProject) => p.organisation + (p.likely ? say(` (na plataforma, provavelmente ${p.likely})`, ` (probably ${p.likely} on the platform)`) : '');
  const ul = (xs: string[]) => `<ul>${xs.map(x => `<li>${esc(x)}</li>`).join('')}</ul>`;
  const block = (title: string, html: string) => html ? `<h3>${esc(title)}</h3>${html}` : '';
  const project = (p: OverviewProject) => {
    const of = (k: CallDetail['kind']) => (p.details ?? []).filter(d => d.kind === k).map(d => d.text);
    const natural = p.parts.filter(x => x.nature), other = p.parts.filter(x => !x.nature && x.amount != null);
    const part = (x: OverviewProject['parts'][number]) => [x.name, x.size, x.amount != null ? amountRange({ low: x.amount, high: x.amount }, lang) : null].filter(Boolean).join(' · ');
    return `<section class="proj">${single ? '' : `<h2>${esc(p.title)}</h2>`}
      ${single ? '' : `<p class="meta">${esc([who(p), p.place?.value].filter(Boolean).join(' · '))}</p>`}
      ${p.summary ? `<p class="big">${esc(p.summary)}</p>` : ''}
      <p><strong>${esc(amountRange(p.asked, lang))}</strong> ${say('pedidos, não aprovados', 'requested, not approved')}${months(p).length ? ` · ${esc(months(p).join(say(' ou ', ' or ')))} ${say('meses', 'months')}` : ''}${p.cobenefits.length ? ` · ${esc(p.cobenefits.join(', '))}` : ''}</p>
      ${block(say('Pontos em aberto', 'Open points'), p.points.length ? ul(p.points.map(q => q.text)) : '')}
      ${block(say('Respostas registradas', 'Recorded answers'), p.replies.length ? ul(p.replies.map(r => `${r.point} “${r.answer}”`)) : '')}
      ${(['pessoas', 'entrega', 'etapa'] as const).map(k => block(DETAIL_LABEL[k][n], of(k).length ? ul(of(k)) : '')).join('')}
      ${block(say('Partes baseadas na natureza', 'Nature-based parts'), natural.length ? ul(natural.map(part)) : '')}
      ${block(say('Outras partes com valor', 'Other parts with an amount'), other.length ? ul(other.map(part)) : '')}
      ${p.money.length > 1 ? block(say('Valor em cada arquivo', 'Amount in each file'), ul(p.money.map(m => `${amountRange({ low: m.amount, high: m.amount }, lang)} ${at.in(m.filename)}${m.how === 'summed' ? say(` (soma de ${m.lines} linhas que citam “${m.name}”)`, ` (sum of ${m.lines} lines that name “${m.name}”)`) : ''}`))) : ''}
      ${p.land ? block(say('Terreno, segundo os arquivos', 'Land, according to the files'), `<p>${esc(p.land.value)}</p>`) : ''}
      ${p.platform ? block(say('O que está na plataforma', 'What the platform has'), ul([
        p.platform.solution ? `${say('Proposta', 'Proposal')}: ${p.platform.solution}${p.platform.budget ? `, ${amountRange(p.platform.budget, lang)} (${say('estimativa', 'estimate')})` : ''}` : say('Ainda sem proposta.', 'No proposal yet.'),
        ...(p.platform.hazards.length ? [`${say('Risco oficial no lugar marcado', 'Official risk at the marked place')}: ${p.platform.hazards.map(h => `${hazardWords(h, lang)} (${h.source})`).join('; ')}`] : []),
        ...p.platform.said.map(s => `${s.label}: ${s.text}`),
        ...p.platform.plans.map(x => `${x.title}: ${x.connection}`),
      ])) : ''}</section>`;
  };
  const table = single ? '' : `
    <p class="big">${esc(say(`${o.projects.length} projetos, ${amountRange(o.asked, lang)} pedidos.`, `${o.projects.length} projects, ${amountRange(o.asked, lang)} requested.`))}${o.promised ? ` ${esc(say(`A candidatura prevê ${o.promised.count} ao todo.`, `The application plans ${o.promised.count} in all.`))}` : ''}</p>
    ${o.findings.length ? `<h3>${say('O que os arquivos mostram', 'What the files show')}</h3>${ul(o.findings.map(f => f.text))}` : ''}
    <table><thead><tr><th>${say('Projeto', 'Project')}</th><th class="n">${say('Pedido', 'Requested')}</th><th class="n">${say('Meses', 'Months')}</th><th>${say('Terreno', 'Land')}</th></tr></thead><tbody>${shown.map(p => `<tr><td><strong>${esc(p.title)}</strong><br>${esc([who(p), p.place?.value].filter(Boolean).join(' · '))}</td><td class="n">${esc(amountRange(p.asked, lang))}</td><td class="n">${esc(months(p).join(say(' ou ', ' or ')) || '—')}</td><td>${p.land?.documented ? say('com documento', 'document shown') : p.land ? say('sem documento nos arquivos', 'no document in the files') : say('não informado', 'not stated')}</td></tr>`).join('')}</tbody></table>
    ${o.requirements.length ? `<h3>${say('O que a candidatura exige de cada projeto', 'What the application requires of each project')}</h3>${ul(o.requirements.map(r => r.text))}` : ''}
    ${o.others.length ? `<h3>${say('Na plataforma, fora desta candidatura', 'On the platform, not in this application')}</h3>${ul(o.others.map(x => [x.orgName, x.bairro, x.solution, x.budget ? amountRange(x.budget, lang) : null].filter(Boolean).join(' · ')))}` : ''}`;
  return printShell({
    lang, title: single ? single.title : o.label, heading: single ? single.title : `${say('Projetos da candidatura', 'Projects of the application')} · ${o.label}`,
    draft: say('DOCUMENTO DE TRABALHO', 'WORKING DOCUMENT'), docLabel: say('Candidatura', 'Application'),
    sub: single ? [who(single), single.place?.value, o.label].filter(Boolean).join(' · ') : o.files.join(' · '),
    audience: say('Para a coordenação da rede.', 'For the coordination of the network.'),
    bodyHtml: table + shown.map(project).join(''),
    foot: say(`Lido dos arquivos da candidatura em ${o.readAt.slice(0, 10)}. Os valores são pedidos, não aprovados. O trecho de onde veio cada informação está na planilha.`, `Read from the application's files on ${o.readAt.slice(0, 10)}. Amounts are requested, not approved. The passage each value came from is in the spreadsheet.`),
    printed: say('Gerado em', 'Generated on'), printButton: say('Imprimir ou salvar em PDF', 'Print or save as PDF'), extraCss: CSS,
  });
}
