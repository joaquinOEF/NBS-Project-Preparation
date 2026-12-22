// A call's files — projects read from an application (docs/call-files.md).
//
// The coordination adds the files of a funding call. The platform reads the
// projects they describe and lines each up with what the organisation has on
// the platform; a coordinator then answers one screen per project. Two marks
// are used everywhere: blue is what the organisation did on the platform,
// amber is what the call's files add. Nothing here is shown to organisations.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Check, FileText, Loader2, Paperclip, RotateCw, Trash2 } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/core/components/ui/dialog';
import { Button } from '@/core/components/ui/button';
import { isNatureBased, type Contradiction, type Outcome, type OutcomeRow, type ReviewScreen, type Source } from '@shared/call-projects';
import type { CallAnswer } from '@shared/cohort-schema';

interface CallView {
  id: string; label: string; status: 'reading' | 'ready' | 'failed'; error: string | null;
  progress: { done: number; total: number } | null;
  files: Array<{ id: string; filename: string }>;
  projects: number; missed: string[]; answered: number; seconds: number | null;
}
interface Review {
  call: CallView;
  contradictions: Array<Contradiction & { project: string; organisation: string }>;
  screens: ReviewScreen[];
  notMentioned: Array<{ memberId: string; orgName: string; solutionLabel: string | null }>;
  members: Array<{ id: string; orgName: string }>;
  answers: Record<string, CallAnswer>;
}
interface Step {
  key: string; title: string; summary: string; question: string;
  options: Array<{ id: string; label: string; then: string; suggested?: boolean }>;
  ask: Array<{ point: string; source: Source | null }>;
  screen?: ReviewScreen;
  contradictions?: Review['contradictions'];
}

const brl = (n: number) => `R$ ${Math.round(n).toLocaleString('pt-BR')}`;
const tagBase = 'inline-block whitespace-nowrap rounded-full px-2 py-px text-[11px] font-semibold';
const OnPlatform = () => <span className={`${tagBase} bg-sky-100 text-sky-950 dark:bg-sky-900 dark:text-sky-50`} data-testid="tag-platform">já na plataforma</span>;
const FromCall = ({ label }: { label: string }) => <span className={`${tagBase} bg-amber-100 text-amber-950 dark:bg-amber-900 dark:text-amber-50`} data-testid="tag-call">novo · {label}</span>;

/** The passage a value was read from, one click away. */
function Passage({ source }: { source: Source | null | undefined }) {
  if (!source) return null;
  return (
    <details className="ml-1.5 inline-block align-baseline text-[11.5px]">
      <summary className="inline cursor-pointer text-primary underline-offset-2 hover:underline">ver no arquivo</summary>
      <span className="mt-1 block max-w-[60ch] border-l-2 border-amber-400 bg-amber-50 px-2 py-1 italic dark:bg-amber-950/40">“{source.quote}”</span>
      <span className="text-muted-foreground">{source.filename}</span>
    </details>
  );
}

