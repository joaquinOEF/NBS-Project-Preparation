// A call's files — projects read from an application (docs/call-files.md).
//
// The coordination adds the files of a funding call. The platform reads the
// projects they describe and lines each up with what the organisation has on
// the platform; a coordinator then answers one screen per project. Two marks
// are used everywhere: blue is what the organisation did on the platform,
// amber is what the call's files add. Nothing here is shown to organisations.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Check, FileText, Loader2, Paperclip, Quote, RotateCw, Trash2 } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/core/components/ui/dialog';
import { Button } from '@/core/components/ui/button';
import { useTranslation } from 'react-i18next';
import { brl as money, isGenericLine, isNatureBased, solutionName, type Lang, type Contradiction, type Outcome, type OutcomeRow, type AddedProject, type Pending, type Reply, type ReviewScreen, type Source } from '@shared/call-projects';
import type { CallAnswer } from '@shared/cohort-schema';

interface CallView {
  id: string; label: string; status: 'reading' | 'ready' | 'failed'; error: string | null;
  progress: { done: number; total: number } | null;
  files: Array<{ id: string; filename: string }>;
  projects: number; missed: string[]; answered: number; seconds: number | null; revision: string; readAt: string | null;
}
/** A project's screen, with what a coordinator already corrected and what the files themselves say. */
type Screen = ReviewScreen & {
  fix?: CallAnswer | null; changed?: boolean; replies?: Reply[];
  parts?: Array<{ key: string; name: string; amount: number | null }>; totals?: number[]; place?: string | null;
};
interface OutcomeData {
  label: string; outcome: Outcome; reasons: Record<Pending, string>; members: Array<{ id: string; orgName: string }>;
  added: Array<{ key: string; project: AddedProject; by: string; at: string }>;
}
interface Review {
  call: CallView;
  contradictions: Array<Contradiction & { project: string; organisation: string }>;
  screens: Screen[];
  notMentioned: Array<{ memberId: string; orgName: string; solutionLabel: string | null }>;
  members: Array<{ id: string; orgName: string }>;
  answers: Record<string, CallAnswer>;
}
interface Step {
  key: string; title: string; summary: string; question: string;
  options: ReviewScreen['options'];
  ask: ReviewScreen['ask'];
  screen?: Screen;
  contradictions?: Review['contradictions'];
}

const useT = () => { const { t, i18n } = useTranslation(); const lang: Lang = i18n.language?.startsWith('en') ? 'en' : 'pt'; return { t, lang, brl: (n: number) => money(n, lang) }; };
const tagBase = 'inline-block whitespace-nowrap rounded-full px-2 py-px text-[11px] font-semibold';
const OnPlatform = () => { const { t } = useT(); return <span className={`${tagBase} bg-sky-100 text-sky-950 dark:bg-sky-900 dark:text-sky-50`} data-testid="tag-platform">{t('callFiles.tagPlatform')}</span>; };
const FromCall = ({ label }: { label: string }) => { const { t } = useT(); return <span className={`${tagBase} bg-amber-100 text-amber-950 dark:bg-amber-900 dark:text-amber-50`} data-testid="tag-call">{t('callFiles.tagNew', { call: label })}</span>; };

/** The passage a value was read from, one click away. */
export function Passage({ source, quiet }: { source: Source | null | undefined; /** A mark instead of words, where every line has one. */ quiet?: boolean }) {
  const { t } = useT();
  if (!source) return null;
  return (
    <details className="ml-1.5 inline-block align-baseline text-[11.5px]">
      {quiet
        ? <summary className="inline-flex cursor-pointer list-none rounded px-0.5 align-middle text-muted-foreground/70 hover:text-primary [&::-webkit-details-marker]:hidden" title={t('callFiles.seeInFile')} aria-label={t('callFiles.seeInFile')}><Quote className="h-3 w-3" /></summary>
        : <summary className="inline cursor-pointer text-primary underline-offset-2 hover:underline">{t('callFiles.seeInFile')}</summary>}
      <span className="mt-1 block max-w-[60ch] border-l-2 border-amber-400 bg-amber-50 px-2 py-1 italic dark:bg-amber-950/40">“{source.quote}”</span>
      <span className="text-muted-foreground">{source.filename}</span>
    </details>
  );
}

