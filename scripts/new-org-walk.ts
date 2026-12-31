// ============================================================================
// AN ORGANISATION NOBODY DESIGNED FOR — from an empty invite to its project page
// ============================================================================
// The other simulators start from a record. This one starts from nothing: an
// invite, a chat, and a person with a life of their own (a persona file written
// by somebody who has not read this code). A model plays the person through the
// real chat route, the platform's own model answers, and whatever the project
// pages end up saying was produced by the platform alone.
//
// Needs a server with the REAL model and the test routes, on a scratch database:
//   NEW_ORG_BASE=http://localhost:5160 npx tsx scripts/new-org-walk.ts <folder with orgs.json> [org id …]
// Personas are invented people. Never put a real organisation in one.
// ============================================================================
import * as fs from 'fs';
import * as path from 'path';
import { uploadNotice } from '../shared/cbo-upload-notices';
import { encontroClosed, type CboState } from '../shared/cbo-schema';

const BASE = process.env.NEW_ORG_BASE || 'http://localhost:5160';
const DIR = process.argv[2], ONLY = process.argv.slice(3);
const MODEL = process.env.NEW_ORG_MODEL || 'claude-sonnet-5-6';
const MAX_TURNS: Record<number, number> = { 1: 45, 2: 50, 3: 60, 4: 45 };
const usage = { in: 0, out: 0 };
interface Persona { id: string; name: string; neighbourhood: string; contact_first_name: string; contact_role: string; lat: number; lng: number; voice: string; biography: string; truths: Array<{ topic: string; fact: string; exact_words?: string | null }>; files?: string[] }

const post = async (p: string, body: unknown, headers: Record<string, string> = {}) => {
  for (let i = 0; i < 30; i++) {
    const r = await fetch(`${BASE}${p}`, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body ?? {}) });
    if (r.status === 409 && p.endsWith('/chat')) { await new Promise(x => setTimeout(x, 2000)); continue; }
    if (!r.ok) throw new Error(`${p} → ${r.status} ${(await r.text()).slice(0, 200)}`);
    return r;
  }
  throw new Error(`${p} stayed busy`);
};
const json = async (r: Response): Promise<any> => r.json();

async function player(p: Persona, n: number, log: string[], onScreen: string, options: string[], note = ''): Promise<{ choice: string | null; text: string | null }> {
  const system = `Você é ${p.contact_first_name}, ${p.contact_role} de "${p.name}", em Porto Alegre, conversando pelo celular com um aplicativo que ajuda organizações comunitárias a preparar um projeto. Responda SEMPRE como essa pessoa.

COMO VOCÊ ESCREVE: ${p.voice}

O QUE É VERDADE SOBRE VOCÊS:
${p.biography}
${p.truths.map(t => `- ${t.topic}: ${t.fact}${t.exact_words ? ` (você diria: "${t.exact_words}")` : ''}`).join('\n')}

REGRAS: conte só o que foi perguntado, sem despejar tudo de uma vez. Nunca invente fato importante que não esteja acima: se não sabe, diga que não sabe do seu jeito. Se uma opção da tela diz bem o que você quer dizer, escolha ela (choice = rótulo EXATO). Se nenhuma diz direito, escreva com as suas palavras (text). Mude de ideia quando a biografia diz que muda. Se o aplicativo repetir de volta algo errado sobre vocês, corrija. Este é o encontro ${n} de 4.${note}`;
  const user = `CONVERSA ATÉ AQUI:\n${log.slice(-14).join('\n') || '(começo)'}\n\nNA TELA AGORA:\n${onScreen}\n\nOPÇÕES:\n${options.map(o => `- ${o}`).join('\n') || '(nenhuma: escreva)'}`;
  for (let i = 0; i < 4; i++) {
    const r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST', headers: { 'content-type': 'application/json', 'x-api-key': process.env.ANTHROPIC_API_KEY!, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({ model: MODEL, max_tokens: 3000, output_config: { effort: 'low', format: { type: 'json_schema', schema: { type: 'object', additionalProperties: false, required: ['choice', 'text'], properties: { choice: { type: ['string', 'null'] }, text: { type: ['string', 'null'] } } } } }, system, messages: [{ role: 'user', content: user }] }),
    });
    if (!r.ok) { const t = await r.text(); if (r.status < 500 && r.status !== 429) throw new Error(`player ${r.status} ${t.slice(0, 200)}`); await new Promise(x => setTimeout(x, 4000 * (i + 1))); continue; }
    const d = await json(r); usage.in += d.usage.input_tokens; usage.out += d.usage.output_tokens;
    try { return JSON.parse(d.content.filter((b: any) => b.type === 'text').map((b: any) => b.text).join('')); } catch { /* asked again */ }
  }
  return { choice: null, text: 'Não sei dizer agora.' };
}

