// Find opportunities: other money for what the groups already want.
// What is shown, and why, is decided in shared/opportunities.ts. docs/opportunities.md.
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { AlertCircle, CalendarClock, Check, ChevronRight, ExternalLink, HandCoins, HelpCircle, Loader2, RotateCcw, Search, Users, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { dayText, type OpportunitiesView, type OpportunityCard } from '@shared/opportunities';
import type { Lang } from '@shared/project-view';
import { CopyButton, outline, primary } from './ProjectPage';

type View = OpportunitiesView & { can: boolean };
const small = 'inline-flex min-h-9 items-center justify-center gap-1.5 rounded-md px-3 text-[13.5px] font-semibold';

function Fold({ title, count, children, testId }: { title: string; count: number; children: ReactNode; testId: string }) {
  if (!count) return null;
  return (
    <details className="group border-t first:border-t-0" data-testid={testId}>
      <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2 px-4 py-3 text-[14.5px] font-semibold hover:bg-muted/40 [&::-webkit-details-marker]:hidden"><ChevronRight className="h-4 w-4 shrink-0 transition-transform group-open:rotate-90" aria-hidden="true" />{title}<span className="font-normal text-muted-foreground">{count}</span></summary>
      <div className="space-y-4 px-4 pb-5">{children}</div>
    </details>
  );
}

function Card({ c, onDecide }: { c: OpportunityCard; onDecide: (id: string, is: 'going' | 'aside' | null) => void }) {
  const { t } = useTranslation();
  const [who, setWho] = useState<string | null>(null);
  // With several, none is picked for them: the first one read as our favourite.
  const g = c.groups.length === 1 ? c.groups[0] : c.groups.find(x => x.memberId === who), open = c.shelf === 'now' || c.shelf === 'door';
  const row = (label: string, text: string | null) => text && <div><dt className="text-[12.5px] text-muted-foreground">{label}</dt><dd>{text}</dd></div>;
  return (
    <article className={`rounded-xl border bg-card p-4 shadow-sm sm:p-5 ${c.decision?.is === 'going' ? 'border-emerald-600/60' : ''}`} data-testid={`opportunity-${c.id}`}>
      <header>
        <p className="text-[13px] text-muted-foreground">{c.funder}</p>
        <h3 className="text-[18px] font-semibold leading-snug" data-testid="opportunity-title">{c.title}</h3>
        <p className="mt-2 flex flex-wrap gap-x-5 gap-y-1.5 text-[14px]">
          <span className="inline-flex items-start gap-1.5" data-testid="opportunity-when"><CalendarClock className="mt-0.5 h-4 w-4 shrink-0 text-orange-700 dark:text-orange-400" aria-hidden="true" /><span>{c.when}{c.daysLeft !== null && <b> · {t('opportunities.daysLeft', { count: c.daysLeft })}</b>}</span></span>
          {c.amount && <span className="inline-flex items-start gap-1.5"><HandCoins className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" aria-hidden="true" />{c.amount}</span>}
        </p>
        {c.dateDoubt && <p className="mt-1.5 text-[13.5px] text-orange-800 dark:text-orange-300" data-testid="opportunity-doubt">{t('opportunities.dateDoubt', { date: c.dateDoubt })}</p>}
        {c.brings && <p className="mt-2.5 flex items-start gap-2 rounded-lg bg-orange-50 px-3 py-2 text-[14px] text-orange-950 dark:bg-orange-950/40 dark:text-orange-100" data-testid="opportunity-brings"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" /><span><b>{t('opportunities.brings')}</b> {c.brings}</span></p>}
        {c.paysFor && <p className="mt-2 text-[14px]">{t(c.door ? 'opportunities.useFor' : 'opportunities.paysFor')} {c.paysFor}</p>}
        {c.payout && <p className="mt-1 text-[14px]">{t('opportunities.payout')} {c.payout}</p>}
        {c.again && <p className="mt-1 text-[14px]">{t('opportunities.againRound')} {c.again}</p>}
        {c.unseen && <p className="mt-1 text-[14px] text-orange-800 dark:text-orange-300" data-testid="opportunity-unseen">{t('opportunities.unseen')} {c.unseen}</p>}
        {c.help && <p className="mt-1 text-[14px]">{t('opportunities.help')} {c.help}</p>}
      </header>

      <div className="mt-4 border-t pt-4">
        {c.groups.length > 1 && [false, true].map(weak => { const list = c.groups.filter(x => x.weaker === weak); return list.length > 0 && <div key={String(weak)} className="mb-3" role="group" aria-label={t(weak ? 'opportunities.weaker' : 'opportunities.mayFit')}>
          {weak && <p className="mb-1.5 text-[13px] text-muted-foreground">{t('opportunities.weaker')}</p>}
          <div className="flex flex-wrap gap-2">{list.map(x => <button key={x.memberId} type="button" aria-pressed={x === g} onClick={() => setWho(x === g ? null : x.memberId)} className={`min-h-9 rounded-full border px-3.5 text-left text-[13px] ${weak ? 'border-dashed' : ''} ${x === g ? 'border-emerald-700 bg-emerald-700 text-white' : 'bg-card hover:bg-muted/60'}`} data-testid="opportunity-group">{x.orgName}</button>)}</div>
        </div>; })}
        {c.groups.length > 1 && !g && <p className="text-[14px] text-muted-foreground">{t('opportunities.pick', { count: c.groups.filter(x => !x.weaker).length })}</p>}
        {g && <>
        <p className="flex items-start gap-2 text-[14.5px]"><Users className="mt-0.5 h-[17px] w-[17px] shrink-0 text-sky-700 dark:text-sky-400" aria-hidden="true" /><span>{c.groups.length === 1 && <b>{g.orgName}. </b>}{g.why}</span></p>
        {g.clash && <p className="mt-2 text-[13.5px] text-orange-800 dark:text-orange-300" data-testid="opportunity-clash">{t('opportunities.clash')} {g.clash}</p>}
        {g.ask.length > 0 && <div className="mt-3 flex items-start gap-2 text-[14px]"><HelpCircle className="mt-0.5 h-[17px] w-[17px] shrink-0 text-violet-700 dark:text-violet-400" aria-hidden="true" /><div><b>{t('opportunities.askFirst')}</b><ul className="mt-0.5 space-y-0.5" data-testid="opportunity-ask">{g.ask.slice(0, 3).map(q => <li key={q}>{q}</li>)}</ul></div></div>}
        </>}
        {c.cannot.length > 0 && <details className="group/cannot mt-3 text-[13.5px] text-muted-foreground" data-testid="opportunity-cannot">
          <summary className="flex min-h-8 cursor-pointer list-none items-center gap-1.5 [&::-webkit-details-marker]:hidden"><ChevronRight className="h-3.5 w-3.5 transition-transform group-open/cannot:rotate-90" aria-hidden="true" />{t('opportunities.cannotApply', { count: c.cannot.length })}</summary>
          <ul className="mt-1 space-y-1.5 pl-5">{c.cannot.map(m => <li key={m.orgName}><b className="text-foreground">{m.orgName}.</b> {m.why}</li>)}</ul>
        </details>}
        <div className="mt-4 flex flex-wrap gap-2">
          {open && g && <CopyButton text={g.message} label={t('opportunities.copyMessage')} className={primary} testId="opportunity-copy" />}
          <a href={c.url} target="_blank" rel="noreferrer" className={outline} data-testid="opportunity-page"><ExternalLink className="h-4 w-4" />{t('opportunities.seePage')}</a>
        </div>
      </div>

      <details className="group mt-4 text-[14px]">
        <summary className="flex min-h-9 cursor-pointer list-none items-center gap-1.5 font-semibold text-emerald-700 dark:text-emerald-300 [&::-webkit-details-marker]:hidden"><ChevronRight className="h-4 w-4 transition-transform group-open:rotate-90" aria-hidden="true" />{t('opportunities.rules')}</summary>
        <div className="mt-2 space-y-3">
          <dl className="grid gap-3 sm:grid-cols-2">{row(t('opportunities.notFor'), c.notFor)}{row(t('opportunities.places'), c.places)}{row(t('opportunities.how'), c.how)}{row(t('opportunities.contact'), c.contact)}</dl>
          <ul className="space-y-2">{c.rules.map(r => <li key={r.quote}>{r.text}<span className="mt-0.5 block border-l-2 pl-2.5 text-[13px] text-muted-foreground">“{r.quote}”</span></li>)}</ul>
          {g && g.ask.length > 3 && <div><b>{t('opportunities.askAfter')}</b><ul className="mt-0.5 space-y-0.5">{g.ask.slice(3).map(q => <li key={q}>{q}</li>)}</ul></div>}
          {c.unopened.length > 0 && <p className="text-orange-800 dark:text-orange-300">{t('opportunities.unopened')} {c.unopened.map((u, i) => <a key={u} href={u} target="_blank" rel="noreferrer" className="mr-2 underline underline-offset-2">{t('opportunities.file', { n: i + 1 })}</a>)}</p>}
        </div>
      </details>

      <footer className="mt-4 flex flex-wrap items-center gap-2 border-t pt-3">
        {c.decision
          ? <><span className="text-[13.5px]" data-testid="opportunity-decision">{t(c.decision.is === 'going' ? 'opportunities.isGoing' : 'opportunities.isAside')}{c.decision.by && <span className="text-muted-foreground"> · {c.decision.by}</span>}</span><button type="button" onClick={() => onDecide(c.id, null)} className={`${small} hover:bg-muted/60`} data-testid="opportunity-undo"><RotateCcw className="h-3.5 w-3.5" />{t('opportunities.undo')}</button></>
          : <><button type="button" onClick={() => onDecide(c.id, 'going')} className={`${small} border text-emerald-800 hover:bg-muted/60 dark:text-emerald-300`} data-testid="opportunity-going"><Check className="h-4 w-4" />{t('opportunities.going')}</button><button type="button" onClick={() => onDecide(c.id, 'aside')} className={`${small} text-muted-foreground hover:bg-muted/60`} data-testid="opportunity-aside"><X className="h-4 w-4" />{t('opportunities.aside')}</button></>}
      </footer>
    </article>
  );
}

export function Opportunities({ slug, lang, shown }: { slug: string; lang: Lang; shown: boolean }) {
  const { t } = useTranslation();
  const [data, setData] = useState<View | null>(null), [failed, setFailed] = useState(false), [note, setNote] = useState<string | null>(null);
  const turn = useRef(0);
  const load = useCallback(async () => {
    const mine = ++turn.current;
    const r = await fetch(`/api/cohort/${slug}/opportunities?lang=${lang}`, { credentials: 'include' }).catch(() => null), d = r?.ok ? await r.json().catch(() => null) as View | null : null;
    if (mine !== turn.current) return;
    setFailed(!d); if (d) setData(d);
  }, [slug, lang]);
  useEffect(() => { if (shown) void load(); }, [shown, load]);
  useEffect(() => { if (!shown || !data?.running) return; const h = setTimeout(() => void load(), 6000); return () => clearTimeout(h); }, [data, shown, load]);
  const start = async () => {
    setNote(null);
    const r = await fetch(`/api/cohort/${slug}/opportunities/look`, { method: 'POST', credentials: 'include' }).catch(() => null);
    if (r?.ok) setData(d => d && { ...d, running: true, failed: false }); else setNote(t(r?.status === 429 ? 'opportunities.lookedToday' : 'opportunities.notStarted'));
    if (r?.ok) void load();
  };
  const decide = async (id: string, is: 'going' | 'aside' | null) => {
    setNote(null);
    const r = await fetch(`/api/cohort/${slug}/opportunities/${id}/decision`, { method: 'PUT', credentials: 'include', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ is }) }).catch(() => null);
    if (!r?.ok) setNote(t('opportunities.notSaved'));
    await load();
  };
  if (!data) return failed ? <p className="rounded-xl border bg-card p-5 text-[14px]" role="alert">{t('opportunities.loadFailed')} <button type="button" onClick={() => void load()} className="font-semibold text-emerald-700 underline underline-offset-2">{t('projectsHome.retry')}</button></p> : <div className="h-[260px] animate-pulse rounded-xl border bg-card/60" aria-busy="true" />;
  const cards = (list: OpportunityCard[]) => list.map(c => <Card key={c.id} c={c} onDecide={decide} />);
  const busy = data.running && <p className="flex items-center gap-2.5 rounded-xl border bg-card p-4 text-[14.5px]" role="status" data-testid="opportunities-running"><Loader2 className="h-4 w-4 shrink-0 animate-spin" />{t('opportunities.running')}</p>;
  const oops = !data.running && data.failed && <p className="rounded-xl border bg-card p-4 text-[14.5px]" role="alert" data-testid="opportunities-failed">{t(data.at ? 'opportunities.failedOld' : 'opportunities.failed')}</p>;
  const told = note && <p className="text-[14px] text-orange-800 dark:text-orange-300" role="alert">{note}</p>;
  if (!data.at) return (
    <div className="space-y-4">
      {busy || <div className="rounded-xl border bg-card p-5 sm:p-6" data-testid="opportunities-empty">
        <ul className="space-y-2.5 text-[14.5px]">{([[Search, 'step1'], [Users, 'step2'], [Check, 'step3']] as const).map(([Icon, k]) => <li key={k} className="flex items-start gap-2.5"><Icon className="mt-0.5 h-[18px] w-[18px] shrink-0 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />{t(`opportunities.${k}`)}</li>)}</ul>
        {data.can ? <button type="button" onClick={() => void start()} className={`mt-5 ${primary}`} data-testid="opportunities-start"><Search className="h-4 w-4" />{t('opportunities.start')}</button> : <p className="mt-4 text-[14px] text-muted-foreground">{t('opportunities.cannot')}</p>}
      </div>}
      {oops}{told}
    </div>
  );
  const open = data.now.length + data.more.length;
  return (
    <div className="space-y-4">
      {busy}{oops}{told}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-[17px] font-semibold" data-testid="opportunities-headline">{open ? t('opportunities.found', { count: open }) : t('opportunities.nothing')}</h3>
        <p className="text-[13px] text-muted-foreground">{t('opportunities.lookedOn', { date: dayText(data.at.slice(0, 10), lang), count: data.pages })}{data.can && !data.running && <button type="button" onClick={() => void start()} className="block min-h-9 font-semibold sm:ml-2 sm:inline sm:min-h-8 text-emerald-700 underline underline-offset-2 dark:text-emerald-300" data-testid="opportunities-again">{t('opportunities.again')}</button>}</p>
      </div>
      {cards(data.now)}
      <div className="overflow-hidden rounded-xl border bg-card/60">
        <Fold title={t('opportunities.more')} count={data.more.length} testId="opportunities-more">{cards(data.more)}</Fold>
        <Fold title={t('opportunities.doors')} count={data.doors.length} testId="opportunities-doors">{cards(data.doors)}</Fold>
        <Fold title={t('opportunities.later')} count={data.later.length} testId="opportunities-later">{cards(data.later.filter(c => c.shelf !== 'closed'))}<ul className="space-y-2.5 text-[14px]">{data.later.filter(c => c.shelf === 'closed').map(c => <li key={c.id}><a href={c.url} target="_blank" rel="noreferrer" className="font-semibold underline underline-offset-2">{c.title}</a><span className="block text-muted-foreground">{c.funder} · {c.when}{c.amount && <> · {c.amount}</>}</span>{c.again && <span className="block">{t('opportunities.againRound')} {c.again}</span>}<span className="block">{c.groups.map(g => g.orgName).join(', ')}</span></li>)}</ul></Fold>
        <Fold title={t('opportunities.asideTitle')} count={data.aside.length} testId="opportunities-aside">{cards(data.aside)}</Fold>
        <Fold title={t('opportunities.no')} count={data.no.length} testId="opportunities-no"><ul className="space-y-2.5 text-[14px]">{data.no.map(x => <li key={x.id}><a href={x.url} target="_blank" rel="noreferrer" className="font-semibold underline underline-offset-2">{x.title}</a><span className="block text-muted-foreground">{x.why}</span></li>)}</ul></Fold>
        <Fold title={t('opportunities.unread')} count={data.unread.length} testId="opportunities-unread"><p className="text-[14px]">{t('opportunities.unreadText')}</p><ul className="space-y-1.5 text-[14px]">{data.unread.map(x => <li key={x.url}><a href={x.url} target="_blank" rel="noreferrer" className="underline underline-offset-2">{x.title || x.url}</a></li>)}</ul></Fold>
      </div>
    </div>
  );
}
