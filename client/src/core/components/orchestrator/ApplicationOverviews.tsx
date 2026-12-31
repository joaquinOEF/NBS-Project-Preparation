// The applications at a glance (shared/call-overview.ts, docs/call-files.md → "The overview").
//
// On the Projects page, under the files, once one has been read: every project
// of an application on one card, where the files disagree, and each project's
// own sheet one click away. Nothing has to be answered first, nothing here says
// what to do next, and all of it downloads.

import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, Download, FileText } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { amountRange, fileWords, hazardWords, type CallOverview, type OverviewProject } from '@shared/call-overview';
import type { CallDetail, Lang } from '@shared/call-projects';
import { Passage } from './CallFiles';

const useT = () => { const { t, i18n } = useTranslation(); return { t, lang: (i18n.language?.startsWith('en') ? 'en' : 'pt') as Lang }; };
const one = (n: number, lang: Lang) => amountRange({ low: n, high: n }, lang);
const monthsOf = (p: OverviewProject) => Array.from(new Set((p.details ?? []).filter(d => d.kind === 'prazo' && d.number != null).map(d => d.number!)));
const btn = 'inline-flex h-8 items-center gap-1.5 rounded-md border border-input bg-background px-2.5 text-[12.5px] font-medium transition-colors hover:bg-muted';
/** Opens a project's review in the application list below, which owns that dialog. */
const review = (callId: string, key: string | null) => window.dispatchEvent(new CustomEvent('call-review', { detail: { callId, key } }));

function LandWord({ p }: { p: OverviewProject }) {
  const { t } = useT();
  return p.land?.documented ? <span className="text-emerald-700 dark:text-emerald-300">{t('applications.landShown')}</span>
    : <span className="text-amber-800 dark:text-amber-300">{p.land ? t('applications.landNotShown') : t('applications.landUnsaid')}</span>;
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return <div className="mb-6 break-inside-avoid"><h5 className="mb-1.5 text-[13.5px] font-semibold">{title}</h5>{children}</div>;
}

/** What the files write about one kind of thing, each line with its passage. */
function Details({ p, kind, title }: { p: OverviewProject; kind: CallDetail['kind']; title: string }) {
  const rows = (p.details ?? []).filter(d => d.kind === kind);
  if (!rows.length) return null;
  return <Section title={title}><ul className="space-y-1.5 text-[13px]">{rows.map(d => <li key={d.text} className="border-b border-foreground/5 pb-1.5 last:border-0">{d.text}<Passage quiet source={d.source} /></li>)}</ul></Section>;
}