function ProjectBody({ s, label }: { s: ReviewScreen; label: string }) {
  const { t, lang, brl } = useT();
  const l = s.lined, p = l.project, pl = l.platform;
  const lines = p.items.filter(i => !i.group && i !== l.overlap && i.name !== l.overlap?.name);
  const names = (xs: typeof lines) => xs.slice(0, 6).map(i => `${i.name}${i.amount != null ? ` (${brl(i.amount)})` : ''}`).join(', ') + (xs.length > 6 ? t('callFiles.andMore', { n: xs.length - 6 }) : '');
  // The same rule the totals use: money for works nobody named is not a nature-based part.
  const natural = (i: (typeof lines)[number]) => isNatureBased(i.kind) && !isGenericLine(i);
  const nb = lines.filter(natural), other = lines.filter(i => !natural(i));
  const total = Array.from(new Set(p.totals.map(t => brl(t.amount)))).join(t('callFiles.or')) || t('callFiles.noTotalRead');
  const adds = (
    <div className="mt-2 border-t border-dashed pt-2 text-[12.5px]">
      {nb.length > 0 ? <div><b>{t('callFiles.natureBased')}</b> {names(nb)}</div> : <div><b>{t('callFiles.noNature')}</b></div>}
      {other.length > 0 && <div><b>{t('callFiles.others')}</b> {names(other)}</div>}
      {l.natureUnnamed > 0 && <div className="mt-1 text-amber-800 dark:text-amber-200" data-testid="call-unnamed">{t('callFiles.unnamed', { amount: brl(l.natureUnnamed) })}</div>}
    </div>
  );
  const box = 'rounded-lg border bg-muted/40 px-3 py-2.5 text-[13px]';
  if (s.kind === 'same' && l.overlap && pl) return (
    <div>
      <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">{t('callFiles.savedLikeThis')}</div>
      <div className={box} data-testid="call-one-project">
        <div className="mb-1.5 text-[14px] font-semibold">{l.overlap.name}</div>
        <div className="mb-1 flex flex-wrap items-baseline gap-2"><OnPlatform /><span>{solutionName(pl, lang)} · {pl.budget ? t('callFiles.estimate', { low: brl(pl.budget.low), high: brl(pl.budget.high) }) : t('callFiles.noEstimate')}</span></div>
        <div className="flex flex-wrap items-baseline gap-2"><FromCall label={label} />
          <span>{[l.overlap.size, l.overlap.amount != null ? t('callFiles.askedAmount', { amount: brl(l.overlap.amount) }) : t('callFiles.noOwnAmount')].filter(Boolean).join(' · ')}
            {l.price === 'outside' && <span className="ml-1.5 font-semibold text-amber-700 dark:text-amber-300">{t('callFiles.outsideRange')}</span>}
            {l.price === 'inside' && <span className="ml-1.5 text-emerald-700 dark:text-emerald-300">{t('callFiles.insideRange')}</span>}
            <Passage source={l.overlap.source} /></span>
        </div>
        <div className="mt-2 border-t border-dashed pt-2 text-[12.5px]"><FromCall label={label} /> {t('callFiles.alsoBrings', { title: p.title, total })}</div>
        {adds}
      </div>
    </div>
  );
  return (
    <div className="space-y-1.5">
      {!pl && l.likely && (
        <div className={box}><div className="mb-1 text-[14px] font-semibold">{l.likely.orgName}</div>
          <OnPlatform /> <span className="text-muted-foreground">{[l.likely.sameArea, solutionName(l.likely, lang)].filter(Boolean).join(' · ') || t('callFiles.noProposal')}</span></div>
      )}
      {pl && (
        <div className={box}><div className="mb-1 text-[14px] font-semibold">{solutionName(pl, lang) ?? pl.orgName}</div>
          <OnPlatform /> <span className="text-muted-foreground">{pl.solutionLabel ? pl.orgName : t('callFiles.noProposal')}</span></div>
      )}
      <div className={box}><div className="mb-1 text-[14px] font-semibold">{p.title}</div>
        <FromCall label={label} /> <span className="text-muted-foreground">{p.organisation.name} · {total}</span><Passage source={p.organisation.source} />
        {adds}
      </div>
    </div>
  );
}

// ── correcting, adding, recording ────────────────────────────────────────────

type PartForm = { name: string; natureBased: boolean; amount: string };
const toAmount = (s: string): number | null => { const t = s.replace(/[R$\s]/g, ''); if (!t) return null; const n = Number(/,\d{1,2}$/.test(t) ? t.replace(/\./g, '').replace(',', '.') : t.replace(/[.,](?=\d{3}(\D|$))/g, '')); return Number.isFinite(n) ? n : null; };
const fromAmount = (n: number | null | undefined, lang: Lang) => n == null ? '' : money(n, lang).slice(3);
const field = 'h-8 rounded-md border border-input bg-background px-2 text-[12.5px]';
const day = (iso: string | null | undefined, lang: Lang) => iso ? new Date(iso).toLocaleDateString(lang === 'en' ? 'en-GB' : 'pt-BR') : '';

/** Parts a coordinator writes: name, amount, whether it is nature-based. */
function PartRows({ parts, onChange }: { parts: PartForm[]; onChange: (p: PartForm[]) => void }) {
  const { t } = useT();
  const set = (i: number, v: Partial<PartForm>) => onChange(parts.map((x, j) => j === i ? { ...x, ...v } : x));
  return (
    <div className="space-y-1.5">
      {parts.map((x, i) => (
        <div key={i} className="flex flex-wrap items-center gap-2" data-testid="call-new-part">
          <input value={x.name} onChange={e => set(i, { name: e.target.value })} placeholder={t('callFiles.partName')} aria-label={t('callFiles.partName')} className={`${field} min-w-[160px] flex-1`} />
          <input value={x.amount} onChange={e => set(i, { amount: e.target.value })} placeholder={t('callFiles.partAmount')} aria-label={t('callFiles.partAmountLabel')} className={`${field} w-28 text-right`} />
          <label className="flex items-center gap-1 text-[12px]"><input type="checkbox" checked={x.natureBased} onChange={e => set(i, { natureBased: e.target.checked })} />{t('callFiles.isNature')}</label>
          <button onClick={() => onChange(parts.filter((_, j) => j !== i))} aria-label={t('callFiles.removePart')} className="text-muted-foreground hover:text-destructive"><Trash2 className="h-3.5 w-3.5" /></button>
        </div>
      ))}
      <button onClick={() => onChange([...parts, { name: '', natureBased: true, amount: '' }])} className="text-[12.5px] underline underline-offset-2" data-testid="call-part-add">{t('callFiles.addPart')}</button>
    </div>
  );
}
const partsOut = (parts: PartForm[]) => parts.filter(x => x.name.trim()).map(x => ({ name: x.name, natureBased: x.natureBased, amount: toAmount(x.amount) }));

