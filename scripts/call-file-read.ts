/**
 * A call's files → the projects read from them, from a terminal.
 *
 * Runs the reading passes of docs/call-files.md on local files, with no server
 * and no database: what the model found, what survived the check, how each
 * project lines up with the platform, and the review a coordinator would see.
 *
 *     npx tsx scripts/call-file-read.ts <file> [<file>…] [--platform platform.json] [--words] [--out reading.json]
 *
 *   --platform  a JSON array of the platform's side per organisation
 *               ({ memberId, orgName, solutionId, solutionLabel, budget, … } —
 *               the `orgs` of GET /api/cohort/:slug/preportfolio work as they are)
 *   --words     also run the third pass (summary, question, points to ask)
 *   --out       where to save everything (default: call-reading.json)
 *
 * ⚠️ Needs ANTHROPIC_API_KEY (or the OpenAI-compatible key). The files are sent
 * to the model provider and nowhere else. Real organisations' files and the
 * output stay OUT of this repository.
 */
import fs from 'node:fs';
import path from 'node:path';
import { extractToString } from '../server/services/fileExtract';
import { asCallFile, readCallFiles, wordsFor, newUsage, PASS_TIMINGS, CALL_FILES_MODEL } from '../server/services/callFileReader';
import { lineUp, reviewScreen, type PlatformProposal, type Words } from '../shared/call-projects';
import { callOverview } from '../shared/call-overview';

const args = process.argv.slice(2);
const value = (name: string) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const paths = args.filter((a, i) => !a.startsWith('--') && !['--platform', '--out'].includes(args[i - 1]));
if (!paths.length) { console.error('usage: npx tsx scripts/call-file-read.ts <file> [<file>…] [--platform platform.json] [--words] [--out reading.json]'); process.exit(1); }

async function main() {
  const files = [];
  for (const [i, p] of paths.entries()) {
    const text = await extractToString(fs.readFileSync(p), path.basename(p));
    files.push(asCallFile(`f${i}`, path.basename(p), text));
    console.log(`file ${i}: ${path.basename(p)} — ${text.length.toLocaleString()} characters`);
  }
  const platformRaw = value('--platform') ? JSON.parse(fs.readFileSync(value('--platform')!, 'utf8')) : [];
  const platform: PlatformProposal[] = (Array.isArray(platformRaw) ? platformRaw : platformRaw.orgs ?? []).map((o: any) => ({
    memberId: o.memberId, orgName: o.orgName, bairro: o.bairro ?? null, place: o.place ?? null,
    solutionId: o.solutionId ?? null, solutionLabel: o.solutionLabel ?? null, budget: o.budget ?? null, size: o.size ?? null,
  }));

  console.log(`\nreading with ${CALL_FILES_MODEL}…`);
  const usage = newUsage(); const raws: unknown[] = [];
  const reading = await readCallFiles(files, { onProgress: (d, t) => console.log(`  project ${d}/${t}`), usage, onRaw: r => raws.push(r) });
  console.log(`tokens: ${usage.calls} calls · ${usage.input.toLocaleString()} in · ${usage.cacheWrite.toLocaleString()} cache written · ${usage.cacheRead.toLocaleString()} cache read · ${usage.output.toLocaleString()} out`);
  console.log(`\n${reading.call.name} · ${reading.call.funder} · ${reading.call.proponent} — ${(reading.ms / 1000).toFixed(0)} s`);
  if (reading.missed.length) console.log(`missed:\n${reading.missed.map(m => '  ' + m).join('\n')}`);

  const screens = []; const allWords: Record<string, Words> = {};
  for (const p of reading.projects) {
    const l = lineUp(p, platform);
    const t0 = Date.now();
    const words = args.includes('--words') ? await wordsFor(l, files) : null;
    if (words) allWords[p.key] = words;
    const screen = reviewScreen(l, files, words, reading.call.funder || 'edital');
    screens.push({ ...screen, wordsMs: words ? Date.now() - t0 : null, rawWords: words });
    console.log(`\n■ ${p.organisation.name} — ${p.title}`);
    console.log(`  platform: ${l.platform ? `${l.platform.orgName} · ${l.platform.solutionLabel ?? 'no proposal'}` : '— no organisation matched'}`);
    console.log(`  relation: ${l.relation}${l.overlap ? ` (via “${l.overlap.name}”, price ${l.price ?? 'n/a'})` : ''}`);
    console.log(`  totals: ${p.totals.map(t => `${t.amount.toLocaleString('pt-BR')} [${t.source.filename}]`).join(' · ') || '—'}`);
    console.log(`  items: ${p.items.length} (${p.items.filter(i => i.amount != null).length} priced) · nature-based ${l.natureBased.toLocaleString('pt-BR')} of ${l.priced.toLocaleString('pt-BR')}`);
    for (const c of l.contradictions) console.log(`  ≠ ${c.what}: ${c.values.map(v => v.amount.toLocaleString('pt-BR')).join(' vs ')}`);
    if (p.dropped.length) console.log(`  dropped by the check (${p.dropped.length}):\n${p.dropped.map(d => '    ' + d).join('\n')}`);
    console.log(`  → ${screen.summary}`);
    console.log(`  ? ${screen.question}`);
    for (const a of screen.ask) console.log(`    ask: ${a.point}`);
  }
  // What a coordinator sees the moment the files are read, before answering anything.
  const overview = callOverview({ label: reading.call.funder || 'edital', reading, files, platform, answers: {}, words: allWords });
  console.log(`\n── overview · promised ${overview.promised?.count ?? '—'} · required: ${overview.requirements.map(r => r.text).join(' | ') || '—'}`);
  for (const f of overview.findings) console.log(`  [${f.id}] ${f.text}`);
  for (const p of overview.projects) {
    console.log(`\n□ ${p.organisation} — ${p.title}\n  money: ${p.money.map(m => `${m.amount.toLocaleString('pt-BR')} ${m.how}${m.how === 'summed' ? ` ×${m.lines}` : ''} [${m.filename}]`).join(' · ')}`);
    for (const d of p.details ?? []) console.log(`  ${d.kind}: ${d.text}${d.number != null ? ` (${d.number})` : ''}`);
    for (const q of p.points) console.log(`  • ${q.text}`);
  }
  const out = value('--out') ?? 'call-reading.json';
  for (const [id, ms] of Object.entries(PASS_TIMINGS)) console.log(`timing ${id}: ${ms.length} call(s) · slowest ${Math.max(...ms)} ms · all ${ms.join(', ')}`);
  fs.writeFileSync(out, JSON.stringify({ reading, words: allWords, overview, screens, usage, raws, files }, null, 2));
  console.log(`\nsaved: ${out}`);
}
main().catch(e => { console.error(e); process.exit(1); });