function ProjectSheet({ slug, callId, o, p, onBack, onGo }: { slug: string; callId: string; o: CallOverview; p: OverviewProject; onBack: () => void; onGo: (key: string) => void }) {
  const { t, lang } = useT();
  const at = fileWords(o.files, lang), n = o.projects.indexOf(p), next = o.projects[(n + 1) % o.projects.length];
  const nature = p.parts.filter(x => x.nature), other = p.parts.filter(x => !x.nature && x.amount != null), rest = p.parts.length - nature.length - other.length;
  const part = (x: OverviewProject['parts'][number], i: number) => (
    <li key={i} className="flex items-baseline justify-between gap-3 border-b border-foreground/5 pb-1.5 last:border-0">
      <span>{x.name}{x.size && <span className="text-muted-foreground"> · {x.size}</span>}<Passage quiet source={x.source} /></span>
      <span className="shrink-0 tabular-nums">{x.amount != null ? one(x.amount, lang) : ''}</span>
    </li>
  );
  const months = monthsOf(p);
  return (
    <div data-testid="app-project">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button type="button" onClick={onBack} className="inline-flex items-center gap-1 text-[13px] font-medium underline-offset-2 hover:underline" data-testid="app-project-back"><ArrowLeft className="h-3.5 w-3.5" />{t('applications.all', { call: o.label })}</button>
        <span className="flex items-center gap-2">
          <a className={btn} href={`/api/cohort/${slug}/call-files/${callId}/overview/print?project=${encodeURIComponent(p.key)}&lang=${lang}`} target="_blank" rel="noreferrer" data-testid="app-project-print"><FileText className="h-3.5 w-3.5" />PDF</a>
          {o.projects.length > 1 && <button type="button" onClick={() => onGo(next.key)} className={btn} data-testid="app-project-next">{t('applications.nextProject')}</button>}
        </span>
      </div>
      <h4 className="mt-3 text-[18px] font-semibold leading-snug" data-testid="app-project-title">{p.title}</h4>
      <p className="text-[13px] text-muted-foreground">{[p.organisation, p.place?.value].filter(Boolean).join(' · ')}{p.likely && <> · {t('applications.likely', { org: p.likely })}</>}</p>
      {p.summary && <p className="mt-2 max-w-[75ch] text-[14.5px] leading-relaxed">{p.summary}</p>}
      <dl className="mt-3 flex flex-wrap gap-x-8 gap-y-2 text-[13px]">
        <div><dt className="text-[11.5px] text-muted-foreground">{t('applications.asks')}</dt><dd className="text-[16px] font-semibold tabular-nums">{amountRange(p.asked, lang)}</dd></div>
        {months.length > 0 && <div><dt className="text-[11.5px] text-muted-foreground">{t('applications.months')}</dt><dd className="text-[16px] font-semibold tabular-nums">{months.join(t('applications.or'))}</dd></div>}
        <div><dt className="text-[11.5px] text-muted-foreground">{t('applications.landDoc')}</dt><dd className="text-[14px] font-medium"><LandWord p={p} /></dd></div>
      </dl>

      {p.points.length > 0 && (
        <div className="mt-4 rounded-lg bg-amber-50 px-4 py-3 dark:bg-amber-950/30" data-testid="app-project-points">
          <h5 className="mb-1.5 text-[13.5px] font-semibold">{t('applications.points')}</h5>
          <ul className="space-y-1.5 text-[13px]">{p.points.map(q => <li key={q.text} className="max-w-[85ch]">{q.text}<Passage quiet source={q.source} /></li>)}</ul>
        </div>
      )}
      {p.replies.length > 0 && <div className="mt-3 text-[13px]"><b>{t('callFiles.answered')}</b><ul className="mt-1 space-y-1">{p.replies.map(r => <li key={r.point}>{r.point} <b>{r.answer}</b></li>)}</ul></div>}

      <div className="mt-5 gap-x-10 lg:columns-2">
        <Details p={p} kind="entrega" title={t('applications.delivers')} />
        <Details p={p} kind="etapa" title={t('applications.steps')} />
        <Details p={p} kind="pessoas" title={t('applications.people')} />
        {p.details == null && <p className="text-[13px] text-muted-foreground" data-testid="app-no-details">{t('applications.noDetails')}</p>}
        {nature.length > 0 && <Section title={t('applications.nature')}><ul className="space-y-1.5 text-[13px]">{nature.map(part)}</ul></Section>}
        {other.length > 0 && (
          <Section title={t('applications.otherParts')}>
            <ul className="space-y-1.5 text-[13px]">{other.slice(0, 6).map(part)}</ul>
            {other.length > 6 && <details className="mt-1.5 text-[13px]"><summary className="cursor-pointer text-primary">{t('applications.more', { count: other.length - 6 })}</summary><ul className="mt-1.5 space-y-1.5">{other.slice(6).map(part)}</ul></details>}
          </Section>
        )}
        {p.money.length > 0 && (
          <Section title={t('applications.moneyByFile')}>
            <ul className="space-y-1.5 text-[13px]">{p.money.map((m, i) => (
              <li key={i} className="border-b border-foreground/5 pb-1.5 last:border-0"><b className="tabular-nums">{one(m.amount, lang)}</b> {at.in(m.filename)}{m.how === 'summed' && <span className="text-muted-foreground">, {t('applications.summed', { n: m.lines, name: m.name })}</span>}<Passage quiet source={m.source} /></li>
            ))}</ul>
            {rest > 0 && <p className="mt-1.5 text-[12px] text-muted-foreground">{t('applications.unpriced', { count: rest })}</p>}
          </Section>
        )}
        {p.land && <Section title={t('applications.land')}><p className="text-[13px]">{p.land.value}<Passage quiet source={p.land.source} /></p></Section>}
        {p.platform && (
          <Section title={t('applications.platform')}>
            <ul className="space-y-1.5 text-[13px]" data-testid="app-project-platform">
              <li>{p.platform.solution ? <>{t('applications.proposal')}: <b>{p.platform.solution}</b>{p.platform.budget && <>, {amountRange(p.platform.budget, lang)} ({t('applications.estimate')})</>}</> : t('applications.noProposal')}</li>
              {p.platform.hazards.length > 0 && <li>{t('applications.risk')}: {p.platform.hazards.map(h => `${hazardWords(h, lang)} (${h.source})`).join(' · ')}</li>}
              {p.platform.said.map(s => <li key={s.label}>{s.label}: {s.text}</li>)}
            </ul>
          </Section>
        )}
        {(p.platform?.plans.length ?? 0) > 0 && <Section title={t('applications.plans')}><ul className="space-y-1.5 text-[13px]">{p.platform!.plans.map(x => <li key={x.title}><b>{x.title}.</b> {x.connection}</li>)}</ul></Section>}
      </div>
      <p className="border-t pt-3 text-[12.5px] text-muted-foreground">
        {p.state === 'in' ? t('applications.confirmedOne') : t('applications.confirmOne')}{' '}
        <button type="button" onClick={() => review(callId, p.reviewKey)} className="text-foreground underline underline-offset-2" data-testid="app-project-review">{p.state === 'in' ? t('callFiles.review') : t('callFiles.check')}</button>
      </p>
    </div>
  );
}