/** "Tem algo errado": the values of one project, to change on the spot. What the files say stays beside each change. */
function FixForm({ s, saving, onSave }: { s: Screen; saving: boolean; onSave: (fix: unknown) => void }) {
  const { t, lang, brl } = useT();
  const was = s.fix?.fix;
  const stated = Array.from(new Set(s.totals ?? []));
  const [total, setTotal] = useState(fromAmount(was?.total ?? (stated.length === 1 ? stated[0] : null), lang));
  const [place, setPlace] = useState(was?.place ?? s.place ?? '');
  const [amounts, setAmounts] = useState<Record<string, string>>(() => Object.fromEntries((s.parts ?? []).map(p => [p.key, fromAmount(was?.parts?.[p.key]?.amount !== undefined ? was.parts[p.key].amount : p.amount, lang)])));
  const [out, setOut] = useState<Set<string>>(() => new Set(Object.entries(was?.parts ?? {}).filter(([, v]) => v.out).map(([k]) => k)));
  const [added, setAdded] = useState<PartForm[]>(() => (was?.added ?? []).map(a => ({ name: a.name, natureBased: a.natureBased, amount: fromAmount(a.amount, lang) })));
  const save = () => {
    const all = toAmount(total);
    onSave({
      total: all != null && !(stated.length === 1 && Math.round(stated[0]) === all) ? all : null,
      place,
      parts: Object.fromEntries((s.parts ?? []).filter(p => out.has(p.key) || toAmount(amounts[p.key]) !== (p.amount == null ? null : Math.round(p.amount))).map(p => [p.key, out.has(p.key) ? { out: true } : { amount: toAmount(amounts[p.key]) }])),
      added: partsOut(added),
    });
  };
  return (
    <div className="mt-2 rounded-lg border px-3 py-2.5 text-[12.5px]" data-testid="call-fix">
      <div className="mb-2 font-semibold">{t('callFiles.correctHere')}</div>
      <div className="grid grid-cols-[110px_1fr] items-center gap-x-2 gap-y-1.5">
        <span>{t('callFiles.total')}</span>
        <span className="flex flex-wrap items-center gap-2"><input value={total} onChange={e => setTotal(e.target.value)} aria-label={t('callFiles.total')} className={`${field} w-36 text-right`} data-testid="call-fix-total" />
          <span className="text-muted-foreground">{t('callFiles.inFiles', { totals: stated.map(brl).join(t('callFiles.or')) || t('callFiles.noTotal') })}</span></span>
        <span>{t('callFiles.place')}</span><input value={place} onChange={e => setPlace(e.target.value)} aria-label={t('callFiles.place')} className={field} />
      </div>
      {(s.parts ?? []).length > 0 && (
        <div className="mt-3 max-h-56 space-y-1 overflow-y-auto border-t pt-2">
          {(s.parts ?? []).map(p => (
            <div key={p.key} className="flex items-center gap-2" data-testid="call-fix-part">
              <span className={`min-w-0 flex-1 ${out.has(p.key) ? 'text-muted-foreground line-through' : ''}`}>{p.name}</span>
              <input value={amounts[p.key] ?? ''} disabled={out.has(p.key)} onChange={e => setAmounts(a => ({ ...a, [p.key]: e.target.value }))} aria-label={t('callFiles.amountOf', { name: p.name })} className={`${field} w-28 text-right disabled:opacity-40`} />
              <button onClick={() => setOut(o => { const n = new Set(o); if (n.has(p.key)) n.delete(p.key); else n.add(p.key); return n; })} className="w-14 text-left underline underline-offset-2">{out.has(p.key) ? t('callFiles.putBack') : t('callFiles.remove')}</button>
            </div>
          ))}
        </div>
      )}
      <div className="mt-2 border-t pt-2"><PartRows parts={added} onChange={setAdded} /></div>
      <div className="mt-3 flex items-center gap-3">
        <Button size="sm" onClick={save} disabled={saving} data-testid="call-fix-save">{t('callFiles.saveFix')}</Button>
        <span className="text-muted-foreground">{t('callFiles.fixNote')}</span>
      </div>
    </div>
  );
}