function ProjectBody({ s, label }: { s: ReviewScreen; label: string }) {
  const l = s.lined, p = l.project, pl = l.platform;
  const lines = p.items.filter(i => !i.group && i !== l.overlap && i.name !== l.overlap?.name);
  const names = (xs: typeof lines) => xs.slice(0, 6).map(i => `${i.name}${i.amount != null ? ` (${brl(i.amount)})` : ''}`).join(', ') + (xs.length > 6 ? ` e mais ${xs.length - 6}` : '');
  const nb = lines.filter(i => isNatureBased(i.kind)), other = lines.filter(i => !isNatureBased(i.kind));
  const total = Array.from(new Set(p.totals.map(t => brl(t.amount)))).join(' ou ') || 'sem total lido';
  const adds = (
    <div className="mt-2 border-t border-dashed pt-2 text-[12.5px]">
      {nb.length > 0 ? <div><b>Baseado na natureza:</b> {names(nb)}</div> : <div><b>Nenhuma outra parte baseada na natureza.</b></div>}
      {other.length > 0 && <div><b>Outros:</b> {names(other)}</div>}
    </div>
  );
  const box = 'rounded-lg border bg-muted/40 px-3 py-2.5 text-[13px]';
  if (s.kind === 'same' && l.overlap && pl) return (
    <div>
      <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Se a resposta for sim, fica salvo assim</div>
      <div className={box} data-testid="call-one-project">
        <div className="mb-1.5 text-[14px] font-semibold">{l.overlap.name}</div>
        <div className="mb-1 flex flex-wrap items-baseline gap-2"><OnPlatform /><span>{pl.solutionLabel}{pl.budget ? ` · estimativa ${brl(pl.budget.low)} a ${brl(pl.budget.high)}` : ' · sem estimativa'}</span></div>
        <div className="flex flex-wrap items-baseline gap-2"><FromCall label={label} />
          <span>{[l.overlap.size, l.overlap.amount != null ? `${brl(l.overlap.amount)} pedidos` : 'sem valor próprio'].filter(Boolean).join(' · ')}
            {l.price === 'outside' && <span className="ml-1.5 font-semibold text-amber-700 dark:text-amber-300">fora da faixa da plataforma</span>}
            {l.price === 'inside' && <span className="ml-1.5 text-emerald-700 dark:text-emerald-300">dentro da faixa da plataforma</span>}
            <Passage source={l.overlap.source} /></span>
        </div>
        <div className="mt-2 border-t border-dashed pt-2 text-[12.5px]"><FromCall label={label} /> também traz, em “{p.title}” ({total}):</div>
        {adds}
      </div>
    </div>
  );
  return (
    <div className="space-y-1.5">
      {pl && (
        <div className={box}><div className="mb-1 text-[14px] font-semibold">{pl.solutionLabel ?? pl.orgName}</div>
          <OnPlatform /> <span className="text-muted-foreground">{pl.solutionLabel ? pl.orgName : 'ainda sem proposta'}</span></div>
      )}
      <div className={box}><div className="mb-1 text-[14px] font-semibold">{p.title}</div>
        <FromCall label={label} /> <span className="text-muted-foreground">{p.organisation.name} · {total}</span><Passage source={p.organisation.source} />
        {adds}
      </div>
    </div>
  );
}