const zones: any[] = (() => { const d = JSON.parse(fs.readFileSync('client/public/sample-data/porto-alegre-neighborhood-zones.json', 'utf8')); return (d.features ?? d.zones).map((f: any) => f.properties ?? f); })();
const flat = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
/** Exactly what the app's map sends (formatMapResult in cbo-profile.tsx): the checkpoint only reads a zone that carries its official figures. */
function mapReply(p: Persona, params: any, pin: string): string {
  const z = zones.find(x => flat(String(x.neighbourhoodName ?? '')) === flat(p.neighbourhood.replace(/\(.*\)/, '')));
  if (!z) throw new Error(`no neighbourhood called ${p.neighbourhood}`);
  const pct = (r: number | null | undefined) => Math.round((r ?? 0) * 100), at = `at (${p.lat.toFixed(4)}, ${p.lng.toFixed(4)})`;
  const zone = `- [zone] ${z.neighbourhoodName}: ${z.typologyLabel} risk, intervention: ${String(z.interventionType).replace(/_/g, ' ')}, area: ${z.areaKm2?.toFixed(1) || '?'} km², pop: ${z.populationTotal?.toLocaleString() || '?'}${z.povertyRate != null ? `, poverty: ${(z.povertyRate * 100).toFixed(1)}%` : ''}${z.priorityScore != null ? `, priority: ${z.priorityScore.toFixed(2)}` : ''}, flood: ${pct(z.floodRank)}%, heat: ${pct(z.heatRank)}%, landslide: ${pct(z.landslideRank)}%, ${at}`;
  const withSite = !!params?.focusZone;
  return `Map selection (composite mode):\n${[zone, ...(withSite ? [`- [custom] ${pin} ${at}`] : [])].join('\n')}\nTotal: ${withSite ? 2 : 1} assets, 0 sampled points`;
}

async function walk(p: Persona, slug: string, cohortId: string, cookie: string, out: string) {
  // A walk that stopped goes on from the encontro it had reached.
  const mark = path.join(out, `${p.id}.json`), was = process.env.NEW_ORG_JOIN === '1' && fs.existsSync(mark) ? JSON.parse(fs.readFileSync(mark, 'utf8')) : null;
  const member = was ? { id: was.member, cboStateId: was.state } : (await json(await post(`/__test/cohort/${cohortId}/member`, { orgName: p.name, neighborhood: p.neighbourhood, withSession: true, unlockedPhases: [1] }))).member;
  const id = member.cboStateId, log: string[] = was ? fs.readFileSync(path.join(out, `${p.id}.md`), 'utf8').split('\n\n') : [], problems: string[] = [];
  const stateOf = async (): Promise<CboState> => { const d = await json(await fetch(`${BASE}/api/cbo/${id}`)); return d.state ?? d; };
  if (!was) {
    await post(`/api/cbo/${id}/prefill`, { orgName: p.name, neighborhood: p.neighbourhood });
    const hello = await json(await post(`/api/cbo/${id}/kickoff`, { lang: 'pt' }));
    log.push(`APP: ${hello.message?.content ?? ''}`);
  }
  let files = was?.filesSent ? [] : [...(p.files ?? [])];
  for (const n of [1, 2, 3, 4].filter(x => x >= (was?.next ?? 1))) {
    if (n > 1) {
      const r = await fetch(`${BASE}/api/cohort/${slug}/unlock`, { method: 'PATCH', headers: { 'content-type': 'application/json', cookie }, body: JSON.stringify({ memberIds: [member.id], phase: n }) });
      if (!r.ok) throw new Error(`unlock ${n} → ${r.status}`);
      await post(`/api/cbo/${id}/advance-phase`, { phase: n });
    }
    let turn: any = n === 1 ? null : { message: `Vamos começar o Encontro ${n}.`, turnKind: 'text' };
    let events: any[] = [], quiet = 0, t = 0;
    for (; t < MAX_TURNS[n]; t++) {
      if (turn) {
        log.push(`${p.contact_first_name}: ${turn.message.split('\n')[0].slice(0, 700)}`);
        const text = await (await post(`/api/cbo/${id}/chat`, { ...turn, lang: 'pt' })).text();
        events = text.split('\n\n').map(b => b.trim()).filter(b => b.startsWith('data:')).map(b => { try { return JSON.parse(b.slice(5).trim()); } catch { return null; } }).filter(Boolean);
        const said = events.filter(e => e.type === 'chat').map(e => e.content).join('\n').trim();
        if (said) log.push(`APP: ${said}`);
        if (encontroClosed(await stateOf(), n as any)) { log.push(`— encontro ${n} fechado em ${t + 1} turnos —`); break; }
      }
      if (files.length && t >= 3) {
        const f = files.shift()!, body = new FormData();
        body.append('file', new Blob([fs.readFileSync(path.join(DIR, f))], { type: 'text/plain' }), f);
        const up = await json(await fetch(`${BASE}/api/upload/cbo/${id}`, { method: 'POST', body }));
        turn = { message: uploadNotice.parsed(f, String(up.content ?? '').slice(0, 8000)), turnKind: 'upload' };
        continue;
      }
      const map = events.filter(e => e.type === 'open_map').pop(), asks = events.filter(e => e.type === 'ask_user');
      if (map) {
        const pin = map.params?.focusZone ? (await player(p, n, log, 'O mapa está aberto e você tocou no lugar. Que nome curto você escreve para ele? (só o nome, até 6 palavras)', [])).text ?? p.name : '';
        turn = { message: mapReply(p, map.params, pin.replace(/\s+/g, ' ').slice(0, 70)), turnKind: 'map' }; continue;
      }
      const lastSaid = log.filter(l => l.startsWith('APP: ')).pop() ?? '';
      if (asks.length) {
        quiet = 0;
        const pairs: Array<{ question: string; answer: string }> = []; let typed = false;
        for (const a of asks) {
          const opts = (a.options ?? []).filter((o: any) => !/upload|photo|camera|file/i.test(o.action ?? ''));
          const writes = opts.some((o: any) => ['write', 'record'].includes(o.action));
          const labels = opts.filter((o: any) => !['write', 'record'].includes(o.action)).map((o: any) => String(o.label));
          const ans = await player(p, n, log, `${lastSaid}\n\n${a.question}`, labels, writes ? ' Aqui dá para escrever com as suas palavras.' : '');
          const hit = ans.choice ? labels.find((l: string) => flat(l) === flat(ans.choice!)) : null;
          if (!hit) typed = true;
          pairs.push({ question: a.question, answer: hit ?? ans.text ?? ans.choice ?? 'Não sei' });
          log.push(`TELA: ${a.question}${labels.length ? ` [${labels.join(' | ')}]` : ''}`);
        }
        const message = pairs.map(x => x.answer).join('; ');
        turn = typed && pairs.length === 1 ? { message, turnKind: 'text' } : { message, turnKind: 'chip', chipAnswers: pairs };
      } else {
        // Nothing on screen to tap: a person answers what was said, or comes back later.
        if (++quiet > 4) { problems.push(`encontro ${n}: nothing left to answer after ${t} turns`); break; }
        const rank = events.find(e => e.type === 'ask_priority_rank'), anchor = events.find(e => e.type === 'ask_community_anchoring');
        if (rank) { turn = { message: 'Priority ranking: flood (1), heat (2)', turnKind: 'text' }; continue; }
        const ans = await player(p, n, log, `${lastSaid}${anchor ? '\n(pergunta quem lidera e quem ajuda no dia a dia)' : ''}`, []);
        turn = { message: ans.text ?? ans.choice ?? 'Pode seguir.', turnKind: 'text' };
      }
    }
    if (t >= MAX_TURNS[n]) problems.push(`encontro ${n}: did not close in ${t} turns`);
    fs.writeFileSync(path.join(out, `${p.id}.md`), log.join('\n\n'));
    fs.writeFileSync(mark, JSON.stringify({ member: member.id, state: id, next: n + 1, filesSent: !files.length }));
    console.log(`${p.id} · encontro ${n} · ${t + 1} turns${problems.length ? ` · ${problems.join(' · ')}` : ''}`);
  }
  return { id: p.id, member: member.id, state: id, problems };
}