function OverviewCard({ slug, callId, o }: { slug: string; callId: string; o: CallOverview }) {
  const { t, lang } = useT();
  const [openKey, setOpenKey] = useState<string | null>(null);
  const top = useRef<HTMLElement>(null);
  const go = (key: string | null) => { setOpenKey(key); requestAnimationFrame(() => top.current?.scrollIntoView({ block: 'start' })); };
  const open = o.projects.find(p => p.key === openKey);
  const at = fileWords(o.files, lang);
  // A second amount per project is a column only when some file has one.
  const compared = o.files.filter(f => o.projects.some(p => p.notIn.includes(f) || p.money.some(m => m.filename === f && m.how === 'summed')));
  const confirmed = o.projects.filter(p => p.state === 'in').length;
  const th = 'hidden px-2 py-1.5 text-right font-medium md:table-cell', td = 'hidden px-2 py-2.5 text-right tabular-nums md:table-cell';
  const base = `/api/cohort/${slug}/call-files/${callId}/overview`;
  return (
    <section ref={top} className="mb-6 scroll-mt-4 rounded-xl border bg-card p-4 sm:p-5" data-testid="app-overview">
      {open ? <ProjectSheet slug={slug} callId={callId} o={o} p={open} onBack={() => go(null)} onGo={go} /> : (
        <>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="text-[16px] font-semibold">{o.label}</h3>
              <p className="mt-0.5 max-w-[60ch] text-[16px] leading-snug" data-testid="app-lead">
                <b>{t('applications.lead', { count: o.projects.length })}</b>{o.asked && <>, {t('applications.leadAsks', { amount: amountRange(o.asked, lang) })}</>}. {o.promised && <>{t('applications.promised', { n: o.promised.count })}<Passage quiet source={o.promised.source} /></>}
              </p>
            </div>
            <span className="flex flex-wrap items-center gap-2">
              <a className={btn} href={`${base}.xlsx?lang=${lang}`} data-testid="app-xlsx"><Download className="h-3.5 w-3.5" />{t('applications.spreadsheet')}</a>
              <a className={btn} href={`${base}/print?lang=${lang}`} target="_blank" rel="noreferrer" data-testid="app-print"><FileText className="h-3.5 w-3.5" />PDF</a>
            </span>
          </div>

          {o.findings.length > 0 && (
            <div className="mt-4 rounded-lg bg-amber-50 px-4 py-3 dark:bg-amber-950/30" data-testid="app-findings">
              <h4 className="mb-1 text-[13.5px] font-semibold">{t('applications.findings')}</h4>
              <ul className="divide-y divide-amber-900/10 text-[13.5px] dark:divide-amber-100/10">{o.findings.map(f => <li key={f.text} className="max-w-[95ch] py-1.5" data-testid={`app-finding-${f.id}`}>{f.text}</li>)}</ul>
            </div>
          )}

          <table className="mt-4 w-full border-collapse text-[13px]">
            <thead><tr className="border-b text-[11.5px] text-muted-foreground">
              <th className="py-1.5 pr-2 text-left font-medium">{t('applications.project')}</th>
              <th className="px-2 py-1.5 text-right font-medium">{t('applications.asks')}</th>
              {compared.map(f => <th key={f} className={th}>{cap(at.in(f))}</th>)}
              <th className={th}>{t('applications.months')}</th>
              <th className={th.replace('text-right', 'text-left')}>{t('applications.landDoc')}</th>
              <th className={th}>{t('applications.points')}</th>
            </tr></thead>
            <tbody>{o.projects.map(p => (
              <tr key={p.key} className="border-b border-foreground/5 align-top" data-testid="app-row">
                <td className="py-2.5 pr-2">
                  <button type="button" onClick={() => go(p.key)} className="text-left font-semibold underline-offset-2 hover:underline" data-testid="app-row-open">{p.title}</button>
                  <div className="text-[12px] text-muted-foreground">{p.organisation}{p.likely && <> · {t('applications.likely', { org: p.likely })}</>}</div>
                  <div className="mt-0.5 text-[12px] md:hidden"><LandWord p={p} /> · {t('applications.pointsN', { count: p.points.length })}</div>
                </td>
                <td className="px-2 py-2.5 text-right tabular-nums">{p.asked && p.asked.low !== p.asked.high ? <>{one(p.asked.low, lang)}<br />{one(p.asked.high, lang)}</> : amountRange(p.asked, lang)}</td>
                {compared.map(f => {
                  const m = p.money.find(x => x.filename === f && x.how === 'summed') ?? p.money.find(x => x.filename === f);
                  const apart = m && p.asked && (m.amount < p.asked.low * 0.98 || m.amount > p.asked.high * 1.02);
                  return <td key={f} className={`${td} ${apart || p.notIn.includes(f) ? 'font-semibold text-amber-800 dark:text-amber-300' : ''}`}>{m ? one(m.amount, lang) : p.notIn.includes(f) ? t('applications.notThere') : '—'}</td>;
                })}
                <td className={td}>{monthsOf(p).join(t('applications.or')) || '—'}</td>
                <td className={td.replace('text-right', 'text-left')}><LandWord p={p} /></td>
                <td className={td}>{p.points.length || '—'}</td>
              </tr>
            ))}</tbody>
          </table>
          <p className="mt-2 text-[12.5px] text-muted-foreground" data-testid="app-confirmed">
            {t('applications.requested')} {confirmed === o.projects.length ? t('applications.allConfirmed') : t('applications.confirmedN', { n: confirmed, total: o.projects.length })}{' '}
            {confirmed < o.projects.length && <button type="button" onClick={() => review(callId, null)} className="text-foreground underline underline-offset-2" data-testid="app-review">{t('callFiles.check')}</button>}
            {!o.detailed && <span className="block" data-testid="app-not-detailed">{t('applications.noDetails')}</span>}
          </p>

          {(o.requirements.length > 0 || o.others.length > 0) && (
            <div className="mt-5 grid gap-x-10 gap-y-5 lg:grid-cols-2">
              {o.requirements.length > 0 && <Section title={t('applications.requirements')}><ul className="space-y-1.5 text-[13px]" data-testid="app-requirements">{o.requirements.map(r => <li key={r.text}>{r.text}<Passage quiet source={r.source} /></li>)}</ul></Section>}
              {o.others.length > 0 && <Section title={t('applications.others')}><ul className="space-y-1.5 text-[13px]" data-testid="app-others">{o.others.map(x => (
                <li key={x.memberId} className="flex justify-between gap-3"><span><b className="font-medium">{x.orgName}</b> <span className="text-muted-foreground">{[x.bairro, x.solution ?? t('applications.noProposalShort')].filter(Boolean).join(' · ')}</span></span>{x.budget && <span className="shrink-0 tabular-nums">{amountRange(x.budget, lang)}</span>}</li>
              ))}</ul></Section>}
            </div>
          )}
        </>
      )}
    </section>
  );
}
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** From the second application on: who is in which, and for how much. */
function Compare({ all }: { all: Array<{ id: string; o: CallOverview }> }) {
  const { t, lang } = useT();
  const names = Array.from(new Set(all.flatMap(x => x.o.projects.map(p => p.organisation)))).sort((a, b) => a.localeCompare(b));
  return (
    <section className="mb-6 rounded-xl border bg-card p-4 sm:p-5" data-testid="app-compare">
      <h3 className="text-[16px] font-semibold">{t('applications.compare')}</h3>
      <div className="mt-2 overflow-x-auto"><table className="w-full border-collapse text-[13px]">
        <thead><tr className="border-b text-[11.5px] text-muted-foreground"><th className="py-1.5 pr-2 text-left font-medium">{t('callFiles.organisation')}</th>{all.map(x => <th key={x.id} className="px-2 py-1.5 text-right font-medium">{x.o.label}</th>)}</tr></thead>
        <tbody>
          {names.map(name => <tr key={name} className="border-b border-foreground/5"><td className="py-2 pr-2">{name}</td>{all.map(x => { const ps = x.o.projects.filter(p => p.organisation === name); return <td key={x.id} className="px-2 py-2 text-right tabular-nums">{ps.length ? ps.map(p => <div key={p.key}>{amountRange(p.asked, lang)}</div>) : '—'}</td>; })}</tr>)}
          <tr className="font-semibold"><td className="py-2 pr-2">{t('applications.askedInAll')}</td>{all.map(x => <td key={x.id} className="px-2 py-2 text-right tabular-nums">{amountRange(x.o.asked, lang)}</td>)}</tr>
        </tbody>
      </table></div>
      <p className="mt-1.5 text-[12px] text-muted-foreground">{t('applications.compareNote')}</p>
    </section>
  );
}