function ReviewDialog({ slug, callId, onClose, onChanged }: { slug: string; callId: string | null; onClose: () => void; onChanged: () => void }) {
  const [data, setData] = useState<Review | null>(null);
  const [at, setAt] = useState(0);
  const [choice, setChoice] = useState(''); const [note, setNote] = useState(''); const [memberId, setMemberId] = useState('');
  const [kept, setKept] = useState<Set<number>>(new Set());
  const [saving, setSaving] = useState(false); const [error, setError] = useState(false);

  const load = useCallback(async () => {
    if (!callId) return null;
    const r = await fetch(`/api/cohort/${slug}/call-files/${callId}/review`, { credentials: 'include' });
    if (!r.ok) { setError(true); return null; }
    const d: Review = await r.json(); setData(d); return d;
  }, [slug, callId]);
  useEffect(() => { setData(null); setAt(0); setError(false); void load(); }, [load]);

  const steps: Step[] = useMemo(() => {
    if (!data) return [];
    const label = data.call.label; const out: Step[] = [];
    if (data.contradictions.length) out.push({
      key: '__file__', title: 'Primeiro, sobre a candidatura em si',
      summary: `Os arquivos dão valores diferentes para a mesma coisa em ${data.contradictions.length} lugar(es). A plataforma não entra aqui.`,
      question: 'Até quem escreveu a candidatura resolver, qual valor a plataforma mostra?',
      options: [
        { id: 'range', label: 'Os dois, como faixa', then: 'Nada é escolhido. A faixa aparece onde o valor aparecer.', suggested: true },
        { id: 'high', label: 'O maior', then: 'O teto do que foi pedido.' },
        { id: 'low', label: 'O menor', then: 'O piso do que foi pedido.' },
      ],
      ask: [{ point: 'Levar estes pontos a quem escreveu a candidatura', source: null }],
      contradictions: data.contradictions,
    });
    for (const s of data.screens) out.push({ key: s.key, title: s.title, summary: s.summary, question: s.question, options: s.options, ask: s.ask, screen: s });
    if (data.notMentioned.length) out.push({
      key: '__rest__', title: `${data.notMentioned.length} organizações que a candidatura não menciona`,
      summary: `${data.notMentioned.map(m => m.orgName).join(', ')}. Os projetos delas ficam como estão, marcados “já na plataforma”.`,
      question: 'É o esperado?',
      options: [{ id: 'ok', label: 'Sim', then: 'Nada muda para elas.', suggested: true }, { id: 'missing', label: `Não, alguma delas deveria estar no ${label}`, then: 'Fica sinalizado para quem escreveu a candidatura.' }],
      ask: [],
    });
    return out;
  }, [data]);

  const step = steps[at];
  // Each screen opens on what was answered before, else on the suggestion — which is shown, not saved, until "Próximo".
  useEffect(() => {
    if (!step || !data) return;
    const prev = data.answers[step.key];
    setChoice(prev?.choice ?? step.options.find(o => o.suggested)?.id ?? '');
    setNote(prev?.note ?? ''); setMemberId(prev?.memberId ?? '');
    setKept(new Set(prev?.ask ?? step.ask.map((_, i) => i)));
  }, [step?.key, data]); // eslint-disable-line react-hooks/exhaustive-deps

  const next = async () => {
    if (!step || !callId) return;
    setSaving(true); setError(false);
    try {
      const r = await fetch(`/api/cohort/${slug}/call-files/${callId}/answers`, {
        method: 'PUT', credentials: 'include', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ key: step.key, choice, note: choice === 'off' ? note : undefined, memberId: choice === 'member' ? memberId : undefined, ask: Array.from(kept) }),
      });
      if (!r.ok) { setError(true); return; }
      onChanged();
      // Saying who an organisation is changes the screens that follow.
      const fresh = await load();
      if (fresh && at + 1 >= (fresh.contradictions.length ? 1 : 0) + fresh.screens.length + (fresh.notMentioned.length ? 1 : 0)) onClose(); else setAt(a => a + 1);
    } finally { setSaving(false); }
  };
  const ready = !!choice && (choice !== 'off' || note.trim().length > 2) && (choice !== 'member' || !!memberId);

  return (
    <Dialog open={!!callId} onOpenChange={o => { if (!o) onClose(); }}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto" data-testid="call-review">
        <DialogHeader>
          <DialogTitle>{step?.title ?? 'Conferir'}</DialogTitle>
          <DialogDescription>{steps.length ? `Tela ${at + 1} de ${steps.length}` : ''}{data ? ` · ${data.call.label}` : ''}</DialogDescription>
        </DialogHeader>
        {error && <p className="text-[12.5px] text-destructive">Não foi possível abrir ou salvar. Tente de novo.</p>}
        {!data && !error && <p className="flex items-center gap-2 text-[12.5px] text-muted-foreground"><Loader2 className="h-3.5 w-3.5 animate-spin" />Abrindo…</p>}
        {step && data && (
          <div data-testid="call-review-step" data-key={step.key}>
            <p className="mb-3 text-[15px] leading-snug" data-testid="call-review-summary">{step.summary}</p>
            {step.contradictions && (
              <div className="mb-1 space-y-1.5">
                {step.contradictions.map((c, i) => (
                  <div key={i} className="grid grid-cols-[2fr_3fr] gap-2 text-[13px]" data-testid="call-contradiction">
                    <div className="text-muted-foreground">{c.organisation}<br /><span className="text-[11.5px]">{c.what === 'total' ? 'total do projeto' : c.what}</span></div>
                    <div className="space-y-1">{c.values.map((v, j) => <div key={j} className="rounded-md bg-amber-100 px-2 py-1 dark:bg-amber-900/50">{brl(v.amount)}<Passage source={v.source} /></div>)}</div>
                  </div>
                ))}
              </div>
            )}
            {step.screen && <ProjectBody s={step.screen} label={data.call.label} />}
            <div className="mb-2 mt-4 text-[15px] font-semibold" data-testid="call-review-question">{step.question}</div>
            <div className="space-y-1.5">
              {step.options.map(o => (
                <button key={o.id} onClick={() => setChoice(o.id)} data-testid={`call-option-${o.id}`} aria-pressed={choice === o.id}
                  className={`block w-full rounded-lg border-[1.5px] px-3 py-2 text-left text-[13.5px] transition-colors ${choice === o.id ? 'border-primary bg-primary/5' : 'border-input hover:border-primary/60'}`}>
                  <span className="font-semibold">{o.label}</span>
                  {o.suggested && <span className="ml-2 rounded-full bg-emerald-100 px-1.5 py-px text-[10.5px] text-emerald-800 dark:bg-emerald-900 dark:text-emerald-100">sugerido</span>}
                  <span className="block text-[12px] text-muted-foreground">{o.then}</span>
                </button>
              ))}
            </div>
            {choice === 'off' && <textarea value={note} onChange={e => setNote(e.target.value)} placeholder="O que está errado?" data-testid="call-note"
              className="mt-2 min-h-[60px] w-full rounded-md border border-input bg-background p-2 text-[13px]" />}
            {choice === 'member' && (
              <select value={memberId} onChange={e => setMemberId(e.target.value)} data-testid="call-member" className="mt-2 h-9 w-full rounded-md border border-input bg-background px-2 text-[13px]">
                <option value="">Escolha a organização…</option>
                {data.members.map(m => <option key={m.id} value={m.id}>{m.orgName}</option>)}
              </select>
            )}
            {step.ask.length > 0 && (
              <div className="mt-4 rounded-lg bg-muted/60 px-3 py-2.5 text-[12.5px]" data-testid="call-ask">
                <div className="font-semibold">Para perguntar no próximo encontro</div>
                {step.ask.map((a, i) => (
                  <label key={i} className="mt-1.5 flex cursor-pointer items-start gap-2">
                    <input type="checkbox" className="mt-0.5 h-3.5 w-3.5" checked={kept.has(i)} onChange={() => setKept(p => { const n = new Set(p); if (n.has(i)) n.delete(i); else n.add(i); return n; })} />
                    <span>{a.point}<Passage source={a.source} /></span>
                  </label>
                ))}
              </div>
            )}
            {step.screen && step.screen.lined.project.dropped.length > 0 && (
              <p className="mt-2 text-[11.5px] text-muted-foreground">{step.screen.lined.project.dropped.length} valor(es) lidos não foram encontrados nos arquivos e ficaram de fora.</p>
            )}
            <div className="mt-4 flex items-center justify-between">
              <button onClick={() => setAt(a => Math.max(0, a - 1))} disabled={at === 0} className="text-[12.5px] text-muted-foreground underline-offset-2 hover:underline disabled:opacity-40">Voltar</button>
              <Button onClick={() => void next()} disabled={!ready || saving} data-testid="call-review-next">
                {saving && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}{at + 1 >= steps.length ? 'Concluir' : 'Próximo'}
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

const range = (r: { low: number; high: number } | null | undefined) => !r || (!r.low && !r.high) ? '—' : r.low === r.high ? brl(r.low) : `${brl(r.low)} a ${brl(r.high)}`;
const STATE: Record<OutcomeRow['state'], { text: string; cls: string }> = {
  in: { text: 'conferido', cls: 'text-emerald-700 dark:text-emerald-300' },
  out: { text: 'fora do portfólio', cls: 'text-muted-foreground' },
  open: { text: 'em aberto', cls: 'text-amber-700 dark:text-amber-300' },
  off: { text: 'algo errado', cls: 'text-destructive' },
};

/** What the answers add up to: projects by organisation, the three amounts, what is open and what to ask. */
function OutcomeView({ slug, callId, stamp }: { slug: string; callId: string; stamp: number }) {
  const [data, setData] = useState<{ label: string; outcome: Outcome } | null>(null);
  useEffect(() => {
    let live = true;
    void fetch(`/api/cohort/${slug}/call-files/${callId}/outcome`, { credentials: 'include' }).then(r => r.ok ? r.json() : null).then(d => { if (live) setData(d); });
    return () => { live = false; };
  }, [slug, callId, stamp]);
  if (!data) return null;
  const { outcome: o, label } = data;
  const asks = o.orgs.filter(g => g.ask.length);
  const print = () => {
    const w = window.open('', '_blank'); if (!w) return;
    const esc = (s: string) => s.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]!));
    w.document.write(`<title>Para perguntar · ${esc(label)}</title><body style="font:14px/1.5 system-ui;max-width:680px;margin:32px auto;padding:0 16px"><h1 style="font-size:20px">Para perguntar no próximo encontro · ${esc(label)}</h1>`
      + asks.map(g => `<h2 style="font-size:15px;margin:20px 0 4px">${esc(g.orgName)}</h2><ul style="margin:0;padding-left:18px">${g.ask.map(q => `<li style="margin:6px 0">${esc(q.point)}<div style="height:26px;border-bottom:1px solid #bbb"></div></li>`).join('')}</ul>`).join('') + '</body>');
    w.document.close(); w.print();
  };
  return (
    <div className="mt-3 border-t pt-3" data-testid="call-outcome">
      <div className="mb-1.5 flex flex-wrap items-baseline justify-between gap-2">
        <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Projetos por organização</div>
        <div className="text-[12px] text-muted-foreground" data-testid="call-outcome-counts">
          {o.open > 0 && <span className="text-amber-700 dark:text-amber-300">{o.open} em aberto</span>}
          {o.open > 0 && o.off > 0 && ' · '}
          {o.off > 0 && <span className="text-destructive">{o.off} com algo errado</span>}
          {o.open === 0 && o.off === 0 && 'tudo conferido'}
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] border-collapse text-[12.5px]">
          <thead>
            <tr className="border-b text-left text-[11px] text-muted-foreground">
              <th className="py-1 pr-2 font-medium">Organização e projeto</th>
              <th className="py-1 pr-2 text-right font-medium">Estimativa da plataforma</th>
              <th className="py-1 pr-2 text-right font-medium">Pedido ao {label}</th>
              <th className="py-1 pr-2 text-right font-medium">do qual, baseado na natureza</th>
              <th className="py-1 font-medium">Situação</th>
            </tr>
          </thead>
          <tbody>
            {o.orgs.map(g => g.rows.map((r, i) => (
              <tr key={`${g.memberId ?? g.orgName}-${i}`} className={`border-b border-foreground/5 align-top ${r.state === 'in' ? '' : 'opacity-70'}`} data-testid="call-outcome-row" data-state={r.state} data-origin={r.origin}>
                <td className="py-1.5 pr-2">
                  {i === 0 && <div className="font-semibold">{g.orgName}{!g.inNetwork && <span className="ml-1.5 font-normal text-muted-foreground">(fora da plataforma)</span>}</div>}
                  <div className="flex flex-wrap items-baseline gap-1.5">
                    {r.origin !== 'call' && <OnPlatform />}{r.origin !== 'platform' && <FromCall label={label} />}
                    <span>{r.origin === 'both' && r.shared ? r.shared.name : r.title}</span>
                  </div>
                  {r.origin === 'both' && <div className="text-[11.5px] text-muted-foreground">dentro de “{r.title}”{r.shared?.amount != null ? ` · esta parte: ${brl(r.shared.amount)}${r.shared.price === 'outside' ? ', fora da faixa da plataforma' : ''}` : ''}</div>}
                  {r.note && <div className="text-[11.5px] text-destructive">“{r.note}”</div>}
                </td>
                <td className="py-1.5 pr-2 text-right tabular-nums">{range(r.platform)}</td>
                <td className="py-1.5 pr-2 text-right tabular-nums">{range(r.asked)}</td>
                <td className="py-1.5 pr-2 text-right tabular-nums">{r.natureBased != null ? brl(r.natureBased) : '—'}
                  {r.natureBasedUnpriced.length > 0 && <div className="text-[11px] text-muted-foreground" title={r.natureBasedUnpriced.join(' · ')}>+ {r.natureBasedUnpriced.length} parte(s) sem valor próprio</div>}</td>
                <td className={`py-1.5 ${STATE[r.state].cls}`}>{STATE[r.state].text}</td>
              </tr>
            )))}
            <tr className="font-semibold" data-testid="call-outcome-totals">
              <td className="py-1.5 pr-2">Conferidos</td>
              <td className="py-1.5 pr-2 text-right tabular-nums">{range(o.totals.platform)}<div className="text-[11px] font-normal text-muted-foreground">{o.totals.platform.n} projeto(s)</div></td>
              <td className="py-1.5 pr-2 text-right tabular-nums">{range(o.totals.asked)}<div className="text-[11px] font-normal text-muted-foreground">{o.totals.asked.n} projeto(s)</div></td>
              <td className="py-1.5 pr-2 text-right tabular-nums">{o.totals.asked.n ? brl(o.totals.natureBased) : '—'}</td>
              <td />
            </tr>
          </tbody>
        </table>
      </div>
      <p className="mt-1 max-w-[80ch] text-[11.5px] text-muted-foreground">
        As duas colunas não se somam: uma parte marcada com as duas etiquetas está dentro das duas. Só entra na conta o que foi conferido.
      </p>
      {asks.length > 0 && (
        <div className="mt-3 rounded-lg bg-muted/60 px-3 py-2.5 text-[12.5px]" data-testid="call-outcome-asks">
          <div className="flex items-center justify-between"><span className="font-semibold">Para perguntar no próximo encontro ({o.asks})</span>
            <button onClick={print} className="underline underline-offset-2 hover:text-foreground" data-testid="call-asks-print">imprimir</button></div>
          {asks.map(g => (
            <div key={g.memberId ?? g.orgName} className="mt-1.5"><span className="font-medium">{g.orgName}</span>
              <ul className="ml-4 list-disc">{g.ask.map((q, i) => <li key={i}>{q.point}<Passage source={q.source} /></li>)}</ul></div>
          ))}
        </div>
      )}
    </div>
  );
}