async function main() {
  const personas: Persona[] = JSON.parse(fs.readFileSync(path.join(DIR, 'orgs.json'), 'utf8')).filter((x: Persona) => !ONLY.length || ONLY.includes(x.id));
  const out = path.join(DIR, 'walks'); fs.mkdirSync(out, { recursive: true });
  // NEW_ORG_JOIN=1 adds to the network of the last run, so several walks can go at the same time.
  const kept = path.join(out, 'cohort.json'), join = process.env.NEW_ORG_JOIN === '1' && fs.existsSync(kept) ? JSON.parse(fs.readFileSync(kept, 'utf8')) : null;
  const cohort = join ? { id: join.id, coordinatorSlug: join.slug } : (await json(await post('/__test/cohort', { name: 'Organizações inventadas' }))).cohort;
  const login = await post('/__test/coordinator', { email: `blind-${Date.now()}-${process.pid}@e2e.test`, password: 'pw-123456', cohortId: cohort.id });
  const cookie = (login.headers.get('set-cookie') ?? '').split(';')[0], who = await json(login);
  if (!join) {
    await fetch(`${BASE}/api/cohort/${cohort.coordinatorSlug}/settings`, { method: 'PATCH', headers: { 'content-type': 'application/json', cookie }, body: JSON.stringify({ language: 'pt' }) }).catch(() => null);
    fs.writeFileSync(kept, JSON.stringify({ slug: cohort.coordinatorSlug, id: cohort.id, login: who.coordinator.email, password: 'pw-123456' }));
  }
  const t0 = Date.now(), results = await Promise.allSettled(personas.map(p => walk(p, cohort.coordinatorSlug, cohort.id, cookie, out)));
  results.forEach((r, i) => console.log(personas[i].id, r.status === 'fulfilled' ? (r.value.problems.join(' · ') || 'ok') : `FAILED ${String(r.reason?.message ?? r.reason)}`));
  console.log(`${Math.round((Date.now() - t0) / 1000)} s · player tokens in ${usage.in} out ${usage.out} · cohort ${cohort.coordinatorSlug}`);
}
main().catch(e => { console.error(e); process.exit(1); });