export function ApplicationOverviews({ slug, onCount }: { slug: string; onCount?: (read: Array<{ id: string; label: string; projects: number }>) => void }) {
  const { lang } = useT();
  const [all, setAll] = useState<Array<{ id: string; o: CallOverview }>>([]);
  const turn = useRef(0), count = useRef(onCount); count.current = onCount;
  const load = useCallback(async () => {
    const mine = ++turn.current; // only the latest answer is shown, whatever order they arrive in
    const r = await fetch(`/api/cohort/${slug}/call-files`, { credentials: 'include' }).catch(() => null);
    if (!r?.ok) return;
    const calls: Array<{ id: string; label: string; projects: number; files: unknown[] }> = (await r.json()).calls;
    if (mine !== turn.current) return;
    count.current?.(calls.filter(c => c.projects > 0).map(c => ({ id: c.id, label: c.label, projects: c.projects })));
    const got = await Promise.all(calls.filter(c => c.projects > 0).map(async c => {
      const x = await fetch(`/api/cohort/${slug}/call-files/${c.id}/overview?lang=${lang}`, { credentials: 'include' }).catch(() => null);
      return x?.ok ? { id: c.id, o: (await x.json()).overview as CallOverview } : null;
    }));
    if (mine !== turn.current) return;
    setAll(got.filter((x): x is { id: string; o: CallOverview } => !!x));
  }, [slug, lang]);
  useEffect(() => {
    void load();
    const on = () => void load();
    window.addEventListener('call-files-changed', on); window.addEventListener('call-files-read', on);
    return () => { window.removeEventListener('call-files-changed', on); window.removeEventListener('call-files-read', on); };
  }, [load]);
  if (!all.length) return null;
  return <>{all.length > 1 && <Compare all={all} />}{all.map(x => <OverviewCard key={x.id} slug={slug} callId={x.id} o={x.o} />)}</>;
}