export function CallFiles({ slug }: { slug: string }) {
  const [calls, setCalls] = useState<CallView[] | null>(null);
  const [label, setLabel] = useState(''); const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false); const [failed, setFailed] = useState<string | null>(null);
  const [review, setReview] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null); const target = useRef<string | null>(null);

  // A reply for a network this list no longer shows is dropped: an admin's page
  // opens on the default network first, and its reply can arrive last.
  const shownSlug = useRef(slug); shownSlug.current = slug;
  const load = useCallback(async () => {
    const r = await fetch(`/api/cohort/${slug}/call-files`, { credentials: 'include' });
    if (!r.ok) return;
    const j = await r.json();
    if (shownSlug.current === slug) setCalls(j.calls);
  }, [slug]);
  useEffect(() => { void load(); }, [load]);
  // A reading takes two to three minutes: the list follows it.
  const reading = (calls ?? []).some(c => c.status === 'reading');
  useEffect(() => { if (!reading) return; const t = setInterval(() => void load(), 4000); return () => clearInterval(t); }, [reading, load]);

  const send = async (files: FileList | null) => {
    if (!files?.length) return;
    setBusy(true); setFailed(null);
    try {
      const body = new FormData();
      Array.from(files).forEach(f => body.append('files', f));
      if (target.current) body.append('callId', target.current); else body.append('label', label.trim());
      const r = await fetch(`/api/cohort/${slug}/call-files`, { method: 'POST', credentials: 'include', body });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) setFailed(j?.error ?? 'Os arquivos não puderam ser enviados.');
      else { if (j?.unread?.length) setFailed(`Não foi possível ler: ${j.unread.join(', ')}.`); setAdding(false); setLabel(''); }
      await load();
    } finally { setBusy(false); target.current = null; if (input.current) input.current.value = ''; }
  };
  const pick = (callId: string | null) => { target.current = callId; input.current?.click(); };
  const remove = async (c: CallView) => {
    if (!window.confirm(`Remover “${c.label}”? Os arquivos, a leitura e as respostas dadas saem juntos.`)) return;
    await fetch(`/api/cohort/${slug}/call-files/${c.id}`, { method: 'DELETE', credentials: 'include' });
    await load();
  };
  const reread = async (c: CallView) => { await fetch(`/api/cohort/${slug}/call-files/${c.id}/read`, { method: 'POST', credentials: 'include' }); await load(); };

  return (
    <div className="mb-6 rounded-xl border bg-card px-4 py-3" data-testid="call-files">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-[15px] font-semibold">Projetos de editais</h3>
          <p className="max-w-[70ch] text-[12.5px] leading-snug text-muted-foreground">
            Adicione os arquivos de uma candidatura (texto, planilha de orçamento). A plataforma lê os projetos de cada organização, mostra ao lado do que ela já fez aqui e pede a sua conferência. Só a coordenação vê.
          </p>
        </div>
        <input ref={input} type="file" multiple className="hidden" data-testid="call-file-input" accept=".docx,.xlsx,.pdf,.csv,.txt,.md,.pptx" onChange={e => void send(e.target.files)} />
        {!adding && <Button variant="outline" size="sm" onClick={() => setAdding(true)} data-testid="call-add"><Paperclip className="mr-1.5 h-3.5 w-3.5" />Adicionar edital</Button>}
      </div>
      {adding && (
        <div className="mt-3 flex flex-wrap items-center gap-2" data-testid="call-new">
          <input value={label} onChange={e => setLabel(e.target.value)} placeholder="Nome curto do edital (ex.: Fundo Clima)" maxLength={40} data-testid="call-label"
            className="h-9 w-64 rounded-md border border-input bg-background px-2 text-[13px]" />
          <Button size="sm" disabled={!label.trim() || busy} onClick={() => pick(null)} data-testid="call-choose-files">
            {busy ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <Paperclip className="mr-1.5 h-3.5 w-3.5" />}Escolher arquivos
          </Button>
          <button onClick={() => setAdding(false)} className="text-[12.5px] text-muted-foreground underline-offset-2 hover:underline">cancelar</button>
        </div>
      )}
      {failed && <p className="mt-2 text-[12.5px] text-destructive" data-testid="call-failed">{failed}</p>}

      <ul className="mt-3 space-y-2">
        {(calls ?? []).map(c => (
          <li key={c.id} className="rounded-lg border px-3 py-2 text-[13px]" data-testid="call" data-status={c.status}>
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
              <FromCall label={c.label} />
              {c.status === 'reading' && <span className="inline-flex items-center gap-1.5 text-muted-foreground"><Loader2 className="h-3.5 w-3.5 animate-spin" />lendo os arquivos{c.progress?.total ? ` · projeto ${Math.min(c.progress.done + 1, c.progress.total)} de ${c.progress.total}` : '…'} (leva de 2 a 3 minutos)</span>}
              {c.status === 'failed' && <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-300"><AlertTriangle className="h-3.5 w-3.5" />a leitura não terminou{c.error ? `: ${c.error}` : ''}</span>}
              {c.status === 'ready' && <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-300"><Check className="h-3.5 w-3.5" />{c.projects} projeto(s) lido(s){c.seconds ? ` em ${c.seconds} s` : ''}</span>}
              {c.status === 'ready' && <span className="text-muted-foreground">· {c.answered} tela(s) respondida(s)</span>}
              <span className="ml-auto flex items-center gap-2">
                {c.status === 'ready' && <Button size="sm" onClick={() => setReview(c.id)} data-testid="call-review-open">{c.answered ? 'Rever' : 'Conferir'}</Button>}
                {c.status !== 'reading' && <button onClick={() => void reread(c)} title="Ler de novo" aria-label="Ler de novo" className="text-muted-foreground hover:text-foreground" data-testid="call-reread"><RotateCw className="h-3.5 w-3.5" /></button>}
                <button onClick={() => void remove(c)} aria-label={`Remover ${c.label}`} className="text-muted-foreground hover:text-destructive" data-testid="call-remove"><Trash2 className="h-3.5 w-3.5" /></button>
              </span>
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[12px] text-muted-foreground">
              {c.files.map(f => <span key={f.id} className="inline-flex items-center gap-1"><FileText className="h-3 w-3" />{f.filename}</span>)}
              {c.status !== 'reading' && <button onClick={() => pick(c.id)} className="underline underline-offset-2 hover:text-foreground" data-testid="call-add-file">adicionar ou trocar arquivo</button>}
            </div>
            {c.status === 'ready' && c.answered > 0 && <OutcomeView slug={slug} callId={c.id} stamp={c.answered + (review ? 0 : 1000)} />}
            {c.missed.length > 0 && <p className="mt-1 text-[12px] text-amber-700 dark:text-amber-300">Não lido(s): {c.missed.join(' · ')}</p>}
          </li>
        ))}
      </ul>
      <ReviewDialog slug={slug} callId={review} onClose={() => { setReview(null); void load(); }} onChanged={() => void load()} />
    </div>
  );
}