function ReviewDialog({ slug, callId, startAt, onClose, onChanged }: { slug: string; callId: string | null; startAt: string | null; onClose: () => void; onChanged: () => void }) {
  const { t, lang, brl } = useT();
  const [data, setData] = useState<Review | null>(null);
  const [at, setAt] = useState(0);
  const [choice, setChoice] = useState(''); const [note, setNote] = useState(''); const [memberId, setMemberId] = useState('');
  const [kept, setKept] = useState<Set<number>>(new Set());
  const opened = useRef(false);
  /** The screen (and its stored answer) the buttons were last set from. */
  const shownFor = useRef('');
  const [saving, setSaving] = useState(false); const [error, setError] = useState(false);

  const load = useCallback(async () => {
    if (!callId) return null;
    const r = await fetch(`/api/cohort/${slug}/call-files/${callId}/review?lang=${lang}`, { credentials: 'include' });
    if (!r.ok) { setError(true); return null; }
    const d: Review = await r.json(); setData(d); return d;
  }, [slug, callId, lang]);
  useEffect(() => { setData(null); setAt(0); setError(false); opened.current = false; shownFor.current = ''; void load(); }, [load]);

  const steps: Step[] = useMemo(() => {
    if (!data) return [];
    const label = data.call.label; const out: Step[] = [];
    if (data.contradictions.length) out.push({
      key: '__file__', title: t('callFiles.fileTitle'),
      summary: t('callFiles.fileSummary', { count: data.contradictions.length }),
      question: t('callFiles.fileQuestion'),
      options: [
        { id: 'range', label: t('callFiles.rangeLabel'), then: t('callFiles.rangeThen'), suggested: true },
        { id: 'high', label: t('callFiles.highLabel'), then: t('callFiles.highThen') },
        { id: 'low', label: t('callFiles.lowLabel'), then: t('callFiles.lowThen') },
      ],
      ask: [{ point: t('callFiles.fileAsk'), source: null, n: 0 }],
      contradictions: data.contradictions,
    });
    for (const s of data.screens) out.push({ key: s.key, title: s.title, summary: s.summary, question: s.question, options: s.options, ask: s.ask, screen: s });
    if (data.notMentioned.length) out.push({
      key: '__rest__', title: t('callFiles.restTitle', { count: data.notMentioned.length }),
      summary: t('callFiles.restSummary', { names: data.notMentioned.map(m => m.orgName).join(', ') }),
      question: t('callFiles.restQuestion'),
      options: [{ id: 'ok', label: t('callFiles.yes'), then: t('callFiles.restOk'), suggested: true }, { id: 'missing', label: t('callFiles.restMissing', { call: label }), then: t('callFiles.restMissingThen') }],
      ask: [],
    });
    return out;
  }, [data, t]);

  // Opened from "abrir" or from a report: straight at that project's screen. A name since settled opens the project itself.
  useEffect(() => {
    if (!steps.length || opened.current) return;
    opened.current = true;
    const i = startAt ? steps.findIndex(s => s.key === startAt || `who:${s.key}` === startAt || s.key === `who:${startAt}`) : -1;
    if (i > 0) setAt(i);
  }, [steps, startAt]);

  const step = steps[at];
  // Each screen opens on what was answered before, else on the suggestion — which is shown, not saved, until "Próximo".
  // Only when the screen or its stored answer changes: a second load of the same data (opening from a link, a
  // refresh) must not undo a choice the coordinator has just made and not yet saved.
  useEffect(() => {
    if (!step || !data) return;
    const prev = data.answers[step.key];
    const stamp = `${step.key}|${JSON.stringify(prev ?? null)}`;
    if (shownFor.current === stamp) return;
    shownFor.current = stamp;
    // The suggested organisation is stored as what it is, "a member of the network": shown back on its own button.
    const named = prev?.choice === 'member' ? step.options.find(o => o.memberId && o.memberId === prev.memberId) : undefined;
    setChoice(named?.id ?? prev?.choice ?? step.options.find(o => o.suggested)?.id ?? '');
    setNote(prev?.note ?? ''); setMemberId(prev?.memberId ?? '');
    setKept(new Set(prev?.ask ?? step.ask.map(a => a.n)));
  }, [step?.key, data]); // eslint-disable-line react-hooks/exhaustive-deps

  const next = async () => {
    if (!step || !callId) return;
    const named = step.options.find(o => o.id === choice)?.memberId;
    setSaving(true); setError(false);
    try {
      const r = await fetch(`/api/cohort/${slug}/call-files/${callId}/answers`, {
        method: 'PUT', credentials: 'include', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ key: step.key, choice: named ? 'member' : choice, note: choice === 'off' ? note : undefined, memberId: named ?? (choice === 'member' ? memberId : undefined), ask: Array.from(kept) }),
      });
      if (!r.ok) { setError(true); return; }
      onChanged();
      // Saying who an organisation is changes the screens that follow.
      const fresh = await load();
      if (fresh && at + 1 >= (fresh.contradictions.length ? 1 : 0) + fresh.screens.length + (fresh.notMentioned.length ? 1 : 0)) onClose(); else setAt(a => a + 1);
    } finally { setSaving(false); }
  };
  const correct = async (fix: unknown) => {
    if (!step || !callId) return;
    setSaving(true); setError(false);
    try {
      const r = await fetch(`/api/cohort/${slug}/call-files/${callId}/corrections`, { method: 'PUT', credentials: 'include', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ kind: 'fix', key: step.key, fix }) });
      if (!r.ok) { setError(true); return; }
      onChanged(); await load();
    } finally { setSaving(false); }
  };
  const ready = !!choice && (choice !== 'off' || note.trim().length > 2) && (choice !== 'member' || !!memberId);

  return (
    <Dialog open={!!callId} onOpenChange={o => { if (!o) onClose(); }}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto" data-testid="call-review">
        <DialogHeader>
          <DialogTitle>{step?.title ?? t('callFiles.check')}</DialogTitle>
          <DialogDescription>{steps.length ? t('callFiles.screenOf', { n: at + 1, total: steps.length }) : ''}{data ? ` · ${data.call.label}` : ''}</DialogDescription>
        </DialogHeader>
        {error && <p className="text-[12.5px] text-destructive">{t('callFiles.failedOpen')}</p>}
        {!data && !error && <p className="flex items-center gap-2 text-[12.5px] text-muted-foreground"><Loader2 className="h-3.5 w-3.5 animate-spin" />{t('callFiles.opening')}</p>}
        {step && data && (
          <div data-testid="call-review-step" data-key={step.key}>
            <p className="mb-3 text-[15px] leading-snug" data-testid="call-review-summary">{step.summary}</p>
            {step.contradictions && (
              <div className="mb-1 space-y-1.5">
                {step.contradictions.map((c, i) => (
                  <div key={i} className="grid grid-cols-[2fr_3fr] gap-2 text-[13px]" data-testid="call-contradiction">
                    <div className="text-muted-foreground">{c.organisation}<br /><span className="text-[11.5px]">{c.what === 'total' ? t('callFiles.projectTotal') : c.what}</span></div>
                    <div className="space-y-1">{c.values.map((v, j) => <div key={j} className="rounded-md bg-amber-100 px-2 py-1 dark:bg-amber-900/50">{brl(v.amount)}<Passage source={v.source} /></div>)}</div>
                  </div>
                ))}
              </div>
            )}
            {step.screen?.changed && <p className="mb-2 rounded-md bg-amber-100 px-2.5 py-1.5 text-[12.5px] dark:bg-amber-900/50" data-testid="call-changed">{t('callFiles.filesChanged')}</p>}
            {step.screen && <ProjectBody s={step.screen} label={data.call.label} />}
            {step.screen?.fix && <p className="mt-1.5 text-[12px] text-muted-foreground" data-testid="call-fixed">{t('callFiles.fixedBy', { by: step.screen.fix.by, day: day(step.screen.fix.at, lang), option: step.options.find(o => o.id === 'off')?.label })}</p>}
            {(step.screen?.replies ?? []).map((q, i) => <p key={i} className="mt-1.5 text-[12.5px]"><span className="text-muted-foreground">{q.point}</span> “{q.answer}” <span className="text-muted-foreground">({day(q.at, lang)})</span></p>)}
            <div className="mb-2 mt-4 text-[15px] font-semibold" data-testid="call-review-question">{step.question}</div>
            <div className="space-y-1.5">
              {step.options.map(o => (
                <button key={o.id} onClick={() => setChoice(o.id)} data-testid={`call-option-${o.id}`} aria-pressed={choice === o.id}
                  className={`block w-full rounded-lg border-[1.5px] px-3 py-2 text-left text-[13.5px] transition-colors ${choice === o.id ? 'border-primary bg-primary/5' : 'border-input hover:border-primary/60'}`}>
                  <span className="font-semibold">{o.label}</span>
                  {o.suggested && <span className="ml-2 rounded-full bg-emerald-100 px-1.5 py-px text-[10.5px] text-emerald-800 dark:bg-emerald-900 dark:text-emerald-100">{t('callFiles.suggested')}</span>}
                  <span className="block text-[12px] text-muted-foreground">{o.then}</span>
                </button>
              ))}
            </div>
            {choice === 'off' && step.screen && <FixForm key={`${step.key}:${step.screen.fix?.at ?? ''}`} s={step.screen} saving={saving} onSave={fix => void correct(fix)} />}
            {choice === 'off' && <textarea value={note} onChange={e => setNote(e.target.value)} placeholder={t('callFiles.notePlaceholder')} data-testid="call-note"
              className="mt-2 min-h-[60px] w-full rounded-md border border-input bg-background p-2 text-[13px]" />}
            {choice === 'member' && (
              <select value={memberId} onChange={e => setMemberId(e.target.value)} data-testid="call-member" className="mt-2 h-9 w-full rounded-md border border-input bg-background px-2 text-[13px]">
                <option value="">{t('callFiles.chooseOrg')}</option>
                {data.members.map(m => <option key={m.id} value={m.id}>{m.orgName}</option>)}
              </select>
            )}
            {step.ask.length > 0 && (
              <div className="mt-4 rounded-lg bg-muted/60 px-3 py-2.5 text-[12.5px]" data-testid="call-ask">
                <div className="font-semibold">{t('callFiles.toAsk')}</div>
                {step.ask.map(a => (
                  <label key={a.n} className="mt-1.5 flex cursor-pointer items-start gap-2">
                    <input type="checkbox" className="mt-0.5 h-3.5 w-3.5" checked={kept.has(a.n)} onChange={() => setKept(p => { const n = new Set(p); if (n.has(a.n)) n.delete(a.n); else n.add(a.n); return n; })} />
                    <span>{a.point}<Passage source={a.source} /></span>
                  </label>
                ))}
              </div>
            )}
            {step.screen && step.screen.lined.project.dropped.length > 0 && (
              <p className="mt-2 text-[11.5px] text-muted-foreground">{t('callFiles.dropped', { count: step.screen.lined.project.dropped.length })}</p>
            )}
            <div className="mt-4 flex items-center justify-between">
              <button onClick={() => setAt(a => Math.max(0, a - 1))} disabled={at === 0} className="text-[12.5px] text-muted-foreground underline-offset-2 hover:underline disabled:opacity-40">{t('callFiles.back')}</button>
              <Button onClick={() => void next()} disabled={!ready || saving} data-testid="call-review-next">
                {saving && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}{at + 1 >= steps.length ? t('callFiles.finish') : t('callFiles.next')}
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

const STATE_CLS: Record<OutcomeRow['state'], string> = {
  in: 'text-emerald-700 dark:text-emerald-300', out: 'text-muted-foreground', open: 'text-amber-700 dark:text-amber-300', off: 'text-destructive',
};

/** What the answers add up to: projects by organisation, the three amounts, what is open and what to ask. */
function ReplyBox({ point, was, onSave }: { point: string; was?: string; onSave: (answer: string) => Promise<void> }) {
  const { t } = useT();
  const [open, setOpen] = useState(false); const [text, setText] = useState(was ?? ''); const [busy, setBusy] = useState(false);
  if (!open) return <button onClick={() => { setText(was ?? ''); setOpen(true); }} className="ml-1.5 underline underline-offset-2 hover:text-foreground" data-testid="call-reply-open">{was ? t('callFiles.change') : t('callFiles.writeAnswer')}</button>;
  return (
    <span className="mt-1 flex flex-wrap items-start gap-2">
      <textarea value={text} onChange={e => setText(e.target.value)} aria-label={t('callFiles.answerTo', { point })} placeholder={t('callFiles.whatTheySaid')} className="min-h-[44px] min-w-[240px] flex-1 rounded-md border border-input bg-background p-1.5 text-[12.5px]" data-testid="call-reply-text" />
      <Button size="sm" disabled={busy || (!text.trim() && !was)} data-testid="call-reply-save" onClick={async () => { setBusy(true); await onSave(text).finally(() => setBusy(false)); setOpen(false); }}>{t('callFiles.save')}</Button>
      <button onClick={() => setOpen(false)} className="mt-1.5 text-muted-foreground">{t('callFiles.cancel')}</button>
    </span>
  );
}

/** A project the reading missed, written by the coordination. */
function AddProject({ label, members, was, onSave, onClose }: { label: string; members: Array<{ id: string; orgName: string }>; was?: AddedProject; onSave: (p: unknown) => Promise<void>; onClose: () => void }) {
  const { t, lang } = useT();
  const [memberId, setMemberId] = useState(was?.memberId ?? ''); const [title, setTitle] = useState(was?.title ?? '');
  const [summary, setSummary] = useState(was?.summary ?? ''); const [place, setPlace] = useState(was?.place ?? ''); const [total, setTotal] = useState(fromAmount(was?.total, lang));
  const [parts, setParts] = useState<PartForm[]>((was?.parts ?? []).map(a => ({ name: a.name, natureBased: a.natureBased, amount: fromAmount(a.amount, lang) })));
  const [busy, setBusy] = useState(false);
  return (
    <div className="mt-2 space-y-2 rounded-lg border px-3 py-2.5 text-[12.5px]" data-testid="call-add-project">
      <div className="font-semibold">{t('callFiles.addTitle', { call: label })}</div>
      <div className="flex flex-wrap gap-2">
        <select value={memberId} onChange={e => setMemberId(e.target.value)} aria-label={t('callFiles.organisation')} className={`${field} min-w-[200px] flex-1`} data-testid="call-add-member"><option value="">{t('callFiles.organisationPick')}</option>{members.map(m => <option key={m.id} value={m.id}>{m.orgName}</option>)}</select>
        <input value={title} onChange={e => setTitle(e.target.value)} placeholder={t('callFiles.projectName')} aria-label={t('callFiles.projectName')} className={`${field} min-w-[200px] flex-1`} data-testid="call-add-title" />
      </div>
      <textarea value={summary} onChange={e => setSummary(e.target.value)} placeholder={t('callFiles.projectDoesLong')} aria-label={t('callFiles.projectDoes')} className="min-h-[48px] w-full rounded-md border border-input bg-background p-2" />
      <div className="flex flex-wrap gap-2">
        <input value={place} onChange={e => setPlace(e.target.value)} placeholder={t('callFiles.place')} aria-label={t('callFiles.place')} className={`${field} min-w-[200px] flex-1`} />
        <input value={total} onChange={e => setTotal(e.target.value)} placeholder={t('callFiles.askedValueR')} aria-label={t('callFiles.askedValue')} className={`${field} w-40 text-right`} data-testid="call-add-total" />
      </div>
      <PartRows parts={parts} onChange={setParts} />
      <div className="flex items-center gap-3">
        <Button size="sm" disabled={busy || !memberId || !title.trim()} data-testid="call-add-save" onClick={async () => { setBusy(true); await onSave({ memberId, title, summary, place, total: toAmount(total), parts: partsOut(parts) }).finally(() => setBusy(false)); onClose(); }}>{t('callFiles.save')}</Button>
        <button onClick={onClose} className="text-muted-foreground">{t('callFiles.cancel')}</button>
        <span className="text-muted-foreground">{t('callFiles.addNote')}</span>
      </div>
    </div>
  );
}

function OutcomeView({ slug, callId, stamp, onOpen, onChanged }: { slug: string; callId: string; stamp: string; onOpen: (key: string) => void; onChanged: () => void }) {
  const { t, lang, brl } = useT();
  const range = (r: { low: number; high: number } | null | undefined) => !r || (!r.low && !r.high) ? '—' : r.low === r.high ? brl(r.low) : `${brl(r.low)} – ${brl(r.high)}`;
  const [data, setData] = useState<OutcomeData | null>(null);
  const [adding, setAdding] = useState<string | null>(null); const [failed, setFailed] = useState(false);
  const correct = async (body: unknown) => {
    setFailed(false);
    const r = await fetch(`/api/cohort/${slug}/call-files/${callId}/corrections`, { method: 'PUT', credentials: 'include', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    if (!r.ok) setFailed(true);
    onChanged();
  };
  useEffect(() => {
    let live = true;
    void fetch(`/api/cohort/${slug}/call-files/${callId}/outcome?lang=${lang}`, { credentials: 'include' }).then(r => r.ok ? r.json() : null).then(d => { if (live) setData(d); });
    return () => { live = false; };
  }, [slug, callId, stamp, lang]);
  if (!data) return null;
  const { outcome: o, label } = data;
  const stateText = { in: t('callFiles.stateIn'), out: t('callFiles.stateOut'), open: t('callFiles.stateOpen'), off: t('callFiles.stateOff') };
  const asks = o.orgs.filter(g => g.ask.length);
  const answered = o.orgs.flatMap(g => g.replies.map(r => ({ ...r, orgName: g.orgName })));
  const added = (key: string | null) => key ? data.added.find(a => a.key === key) : undefined;
  const print = () => {
    const w = window.open('', '_blank'); if (!w) return;
    const esc = (s: string) => s.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]!));
    w.document.write(`<title>${esc(t('callFiles.toAsk'))} · ${esc(label)}</title><body style="font:14px/1.5 system-ui;max-width:680px;margin:32px auto;padding:0 16px"><h1 style="font-size:20px">${esc(t('callFiles.toAsk'))} · ${esc(label)}</h1>`
      + asks.map(g => `<h2 style="font-size:15px;margin:20px 0 4px">${esc(g.orgName)}</h2><ul style="margin:0;padding-left:18px">${g.ask.map(q => `<li style="margin:6px 0">${esc(q.shown ?? q.point)}<div style="height:26px;border-bottom:1px solid #bbb"></div></li>`).join('')}</ul>`).join('') + '</body>');
    w.document.close(); w.print();
  };
  return (
    <div className="mt-3 border-t pt-3" data-testid="call-outcome">
      <div className="mb-1.5 flex flex-wrap items-baseline justify-between gap-2">
        <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">{t('callFiles.byOrg')}</div>
        <div className="text-[12px] text-muted-foreground" data-testid="call-outcome-counts">
          {o.open > 0 && <span className="text-amber-700 dark:text-amber-300">{t('callFiles.nOpen', { n: o.open })}</span>}
          {o.open > 0 && o.off > 0 && ' · '}
          {o.off > 0 && <span className="text-destructive">{t('callFiles.nOff', { n: o.off })}</span>}
          {o.open === 0 && o.off === 0 && t('callFiles.allChecked')}
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] border-collapse text-[12.5px]">
          <thead>
            <tr className="border-b text-left text-[11px] text-muted-foreground">
              <th className="py-1 pr-2 font-medium">{t('callFiles.colOrg')}</th>
              <th className="py-1 pr-2 text-right font-medium">{t('callFiles.colPlatform')}</th>
              <th className="py-1 pr-2 text-right font-medium">{t('callFiles.colAsked', { call: label })}</th>
              <th className="py-1 pr-2 text-right font-medium">{t('callFiles.colNature')}</th>
              <th className="py-1 font-medium">{t('callFiles.colState')}</th>
            </tr>
          </thead>
          <tbody>
            {o.orgs.map(g => g.rows.map((r, i) => (
              <tr key={`${g.memberId ?? g.orgName}-${i}`} className={`border-b border-foreground/5 align-top ${r.state === 'in' ? '' : 'opacity-70'}`} data-testid="call-outcome-row" data-state={r.state} data-origin={r.origin}>
                <td className="py-1.5 pr-2">
                  {i === 0 && <div className="font-semibold">{g.orgName}{!g.inNetwork && <span className="ml-1.5 font-normal text-muted-foreground">{t('callFiles.offPlatform')}</span>}</div>}
                  <div className="flex flex-wrap items-baseline gap-1.5">
                    {r.origin !== 'call' && <OnPlatform />}{r.origin !== 'platform' && <FromCall label={label} />}
                    <span>{r.origin === 'both' && r.shared ? r.shared.name : r.title}</span>
                  </div>
                  {r.origin === 'both' && <div className="text-[11.5px] text-muted-foreground">{t('callFiles.inside', { title: r.title })}{r.shared?.amount != null ? `${t('callFiles.thisPart', { amount: brl(r.shared.amount) })}${r.shared.price === 'outside' ? `, ${t('callFiles.outsideRange')}` : ''}` : ''}</div>}
                  {r.note && <div className="text-[11.5px] text-destructive">“{r.note}”</div>}
                  {added(r.projectKey) && <div className="text-[11.5px] text-muted-foreground">{t('callFiles.addedOn', { day: day(added(r.projectKey)!.at, lang) })}</div>}
                </td>
                <td className="py-1.5 pr-2 text-right tabular-nums">{range(r.platform)}</td>
                <td className="py-1.5 pr-2 text-right tabular-nums">{range(r.asked)}</td>
                <td className="py-1.5 pr-2 text-right tabular-nums">{r.natureBased != null ? brl(r.natureBased) : '—'}
                  {r.natureBasedUnpriced.length > 0 && <div className="text-[11px] text-muted-foreground" title={r.natureBasedUnpriced.join(' · ')}>{t('callFiles.unpriced', { count: r.natureBasedUnpriced.length })}</div>}
                  {r.natureUnnamed > 0 && <div className="text-[11px] text-muted-foreground" data-testid="call-row-unnamed">{t('callFiles.unnamedRow', { amount: brl(r.natureUnnamed) })}</div>}</td>
                <td className={`py-1.5 ${STATE_CLS[r.state]}`}>{stateText[r.state]}
                  {r.pending && <div className="text-[11.5px] text-muted-foreground" data-testid="call-pending" data-why={r.pending.why}>{data.reasons[r.pending.why]}</div>}
                  {r.projectKey && !added(r.projectKey) && <button onClick={() => onOpen(r.pending?.key ?? r.projectKey!)} className="block text-[11.5px] text-foreground underline underline-offset-2" data-testid="call-row-open">{r.pending && r.pending.why !== 'left-out' && r.pending.why !== 'outside' ? t('callFiles.settle') : t('callFiles.review')}</button>}
                  {added(r.projectKey) && <span className="block text-[11.5px] text-foreground"><button className="underline underline-offset-2" onClick={() => setAdding(r.projectKey)}>{t('callFiles.change')}</button> · <button className="underline underline-offset-2" onClick={() => void correct({ kind: 'add', key: r.projectKey })} data-testid="call-add-remove">{t('callFiles.remove')}</button></span>}</td>
              </tr>
            )))}
            <tr className="font-semibold" data-testid="call-outcome-totals">
              <td className="py-1.5 pr-2">{t('callFiles.checkedTotal')}</td>
              <td className="py-1.5 pr-2 text-right tabular-nums">{range(o.totals.platform)}<div className="text-[11px] font-normal text-muted-foreground">{t('callFiles.projects', { count: o.totals.platform.n })}</div></td>
              <td className="py-1.5 pr-2 text-right tabular-nums">{range(o.totals.asked)}<div className="text-[11px] font-normal text-muted-foreground">{t('callFiles.projects', { count: o.totals.asked.n })}</div></td>
              <td className="py-1.5 pr-2 text-right tabular-nums">{o.totals.asked.n ? brl(o.totals.natureBased) : '—'}</td>
              <td />
            </tr>
          </tbody>
        </table>
      </div>
      <p className="mt-1 max-w-[80ch] text-[11.5px] text-muted-foreground">
        {t('callFiles.totalsNote')}
      </p>
      {failed && <p className="mt-1 text-[12.5px] text-destructive">{t('callFiles.failedSave')}</p>}
      {adding != null
        ? <AddProject key={adding} label={label} members={data.members} was={added(adding)?.project} onClose={() => setAdding(null)} onSave={p => correct({ kind: 'add', ...(adding ? { key: adding } : {}), project: p })} />
        : <button onClick={() => setAdding('')} className="mt-1 text-[12.5px] underline underline-offset-2" data-testid="call-project-add">{t('callFiles.missingProject')}</button>}
      {asks.length > 0 && (
        <div className="mt-3 rounded-lg bg-muted/60 px-3 py-2.5 text-[12.5px]" data-testid="call-outcome-asks">
          <div className="flex items-center justify-between"><span className="font-semibold">{t('callFiles.toAsk')} ({o.asks})</span>
            <button onClick={print} className="underline underline-offset-2 hover:text-foreground" data-testid="call-asks-print">{t('callFiles.print')}</button></div>
          {asks.map(g => (
            <div key={g.memberId ?? g.orgName} className="mt-1.5"><span className="font-medium">{g.orgName}</span>
              <ul className="ml-4 list-disc">{g.ask.map((q, i) => <li key={i}>{q.shown ?? q.point}<Passage source={q.source} /><ReplyBox point={q.shown ?? q.point} onSave={a => correct({ kind: 'reply', projectKey: q.projectKey, point: q.point, answer: a })} /></li>)}</ul></div>
          ))}
        </div>
      )}
      {answered.length > 0 && (
        <div className="mt-2 rounded-lg border px-3 py-2.5 text-[12.5px]" data-testid="call-outcome-replies">
          <span className="font-semibold">{t('callFiles.answered')} ({answered.length})</span>
          <ul className="ml-4 mt-1 list-disc">{answered.map(r => (
            <li key={`${r.projectKey}${r.point}`}><span className="font-medium">{r.orgName}:</span> {r.point} <b>{r.answer}</b> <span className="text-muted-foreground">{t('callFiles.recordedBy', { day: day(r.at, lang), by: r.by })}</span>
              <ReplyBox point={r.point} was={r.answer} onSave={a => correct({ kind: 'reply', projectKey: r.projectKey, point: r.point, answer: a })} /></li>))}</ul>
        </div>
      )}
    </div>
  );
}

/** A new reading that failed leaves the earlier one, and its answers, as they were: they stay in reach. */
const readable = (c: CallView) => c.status === 'ready' || (c.status === 'failed' && c.projects > 0);

export function CallFiles({ slug }: { slug: string }) {
  const { t } = useT();
  // A report names each project it left out and links here: ?edital=<call>&tela=<screen>.
  const asked = useRef(new URLSearchParams(window.location.search));
  const [startAt, setStartAt] = useState<string | null>(asked.current.get('tela'));
  const [calls, setCalls] = useState<CallView[] | null>(null);
  const [label, setLabel] = useState(''); const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false); const [failed, setFailed] = useState<string | null>(null);
  const [review, setReview] = useState<string | null>(asked.current.get('edital'));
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
  useEffect(() => { if (!reading) return; const timer = setInterval(() => void load(), 4000); return () => clearInterval(timer); }, [reading, load]);

  // What was read is shown above (ApplicationOverviews): it follows each reading that ends, and opens a check here.
  const readings = calls?.map(c => `${c.id}${c.readAt}${c.files.length}`).join();
  useEffect(() => { if (readings !== undefined) window.dispatchEvent(new Event('call-files-read')); }, [readings]);
  useEffect(() => {
    const on = (e: Event) => { const d = (e as CustomEvent<{ callId: string; key: string | null }>).detail; setStartAt(d.key); setReview(d.callId); };
    window.addEventListener('call-review', on);
    return () => window.removeEventListener('call-review', on);
  }, []);

  const send = async (files: FileList | null) => {
    if (!files?.length) return;
    setBusy(true); setFailed(null);
    try {
      const body = new FormData();
      Array.from(files).forEach(f => body.append('files', f));
      if (target.current) body.append('callId', target.current); else body.append('label', label.trim());
      const r = await fetch(`/api/cohort/${slug}/call-files`, { method: 'POST', credentials: 'include', body });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) setFailed(j?.error ?? t('callFiles.failedSend'));
      else { if (j?.unread?.length) setFailed(t('callFiles.unread', { names: j.unread.join(', ') })); setAdding(false); setLabel(''); }
      await load();
    } finally { setBusy(false); target.current = null; if (input.current) input.current.value = ''; }
  };
  // The report panel and the board read these answers too.
  const changed = () => { void load(); window.dispatchEvent(new Event('call-files-changed')); };
  const pick = (callId: string | null) => { target.current = callId; input.current?.click(); };
  const remove = async (c: CallView) => {
    if (!window.confirm(t('callFiles.confirmRemove', { call: c.label }))) return;
    await fetch(`/api/cohort/${slug}/call-files/${c.id}`, { method: 'DELETE', credentials: 'include' });
    changed();
  };
  const reread = async (c: CallView) => { await fetch(`/api/cohort/${slug}/call-files/${c.id}/read`, { method: 'POST', credentials: 'include' }); await load(); };

  return (
    <div className="mb-4 rounded-xl border bg-card px-4 py-3" data-testid="call-files">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-[15px] font-semibold">{t('callFiles.title')}</h3>
          <p className="max-w-[70ch] text-[12.5px] leading-snug text-muted-foreground">
            {t('callFiles.intro')}
          </p>
        </div>
        <input ref={input} type="file" multiple className="hidden" data-testid="call-file-input" accept=".docx,.xlsx,.pdf,.csv,.txt,.md,.pptx" onChange={e => void send(e.target.files)} />
        {!adding && <Button variant="outline" size="sm" onClick={() => setAdding(true)} data-testid="call-add"><Paperclip className="mr-1.5 h-3.5 w-3.5" />{t('callFiles.add')}</Button>}
      </div>
      {adding && (
        <div className="mt-3 flex flex-wrap items-center gap-2" data-testid="call-new">
          <input value={label} onChange={e => setLabel(e.target.value)} placeholder={t('callFiles.namePlaceholder')} maxLength={40} data-testid="call-label"
            className="h-9 w-64 rounded-md border border-input bg-background px-2 text-[13px]" />
          <Button size="sm" disabled={!label.trim() || busy} onClick={() => pick(null)} data-testid="call-choose-files">
            {busy ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <Paperclip className="mr-1.5 h-3.5 w-3.5" />}{t('callFiles.choose')}
          </Button>
          <button onClick={() => setAdding(false)} className="text-[12.5px] text-muted-foreground underline-offset-2 hover:underline">{t('callFiles.cancel')}</button>
        </div>
      )}
      {failed && <p className="mt-2 text-[12.5px] text-destructive" data-testid="call-failed">{failed}</p>}

      <ul className="mt-3 space-y-2">
        {(calls ?? []).map(c => (
          <li key={c.id} className="rounded-lg border px-3 py-2 text-[13px]" data-testid="call" data-status={c.status}>
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
              <FromCall label={c.label} />
              {c.status === 'reading' && <span className="inline-flex items-center gap-1.5 text-muted-foreground"><Loader2 className="h-3.5 w-3.5 animate-spin" />{c.progress?.total ? t('callFiles.readingN', { n: Math.min(c.progress.done + 1, c.progress.total), total: c.progress.total }) : t('callFiles.reading')} {t('callFiles.takes')}</span>}
              {c.status === 'failed' && <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-300"><AlertTriangle className="h-3.5 w-3.5" />{c.error?.includes('texto que possa ser lido') ? t('callFiles.noText') : t('callFiles.readFailed')}{c.projects > 0 && ` ${t('callFiles.earlierKept')}`}</span>}
              {c.status === 'ready' && <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-300"><Check className="h-3.5 w-3.5" />{t('callFiles.projectsRead', { count: c.projects })}{c.seconds ? t('callFiles.inSeconds', { n: c.seconds }) : ''}</span>}
              {readable(c) && <span className="text-muted-foreground">· {t('callFiles.screensAnswered', { count: c.answered })}</span>}
              <span className="ml-auto flex items-center gap-2">
                {readable(c) && <Button size="sm" onClick={() => { setStartAt(null); setReview(c.id); }} data-testid="call-review-open">{c.answered ? t('callFiles.reviewAgain') : t('callFiles.check')}</Button>}
                {c.status !== 'reading' && <button onClick={() => void reread(c)} title={t('callFiles.readAgain')} aria-label={t('callFiles.readAgain')} className="text-muted-foreground hover:text-foreground" data-testid="call-reread"><RotateCw className="h-3.5 w-3.5" /></button>}
                <button onClick={() => void remove(c)} aria-label={t('callFiles.removeCall', { call: c.label })} className="text-muted-foreground hover:text-destructive" data-testid="call-remove"><Trash2 className="h-3.5 w-3.5" /></button>
              </span>
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[12px] text-muted-foreground">
              {c.files.map(f => <span key={f.id} className="inline-flex items-center gap-1"><FileText className="h-3 w-3" />{f.filename}</span>)}
              {c.status !== 'reading' && <button onClick={() => pick(c.id)} className="underline underline-offset-2 hover:text-foreground" data-testid="call-add-file">{t('callFiles.addFile')}</button>}
            </div>
            {readable(c) && c.answered > 0 && (
              <details className="mt-2" data-testid="call-checks">
                <summary className="cursor-pointer text-[12.5px] font-medium">{t('callFiles.checks')}</summary>
                <OutcomeView slug={slug} callId={c.id} stamp={`${c.revision}${c.readAt}`} onOpen={k => { setStartAt(k); setReview(c.id); }} onChanged={changed} />
              </details>
            )}
            {c.missed.length > 0 && <p className="mt-1 text-[12px] text-amber-700 dark:text-amber-300">{t('callFiles.missed', { names: c.missed.join(' · ') })}</p>}
          </li>
        ))}
      </ul>
      <ReviewDialog slug={slug} callId={review} startAt={startAt} onClose={() => { setReview(null); void load(); }} onChanged={changed} />
    </div>
  );
}
