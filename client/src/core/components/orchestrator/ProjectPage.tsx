// One project, on one page: what it is, the page that goes back to the group,
// the text for whoever may pay. docs/projects.md → "The Projects page".
import { useEffect, useRef, useState, type ReactNode } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { AlertTriangle, ArrowLeft, Check, ChevronRight, CloudRain, Copy, Download, Eye, HandCoins, Heart, MapPin, MessageCircle, Mic, Pencil, Printer, Users } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import {
  askedText, doubts, draftFor, draftText, gapCount, goodToKnow, inDanger, mapDiffers, mayShare, messageFor, money, moneyFacts, needLine, nextStep, openQuestions, placeText, questionText, sameWork, sectorText, sizeText, solutionBy, toAsk, toldUs, NOTABLE,
  type Lang, type MoneyFacts, type NotedAnswer, type OrgFacts, type ProjectGroup, type QuestionId, type Seg, canNote, found, nearText, told, alsoTheirs, heldBack } from '@shared/project-view';
import { SGB_SUSC_URL, SGB_SUSC_TILE_STYLE } from '@shared/sgb-susceptibility';
import { BASEMAPS } from '@/core/lib/basemaps';
import { NEED_ICON, orgsOf, type ProjectPages } from './ProjectsHome';

export type ProjectTab = 'overview' | 'group' | 'funder';
const TABS: Array<{ id: ProjectTab; icon: typeof Eye }> = [{ id: 'overview', icon: Eye }, { id: 'group', icon: Users }, { id: 'funder', icon: HandCoins }];
export const primary = 'inline-flex min-h-10 items-center justify-center gap-2 rounded-md bg-emerald-700 px-4 text-[14px] font-semibold text-white hover:bg-emerald-800 disabled:opacity-50';
export const outline = 'inline-flex min-h-10 items-center justify-center gap-2 rounded-md border bg-card px-4 text-[14px] font-semibold text-emerald-800 hover:bg-muted/60 dark:text-emerald-300';

/** Copies, and says so where the finger is. */
export function CopyButton({ text, label, className, testId, onCopied }: { text: string; label: string; className: string; testId: string; onCopied?: () => void }) {
  const { t } = useTranslation();
  const [state, setState] = useState<'idle' | 'done' | 'failed'>('idle');
  useEffect(() => { if (state === 'idle') return; const h = setTimeout(() => setState('idle'), 2500); return () => clearTimeout(h); }, [state]);
  const copy = async () => { try { await navigator.clipboard.writeText(text); setState('done'); onCopied?.(); } catch { setState('failed'); } };
  return <button type="button" onClick={copy} className={className} data-testid={testId} aria-live="polite">{state === 'done' ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}{state === 'done' ? t('projectPage.copied') : state === 'failed' ? t('projectPage.copyFailed') : label}</button>;
}

/** The project's places over the official flood map, with the risk areas the survey drew beside them. */
function PlaceMap({ orgs }: { orgs: OrgFacts[] }) {
  const el = useRef<HTMLDivElement | null>(null);
  const placed = orgs.filter(o => o.lat != null && o.lng != null);
  const key = placed.map(o => `${o.memberId}:${o.lat},${o.lng}`).join('|');
  useEffect(() => {
    if (!el.current || !placed.length) return;
    const m = L.map(el.current, { zoomControl: true, scrollWheelZoom: false });
    // The view first: Leaflet cannot draw a shape on a map that has none.
    m.fitBounds(L.latLngBounds(placed.map(o => [o.lat!, o.lng!] as [number, number])), { padding: [60, 60], maxZoom: 15 });
    const tile = (url: string, opts: L.TileLayerOptions = {}) => L.tileLayer(url, { maxZoom: 18, maxNativeZoom: BASEMAPS.light.maxNativeZoom, ...opts }).addTo(m);
    tile(BASEMAPS.light.url, { attribution: BASEMAPS.light.attribution });
    tile(SGB_SUSC_URL('sgb_flood_susc'), { opacity: 0.45, attribution: 'SGB/CPRM' });
    tile(BASEMAPS.light.labelsUrl!);
    for (const s of placed.flatMap(o => o.sectors)) L.geoJSON(s.geometry as any, { style: { color: '#B4532A', weight: 2.5, fillColor: '#C4572E', fillOpacity: 0.2 } }).addTo(m);
    // Numbers on the map, names under it: names on the map covered each other on a phone.
    // Two places a few streets apart: the later pin leans right, so both numbers can be read.
    const at = placed.map(o => m.latLngToContainerPoint([o.lat!, o.lng!]));
    placed.forEach((o, i) => L.marker([o.lat!, o.lng!], { title: o.orgName, alt: o.orgName, icon: L.divIcon({ className: '', iconSize: [28, 28], iconAnchor: [at.slice(0, i).some(q => q.distanceTo(at[i]) < 24) ? -6 : 14, 14], html: `<span style="display:flex;width:28px;height:28px;align-items:center;justify-content:center;border-radius:50%;border:3px solid #fff;background:#C4572E;color:#fff;font:700 13px system-ui;box-shadow:0 1px 4px #0006">${placed.length > 1 ? i + 1 : ''}</span>` }) }).addTo(m));
    const seen = new ResizeObserver(() => m.invalidateSize()); seen.observe(el.current);
    return () => { seen.disconnect(); m.remove(); };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  const { t } = useTranslation();
  if (!placed.length) return <div className="flex h-[240px] flex-col items-center justify-center gap-2 rounded-xl border border-dashed bg-card/60 text-[14px] text-muted-foreground" data-testid="project-map-none"><MapPin className="h-6 w-6" />{t('projectPage.noPlace')}</div>;
  const sectors = placed.some(o => o.sectors.length);
  const flood = SGB_SUSC_TILE_STYLE.sgb_flood_susc.classes;
  return (
    <figure data-testid="project-map">
      <div ref={el} className="relative z-0 w-full overflow-hidden rounded-xl border" style={{ height: 'clamp(280px, 38vw, 400px)' }} />
      {placed.length > 1 && <ol className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[13px]" data-testid="project-map-names">{placed.map((o, i) => <li key={o.memberId} className="inline-flex items-center gap-1.5"><span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#C4572E] text-[11px] font-bold text-white">{i + 1}</span>{o.orgName}</li>)}</ol>}
      <figcaption className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[12.5px]">
        <span className="inline-flex items-center gap-1.5"><span className="flex">{flood.map(c => <i key={c.classe} className="h-2.5 w-4 first:rounded-l last:rounded-r" style={{ background: c.color, opacity: 0.6 }} />)}</span>{t('projectPage.legendFlood')}</span>
        {sectors && <span className="inline-flex items-center gap-1.5"><i className="h-2.5 w-4 rounded border-2 border-[#B4532A] bg-[#C4572E]/20" />{t('projectPage.legendSector')}</span>}
        <span className="text-muted-foreground">{t('projectPage.legendSource')}</span>
      </figcaption>
      {placed.length < orgs.length && <p className="mt-1 text-[12.5px] text-muted-foreground">{t('projectPage.notPlaced', { names: orgs.filter(o => o.lat == null).map(o => o.orgName).join(', ') })}</p>}
    </figure>
  );
}

function Pillar({ icon: Icon, tone, title, children, testId }: { icon: typeof Heart; tone: string; title: string; children: ReactNode; testId: string }) {
  return (
    <section className="flex gap-3.5" data-testid={testId}>
      <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${tone}`}><Icon className="h-5 w-5" aria-hidden="true" /></span>
      <div className="min-w-0 flex-1 space-y-2 text-[14.5px] leading-relaxed"><h3 className="text-[16.5px] font-semibold leading-10">{title}</h3>{children}</div>
    </section>
  );
}
const Source = ({ children }: { children: ReactNode }) => <span className="block text-[12.5px] text-muted-foreground">{children}</span>;
/** The first two, and the rest one click away: a project of five organisations is still one screen. */
function Few({ items, more }: { items: ReactNode[]; more: (n: number) => string }) {
  const [open, setOpen] = useState(false);
  return <>{(open ? items : items.slice(0, 2)).map((x, i) => <div key={i}>{x}</div>)}{!open && items.length > 2 && <button type="button" onClick={() => setOpen(true)} className="min-h-10 text-[13.5px] font-semibold text-emerald-700 hover:underline dark:text-emerald-300">{more(items.length - 2)}</button>}</>;
}

/** Before any next step: a danger to people, and what the groups are waiting for from the coordination. */
function First({ orgs }: { orgs: OrgFacts[] }) {
  const { t } = useTranslation();
  const urgent = orgs.filter(o => o.urgent), waiting = orgs.filter(o => o.awaiting && !mayShare(o));
  return <>
    {urgent.map(o => <p key={o.memberId} className="mt-4 flex items-start gap-2.5 rounded-xl border border-orange-300 bg-orange-50 px-4 py-3 text-[14px] dark:border-orange-900 dark:bg-orange-950/30" data-testid="project-urgent"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-orange-700" aria-hidden="true" /><span><b>{t('projectPage.urgent')}{orgs.length > 1 ? `, ${o.orgName}` : ''}.</b> {o.urgent!.text}{o.urgent!.file ? ` (${o.urgent!.file})` : ''} {t('projectPage.urgentAsk')}</span></p>)}
    {waiting.length > 0 && <div className="mt-4 rounded-xl border bg-card px-4 py-3 text-[14px]" data-testid="project-awaiting"><h3 className="font-semibold">{t('projectPage.awaiting')}</h3>{waiting.map(o => <p key={o.memberId} className="mt-1">{orgs.length > 1 && <b>{o.orgName}. </b>}{o.awaiting!.text}</p>)}</div>}
  </>;
}
function Overview({ p, orgs, lang, net, slug, onOrg, onTab, onSaved, onForm }: Props & { onTab: (t: ProjectTab) => void }) {
  const { t } = useTranslation();
  const m = moneyFacts(p, orgs), step = nextStep(orgs, !!p.joint), need = needLine(orgs, lang);
  const apart = orgs.flatMap(o => mapDiffers(o, lang)), know = orgs.map(o => ({ o, items: goodToKnow(o, lang) })).filter(k => k.items.length);
  const notes = orgs.flatMap(o => (Object.entries(o.noted) as Array<[QuestionId, NotedAnswer]>).map(([q, a]) => ({ o, q, a })));
  const many = orgs.length > 1;
  const more = (n: number) => t('projectPage.moreOrgs', { count: n });
  const wants = orgs.map(o => (
    <div key={o.memberId}>
      {many && <p className="text-[13px] font-semibold text-muted-foreground">{o.orgName}</p>}
      {!p.joint && o.solution && <p><b>{o.solution.label}</b>{sizeText(o, lang) ? `, ${sizeText(o, lang)}` : ''}<Source>{(x => x.charAt(0).toUpperCase() + x.slice(1))(solutionBy(o, lang))}{o.otherSize ? `. ${t(o.otherSize.band ? 'projectPage.otherSizeLike' : 'projectPage.otherSize', { band: o.otherSize.band ?? '', size: o.otherSize.size, about: o.otherSize.about.toLowerCase() })}` : ''}</Source>{(o.visitSaid || o.liked.length > 0) && <Source>{[o.visitSaid && t('projectPage.visitSaid', { what: o.visitSaid.toLowerCase() }), o.liked.length > 0 && t('projectPage.alsoLiked', { what: o.liked.map(l => l.label.toLowerCase()).join(', ') })].filter(Boolean).join(' ')}</Source>}</p>}
      {!p.joint && o.solution?.wants && <p className="text-[14px]" data-testid="project-wants">{o.solution.wants}{o.solution.kind && <Source>{t('projectPage.kind', { kind: o.solution.kind.toLowerCase() })}</Source>}</p>}
      {o.ownIdea && <p className="text-[14px]" data-testid="project-own-idea">{t('projectPage.ownIdea')} {told(o.ownIdea.text)}</p>}
      {o.words && <blockquote className="mt-1 border-l-2 border-orange-300 pl-3 text-[14px]">{o.words.retold ? o.words.text : `“${o.words.text}”`}<Source>{o.words.retold ? t('projectPage.saidShort') : o.words.asked ? t('projectPage.saidAsked', { q: o.words.asked }) : o.words.street ? t('projectPage.saidStreet', { street: o.words.street }) : t('projectPage.saidPlace')}{o.words.notedByCoordination ? t('projectPage.noted') : ''}</Source></blockquote>}
      {o.wish && <blockquote className="mt-1.5 border-l-2 border-orange-300 pl-3 text-[14px]">{o.wish.retold ? o.wish.text : `“${o.wish.text}”`}<Source>{t('projectPage.saidChange')}{o.wish.street ? `. ${t('projectPage.saidStreet', { street: o.wish.street })}` : ''}{o.wish.notedByCoordination ? t('projectPage.noted') : ''}</Source></blockquote>}
      {!o.words && !o.wish && !o.solution && <p className="text-muted-foreground">{t('projectPage.noWords')}</p>}
    </div>
  ));
  // The same official reading at several places is one line with the names, never the same sentence five times.
  const readings = new Map<string, { /** A mapped risk area comes before an area to check, and both before the wider maps. */ first?: number; text: string; source: string; who: string[] }>();
  for (const o of orgs) {
    for (const s of o.sectors) { const text = sectorText(s, lang); const k = text + o.memberId; readings.set(k, { first: 1, text, source: [s.source, s.when].filter(Boolean).join(', '), who: [o.orgName] }); }
    if (o.near) readings.set(`near${o.memberId}`, { first: 2, text: nearText(o.near, lang), source: `${o.near.source}, ${o.near.when}`, who: [o.orgName] });
    for (const r of (o.official ?? []).filter(x => x.level >= 3)) { const k = r.text + r.source; const e = readings.get(k) ?? { text: r.text, source: r.source, who: [] }; e.who.push(o.orgName); readings.set(k, e); }
  }
  return (
    <div data-testid="project-overview">
      <div className="grid gap-x-9 gap-y-7 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
        <div className="lg:sticky lg:top-4 lg:self-start lg:has-[[data-testid=project-note]]:static">
          <PlaceMap orgs={orgs} />
          <First orgs={orgs} />
          <NextBar p={p} slug={slug} step={step} net={net} lang={lang} onOrg={onOrg} onTab={onTab} onSaved={onSaved} />
        </div>
        <div className="space-y-6">
          <Pillar icon={Heart} tone="bg-orange-100 text-orange-700 dark:bg-orange-950/40 dark:text-orange-300" title={t('projectPage.want')} testId="project-want">
            {p.loose && <p className="rounded-lg bg-amber-50 px-3 py-2 text-[13.5px] dark:bg-amber-950/30" data-testid="project-loose">{t('projectPage.loose')} <button type="button" onClick={onForm} className="font-semibold text-emerald-800 underline underline-offset-2 dark:text-emerald-300">{t('projectPage.looseGo')}</button></p>}
            {p.joint && <p><b>{p.joint.label}</b>: {t('projectPage.together')}</p>}
            <Few items={wants} more={more} />
          </Pillar>
          <Pillar icon={need.hazard ? NEED_ICON[need.hazard] : CloudRain} tone="bg-sky-100 text-sky-700 dark:bg-sky-950/40 dark:text-sky-300" title={t('projectPage.need')} testId="project-need">
            {readings.size > 0
              ? Array.from(readings.values()).sort((a, b) => (a.first ?? 3) - (b.first ?? 3)).map(r => <p key={r.text + r.who.join()}><b>{r.text}</b>{many ? `: ${r.who.length === orgs.length ? t('projectPage.everyPlace') : r.who.join(', ')}` : ''}.<Source>{r.source}</Source></p>)
              : <p>{need.text}.</p>}
            {apart.length > 0 && <details open={apart.length <= 2} className="text-[13.5px]" data-testid="project-apart"><summary className="cursor-pointer py-1.5 font-semibold text-amber-800 dark:text-amber-300">{t('projectPage.apart', { count: apart.length })}</summary>{apart.map(a => <p key={a} className="mt-1.5">{a}</p>)}</details>}
            {know.length > 0 && <details open={!many} className="text-[13.5px]" data-testid="project-know"><summary className="cursor-pointer py-1.5 font-semibold text-amber-800 dark:text-amber-300">{t('projectPage.know')}</summary>{know.map(({ o, items }) => <div key={o.memberId} className="mt-2">{many && <p className="font-semibold text-muted-foreground">{o.orgName}</p>}<ul className="list-disc space-y-1 pl-4">{items.map(x => <li key={x}>{x}</li>)}</ul></div>)}</details>}
          </Pillar>
          <Pillar icon={HandCoins} tone="bg-amber-100 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300" title={t('projectPage.pay')} testId="project-pay">
            {m.estimate
              ? <p>{t(p.joint || !many ? 'projectPage.estimateOne' : 'projectPage.estimate')} <b>{money(m.estimate, lang)}</b>.{m.unpriced.length > 0 && <> {t('projectPage.unpriced', { names: m.unpriced.join(', ') })}</>}</p>
              : <p>{t('projectPage.noPrice')}</p>}
            {many && m.lines.length > 1 && <ul className="space-y-0.5 text-[13.5px]" data-testid="project-lines">{m.lines.map(l => <li key={l.orgName}>{l.orgName}: <b>{money(l.price, lang)}</b>{l.own ? `, ${t('projectPage.theirBudget')}` : ''}</li>)}</ul>}
            {m.own.map(b => <p key={b.orgName} data-testid="project-own-gap">{t('projectPage.ownGap', { org: b.orgName, total: money({ low: b.total, high: b.total }, lang), have: money({ low: b.have, high: b.have }, lang), missing: money({ low: b.missing, high: b.missing }, lang) })}</p>)}
            {m.asked.length > 0 ? <Asked m={m} orgs={orgs} lang={lang} /> : <p className="text-[13.5px] text-muted-foreground">{t('projectPage.notAsked')}</p>}
          </Pillar>
        </div>
      </div>
      <details className="mt-5 rounded-xl border bg-card px-4 py-3 text-[14px]" data-testid="project-more">
        <summary className="cursor-pointer py-1.5 font-semibold">{t('projectPage.more')}</summary>
        <div className="mt-3 max-w-[85ch] space-y-3 pb-1 leading-relaxed">
          {notes.length > 0 && <div data-testid="project-notes"><b>{t('projectPage.notesTitle')}</b><ul className="mt-1 space-y-1.5">{notes.map(({ o, q, a }) => <li key={o.memberId + q} className="flex flex-wrap items-baseline gap-x-2"><span>{o.orgName}, {t(`projectsHome.step.${q}` as 'projectsHome.step.place').toLowerCase()}: <b>{t(`projectPage.answer.${a.answer}` as 'projectPage.answer.yes')}</b>{a.pick && a.pick === o.solution?.id ? `. ${o.solution.label}` : ''}{a.words ? `. “${a.words}”` : ''}</span><button type="button" onClick={async () => { if (await putNote(slug, o.memberId, q, { answer: null })) onSaved(); }} className="text-[13px] text-emerald-800 underline underline-offset-2 dark:text-emerald-300">{t('projectPage.undo')}</button><Source>{[a.who, new Date(a.at).toLocaleDateString(lang === 'pt' ? 'pt-BR' : 'en-GB')].filter(Boolean).join(', ')}</Source></li>)}</ul></div>}
          {p.oldText && <p className="rounded-lg bg-amber-50 px-3 py-2 text-[13.5px] dark:bg-amber-950/30" data-testid="project-old-text">{t('projectPage.oldText')} <button type="button" onClick={onForm} className="font-semibold text-emerald-800 underline underline-offset-2 dark:text-emerald-300">{t('projectPage.oldTextGo')}</button></p>}
          {many && <p>{p.why}</p>}
          {p.gains.length > 0 && <div><b>{t('projectPage.gains')}</b><ul className="mt-1 list-disc space-y-1 pl-5">{p.gains.map(x => <li key={x}>{x}</li>)}</ul></div>}
          {p.cautions.length > 0 && <div><b>{t('projectPage.cautions')}</b><ul className="mt-1 list-disc space-y-1 pl-5">{p.cautions.map(x => <li key={x}>{x}</li>)}</ul></div>}
          {p.census && <p>{p.census.text}<Source>{p.census.source}</Source></p>}
          {p.plans.length > 0 && <div><b>{t('projectPage.plans')}</b><div className="mt-1 space-y-2"><Few items={p.plans.map((l, i) => <p key={i}>“{l.passage}”<Source>{l.title}{many ? `, ${l.orgName}` : ''}</Source></p>)} more={more} /></div></div>}
          {!many && !notes.length && !p.census && !p.plans.length && !p.gains.length && !p.cautions.length && <p className="text-muted-foreground">{t('projectPage.nothingMore')}</p>}
        </div>
      </details>
    </div>
  );
}

/** Where a funding application already counts on them. For the coordination only: it never enters a text that leaves. */
function Asked({ m, orgs, lang }: { m: MoneyFacts; orgs: OrgFacts[]; lang: Lang }) {
  const { t } = useTranslation();
  return <>{m.asked.map(a => <p key={a.orgName + a.label + a.title} className="text-[13.5px]">{t('projectPage.asked', { org: a.orgName, label: a.label, amount: a.asked ? askedText(a.asked, lang) : t('projectPage.noAmount') })}{a.elsewhere ? ` ${t('projectPage.askedElsewhere', { amount: money({ low: a.elsewhere, high: a.elsewhere }, lang) })}` : ''}</p>)}{orgs.flatMap(o => sameWork(o, lang)).map(x => <p key={x} className="rounded-lg bg-amber-50 px-3 py-2 text-[13.5px] dark:bg-amber-950/30" data-testid="project-same-work">{x}</p>)}<Source>{t('projectPage.askedNote')}</Source></>;
}

/** What they answered, written down where the question is: what, in whose words, who said it. */
function Note({ slug, q, o, onSaved, onOrg, onClose }: { slug: string; q: QuestionId; o: OrgFacts; onSaved: () => void; onOrg: (id: string) => void; onClose: (saved?: QuestionId, o?: OrgFacts) => void }) {
  const { t } = useTranslation();
  const choices: Array<NotedAnswer['answer']> = q === 'confirm' ? ['yes', 'other', 'unsure'] : ['said', 'unsure'];
  const [answer, setAnswer] = useState<NotedAnswer['answer']>(choices[0]);
  const [pick, setPick] = useState<string | null>(null);
  const [words, setWords] = useState(''), [who, setWho] = useState(o.contact ?? '');
  const [state, setState] = useState<'idle' | 'saving' | 'failed'>('idle');
  const needs = answer === 'other' || answer === 'said';
  const picks = answer === 'other' || (q === 'solution' && answer === 'said') ? o.liked : [];
  const save = async () => {
    setState('saving');
    const r = await putNote(slug, o.memberId, q, { answer, words, who, about: o.solution?.id, ...(picks.length && pick ? { pick } : {}) });
    if (r) { onClose(q, o); onSaved(); } else setState('failed');
  };
  return (
    <div className="mt-3 space-y-3 rounded-lg border bg-card p-3.5" data-testid="project-note">
      <div className="flex flex-wrap gap-1.5" role="group" aria-label={t('projectPage.noteWhat')}>{choices.map(c => <Pick key={c} on={answer === c} onClick={() => setAnswer(c)}>{t(`projectPage.answer.${c}` as 'projectPage.answer.yes')}</Pick>)}</div>
      {picks.length > 0 && <div><p className="text-[13.5px] font-semibold">{t('projectPage.notePick')}</p><div className="mt-1.5 flex flex-wrap gap-1.5">{picks.map(l => <Pick key={l.id} on={pick === l.id} onClick={() => setPick(v => (v === l.id ? null : l.id))}>{l.label}</Pick>)}</div></div>}
      {answer !== 'unsure' && <label className="block text-[13.5px]"><span className="font-semibold">{t(needs && !(picks.length && pick) ? 'projectPage.noteWords' : 'projectPage.noteWordsOptional')}</span><textarea value={words} onChange={e => setWords(e.target.value)} rows={2} maxLength={400} className="mt-1 w-full rounded-md border bg-background px-3 py-2 text-[14px]" data-testid="note-words" /></label>}
      <label className="block text-[13.5px]"><span className="font-semibold">{t('projectPage.noteWho')}</span><input value={who} onChange={e => setWho(e.target.value)} maxLength={80} className="mt-1 h-10 w-full rounded-md border bg-background px-3 text-[14px]" data-testid="note-who" /></label>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={save} disabled={state === 'saving' || (needs && !words.trim() && !(picks.length && pick))} className={primary} data-testid="note-save">{t('projectPage.saveConsent')}</button>
        <button type="button" onClick={() => onClose()} className="min-h-10 px-2 text-[14px] text-muted-foreground hover:text-foreground">{t('projectPage.cancel')}</button>
        <button type="button" onClick={() => onOrg(o.memberId)} className="ml-auto min-h-10 text-[13px] text-emerald-800 underline underline-offset-2 dark:text-emerald-300" data-testid="note-record">{t('projectPage.fullRecord')}</button>
      </div>
      {state === 'failed' && <p className="text-[13px] text-red-700" role="alert">{t('projectPage.saveFailed')}</p>}
    </div>
  );
}
const putNote = (slug: string, member: string, q: QuestionId, body: { answer: NotedAnswer['answer'] | null; words?: string; who?: string; about?: string; pick?: string }) =>
  fetch(`/api/cohort/${slug}/project-noted/${member}/${q}`, { method: 'PUT', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(r => r.ok).catch(() => false);

function NextBar({ p, slug, step, net, lang, onOrg, onTab, onSaved }: { slug: string; onSaved: () => void; p: ProjectGroup; step: ReturnType<typeof nextStep>; net: Lang; lang: Lang; onOrg: (id: string) => void; onTab: (t: ProjectTab) => void }) {
  const { t } = useTranslation();
  const [who, setWho] = useState(step.who[0]?.memberId ?? ''), [noting, setNoting] = useState(false), [last, setLast] = useState<{ q: QuestionId; o: OrgFacts } | null>(null);
  const o = step.who.find(x => x.memberId === who) ?? step.who[0];
  const undo = last && <p className="mt-3 flex flex-wrap items-center gap-2 text-[13px]" role="status" data-testid="note-saved"><Check className="h-4 w-4 text-emerald-700" aria-hidden="true" />{t('projectPage.noteSaved', { org: last.o.orgName })}<button type="button" onClick={async () => { if (await putNote(slug, last.o.memberId, last.q, { answer: null })) { setLast(null); onSaved(); } }} className="font-semibold text-emerald-800 underline underline-offset-2 dark:text-emerald-300">{t('projectPage.undo')}</button></p>;
  if (step.id === 'ready' || !o) return (
    <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-300 bg-emerald-50 p-4 dark:border-emerald-900 dark:bg-emerald-950/30" data-testid="project-next">
      <p className="text-[15px] font-semibold">{t('projectPage.ready')}</p><button type="button" className={primary} onClick={() => onTab('funder')}>{t('projectPage.seeText')}</button>{undo}
    </div>
  );
  return (
    <div className="mt-5 rounded-xl border border-amber-300 bg-amber-50/70 p-4 dark:border-amber-900 dark:bg-amber-950/20" data-testid="project-next">
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="min-w-0 flex-1 basis-[320px]">
          <p className="flex items-center gap-2 text-[15px] font-semibold"><MessageCircle className="h-4.5 w-4.5 shrink-0 text-amber-700" aria-hidden="true" /><span>{t('projectPage.next', { step: t(`projectsHome.step.${step.id}` as 'projectsHome.step.place') })}{p.memberIds.length > 1 && step.who.length === 1 ? <span className="font-normal">, {o.orgName}</span> : null}</span></p>
          {step.who.length > 1 && <div className="mt-2.5 flex flex-wrap gap-1.5" role="group" aria-label={t('projectPage.askWho')}>{step.who.map(x => <Pick key={x.memberId} on={x === o} onClick={() => { setWho(x.memberId); setNoting(false); }}>{x.orgName}</Pick>)}</div>}
          <p className="mt-2 max-w-[75ch] text-[14.5px]" data-testid="project-question">“{questionText(step.id, o, lang)}”</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <CopyButton text={messageFor(step.id, o, net)} label={t('projectPage.copyMessage')} className={primary} testId="project-copy-message" />
          {step.id === 'consent'
            ? <button type="button" onClick={async () => { if (await putShare(slug, o.memberId, true)) onSaved(); }} className={outline} data-testid="project-said-yes"><Check className="h-4 w-4" />{t('projectPage.saidYes')}</button>
            : <button type="button" onClick={() => (canNote(step.id, o) ? setNoting(v => !v) : onOrg(o.memberId))} aria-expanded={noting} className={outline} data-testid="project-record"><Pencil className="h-4 w-4" />{t('projectPage.record')}</button>}
        </div>
      </div>
      {o.solution?.plain && step.id === 'confirm' && <p className="mt-1.5 text-[13px] text-muted-foreground">{o.solution.label}: {o.solution.plain}.</p>}
      {noting && canNote(step.id, o) && <Note key={o.memberId + step.id} slug={slug} q={step.id} o={o} onSaved={onSaved} onOrg={onOrg} onClose={(q, x) => { setNoting(false); if (q && x) setLast({ q, o: x }); }} />}
      {!noting && undo}
      {p.joint && step.id !== 'consent' && <p className="mt-2 text-[12.5px] text-muted-foreground">{t('projectPage.jointNote')}</p>}
    </div>
  );
}
const Pick = ({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) => <button type="button" aria-pressed={on} onClick={onClick} className={`min-h-10 rounded-full border px-3.5 text-[13px] sm:min-h-8 sm:px-3 ${on ? 'border-emerald-700 bg-emerald-700 text-white' : 'bg-card hover:bg-muted/60'}`}>{children}</button>;

/** Asked once, one yes for everything: the coordination ticks it. */
const putShare = (slug: string, memberId: string, ok: boolean) => fetch(`/api/cohort/${slug}/project-consent/${memberId}`, { method: 'PUT', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ok }) }).then(r => r.ok, () => false);
function MayShare({ slug, o, onSaved }: { slug: string; o: OrgFacts; onSaved: () => void }) {
  const { t } = useTranslation();
  const [on, setOn] = useState(mayShare(o)), [failed, setFailed] = useState(false);
  const flip = async () => { const v = !on; setOn(v); setFailed(false); if (await putShare(slug, o.memberId, v)) onSaved(); else { setOn(!v); setFailed(true); } };
  return <label className="flex cursor-pointer items-start gap-2.5 py-1.5 text-[14px]"><input type="checkbox" checked={on} onChange={flip} className="mt-0.5 h-[18px] w-[18px] shrink-0 accent-emerald-700" data-testid={`may-share-${o.memberId}`} /><span>{t('projectPage.mayShare', { org: o.orgName })}{failed && <span className="block text-[12.5px] text-red-700" role="alert">{t('projectPage.saveFailed')}</span>}</span></label>;
}

function ForGroup({ p, orgs, lang, net, slug, onOrg, onSaved }: Props) {
  const { t } = useTranslation();
  const [other, setOther] = useState(false);
  const [id, setId] = useState(orgs[0]?.memberId), [noting, setNoting] = useState(false);
  const o = orgs.find(x => x.memberId === id) ?? orgs[0];
  if (!o) return null;
  const step = nextStep([o], !!p.joint), high = (o.official ?? []).filter(r => r.level >= 3);
  const col = (Icon: typeof Heart, color: string, title: string, body: ReactNode) => <div className="flex gap-2.5"><Icon className={`mt-0.5 h-[18px] w-[18px] shrink-0 ${color}`} aria-hidden="true" /><div className="min-w-0 text-[14.5px] leading-relaxed"><h4 className="font-semibold">{title}</h4>{body}</div></div>;
  return (
    <div data-testid="project-group">
      {orgs.length > 1 && <div className="mb-4 flex flex-wrap gap-1.5" role="group" aria-label={t('projectPage.whichOrg')}>{orgs.map(x => <Pick key={x.memberId} on={x === o} onClick={() => { setId(x.memberId); setNoting(false); setOther(false); }}>{x.orgName}</Pick>)}</div>}
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="space-y-5">
          <section className="rounded-xl border bg-card p-4 sm:p-6" data-testid="project-sheet">
            <h3 className="text-[19px] font-semibold leading-snug">{t('projectPage.gotRight', { org: o.orgName })}</h3>
            {o.urgent && <p className="mt-3 flex items-start gap-2 rounded-lg bg-orange-50 px-3.5 py-2.5 text-[14.5px] dark:bg-orange-950/30"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-orange-700" aria-hidden="true" /><span><b>{t('projectPage.urgent')}.</b> {o.urgent.you} {t('projectPage.urgentYou')}</span></p>}
            <div className="mt-4 grid gap-5 md:grid-cols-3">
              {col(Heart, 'text-orange-700', t('projectPage.youTold'), <p>{toldUs(o, lang)}</p>)}
              {col(high[0] ? NEED_ICON[high[0].hazard] as typeof Heart : CloudRain, 'text-sky-700', t('projectPage.weFound'), <>{found(o, lang).map(x => <p key={x.text} className="mb-1">{x.text}.<Source>{x.source}</Source></p>)}{!found(o, lang).length && <p>{o.official ? t('projectPage.noHighYou') : t('projectPage.noPlace')}</p>}</>)}
              {col(HandCoins, 'text-amber-700', t('projectPage.weThought'), <p>{p.joint ? p.joint.label : o.solution ? <><b>{o.solution.label}</b>{o.solution.wantsYou ? `. ${o.solution.wantsYou}` : o.solution.plain && !o.solution.kind ? `: ${o.solution.plain}.` : '.'}<Source>{solutionBy(o, lang, true)}</Source>{o.ownIdea && <span className="mt-1.5 block">{t('projectPage.youAlso')} {told(o.ownIdea.you)}</span>}{alsoTheirs(o, lang, true) && <span className="mt-1.5 block" data-testid="project-also-theirs">{alsoTheirs(o, lang, true)}</span>}</> : o.ownIdea ? o.ownIdea.you : t('projectPage.youSay')}</p>)}
            </div>
            <dl className="mt-5 grid gap-x-6 gap-y-2 border-t pt-4 text-[14px] sm:grid-cols-2" data-testid="project-facts">{([
              ['place', o.lat == null ? null : placeText(o)], ...(p.joint ? [] : [['size', sizeText(o, lang, true)]]), ['land', o.tenure ? o.you?.land ?? o.tenure.label : heldBack(o, 'land', lang)], ['care', o.care || o.careSoFar ? o.you?.care ?? o.care?.label ?? o.careSoFar : heldBack(o, 'care', lang)], ['people', o.people ? o.you?.people ?? o.people : heldBack(o, 'people', lang)], ...(o.city ? [['city', o.you?.city ?? o.city]] : []), ...(o.watch?.length ? [['watch', (o.you?.watch.length ? o.you.watch : o.watch.map(w => w.text)).join(' ')]] : []),
            ] as Array<[QuestionId | 'city' | 'watch', string | null | undefined]>).map(([k, v]) => <div key={k}><dt className="text-[12.5px] text-muted-foreground">{t(`projectPage.row.${k}` as 'projectPage.row.place')}</dt><dd>{v || <span className="text-amber-800 dark:text-amber-300">{t('projectPage.notYet')}</span>}</dd></div>)}</dl>
            {o.awaiting && !mayShare(o) && <p className="mt-3 text-[14.5px]"><b>{t('projectPage.awaitingYou')}</b> {told(o.awaiting.you)}</p>}
            {doubts(o, lang).filter(d => d !== questionText(step.id, o, lang)).map(d => <p key={d} className="mt-3 text-[14.5px] font-semibold" data-testid="project-doubt">{d}</p>)}
            {inDanger(o) && <p className="mt-5 flex items-start gap-2.5 rounded-lg bg-orange-50 px-3.5 py-2.5 text-[14px] dark:bg-orange-950/30" data-testid="project-safety"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-orange-700" aria-hidden="true" /><span><b>{t('projectPage.dangerQ')}</b> {t('projectPage.dangerA')}</span></p>}
            {step.id !== 'ready' && step.id !== 'consent' && <p className="mt-5 border-t pt-4 text-[15.5px] font-semibold">{questionText(step.id, o, lang, true)}</p>}
            {noting && canNote(step.id, o) && <Note key={o.memberId + step.id} slug={slug} q={step.id} o={o} onSaved={onSaved} onOrg={onOrg} onClose={() => setNoting(false)} />}
          </section>
          <div className="rounded-xl border bg-card px-4 py-2.5 sm:px-6"><MayShare key={o.memberId} slug={slug} o={o} onSaved={onSaved} /></div>
        </div>
        <aside className="flex flex-col gap-2.5">
          <h3 className="text-[15.5px] font-semibold">{t('projectPage.theirs')}</h3>
          <p className="mb-1 text-[13.5px] text-muted-foreground">{t('projectPage.theirsText')}</p>
          <a className={primary} href={`/api/cohort/${slug}/project-pages/${encodeURIComponent(p.id)}/print?for=group&member=${o.memberId}&lang=${net}`} target="_blank" rel="noreferrer" data-testid="project-print-group"><Printer className="h-4 w-4" />{t('projectPage.print')}</a>
          {step.id !== 'ready' && <CopyButton key={o.memberId} text={messageFor(step.id, o, net)} label={t('projectPage.copyMessage')} className={outline} testId="project-copy-group" />}
          <button type="button" className={outline} onClick={() => (canNote(step.id, o) ? setNoting(true) : onOrg(o.memberId))} data-testid="project-talked"><Mic className="h-4 w-4" />{t('projectPage.talked')}</button>
          {!p.joint && o.solution?.confirmed && step.id !== 'confirm' && <button type="button" onClick={() => setOther(v => !v)} aria-expanded={other} className="min-h-10 text-[13.5px] font-semibold text-emerald-800 underline underline-offset-2 dark:text-emerald-300" data-testid="project-idea-changed">{t('projectPage.ideaChanged')}</button>}
          {other && <Note key={`${o.memberId}-idea`} slug={slug} q="solution" o={o} onSaved={onSaved} onOrg={onOrg} onClose={() => setOther(false)} />}
        </aside>
      </div>
    </div>
  );
}

function Paras({ paras }: { paras: Seg[][] }) {
  const { t } = useTranslation();
  return <>{paras.map((para, i) => <p key={i} className="mt-1.5 max-w-[72ch] text-[15px] leading-relaxed">{para.map((s, j) => s.kind === 'text' ? <span key={j}>{s.text}</span>
              : <mark key={j} className="rounded bg-amber-200 px-1 text-inherit dark:bg-amber-900">{t('projectPage.missing', { what: s.text })}</mark>)}</p>)}</>;
}
function ForFunder({ p, orgs, lang, net, slug, onOrg, onSaved }: Props) {
  const { t } = useTranslation();
  const [noting, setNoting] = useState<{ q: QuestionId; id: string } | null>(null);
  const blocks = draftFor(p, orgs, lang), gaps = gapCount(blocks);
  const m = moneyFacts(p, orgs);
  // By organisation: one phone call each.
  const missing = orgs.map(o => ({ o, qs: openQuestions(o, !!p.joint) })).filter(r => r.qs.length);
  const noCnpj = orgs.filter(o => o.cnpj === false && !o.signer), notes = orgs.some(o => o.signer || o.ownBudget || o.words?.street || o.city);
  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_340px]" data-testid="project-funder">
      <section className="rounded-xl border bg-card p-5 sm:p-7" data-testid="project-draft">
        <div className="mb-5 flex flex-wrap items-center gap-2.5 border-b pb-4">
          <CopyButton text={draftText(p.title, blocks)} label={t('projectPage.copyText')} className={primary} testId="project-copy-draft" />
          <a className={outline} href={`/api/cohort/${slug}/project-pages/${encodeURIComponent(p.id)}/print?for=funder&lang=${lang}`} target="_blank" rel="noreferrer" data-testid="project-print-draft"><Printer className="h-4 w-4" />{t('projectPage.printText')}</a>
          {gaps > 0 && <span className="inline-flex items-center gap-1.5 text-[12.5px] text-muted-foreground"><i className="h-3 w-3 rounded-sm bg-amber-200" />{t('projectPage.gapsN', { count: gaps })}</span>}
          <a href="#project-before-sending" className="inline-flex min-h-9 items-center text-[13.5px] font-semibold underline underline-offset-2 lg:hidden">{t('projectPage.beforeSending')}</a>
        </div>
        <h3 className="text-[20px] font-semibold leading-snug">{p.title}</h3>
        {blocks.map((b, i) => {
          const n = gapCount([b]), part = orgs.length > 2 && i > 0 && i <= orgs.length;
          return part
            ? <details key={b.title} open={i === 1} className="mt-4 border-t pt-3"><summary className="cursor-pointer py-1.5 text-[14px] font-semibold">{orgs[i - 1].orgName}{n > 0 && <span className="ml-2 text-[12.5px] font-normal text-muted-foreground">{t('projectPage.gapsN', { count: n })}</span>}</summary><Paras paras={b.paras} /></details>
            : <div key={b.title} className="mt-5"><h4 className="text-[14px] font-semibold">{b.title}</h4><Paras paras={b.paras} /></div>;
        })}
      </section>
      <aside className="space-y-5">
        <div className="rounded-xl border bg-card p-4" id="project-before-sending" data-testid="project-ask-share"><h3 className="text-[15.5px] font-semibold">{t(toAsk(orgs).length ? 'projectPage.beforeSending' : 'projectPage.allSaidYes')}</h3><div className="mt-1">{orgs.map(o => <MayShare key={o.memberId} slug={slug} o={o} onSaved={onSaved} />)}</div>{orgs.some(o => o.awaiting && !mayShare(o)) && <div className="mt-2 border-t pt-2 text-[13.5px]"><b>{t('projectPage.awaiting')}</b>{orgs.filter(o => o.awaiting && !mayShare(o)).map(o => <p key={o.memberId} className="mt-1"><b>{o.orgName}.</b> {o.awaiting!.text}</p>)}</div>}</div>
        {missing.length > 0 && (
          <div data-testid="project-missing"><h3 className="text-[15.5px] font-semibold">{t('projectPage.toFinish')}</h3>
            <ul className="mt-2 divide-y rounded-xl border bg-card text-[13.5px]">
              {missing.map(({ o, qs }) => <li key={o.memberId} className="px-3.5 py-2.5"><b>{o.orgName}</b>
                <div className="mt-1 flex flex-wrap gap-1.5">{qs.map(q => <Pick key={q} on={noting?.q === q && noting.id === o.memberId} onClick={() => (canNote(q, o) ? setNoting(v => (v?.q === q && v.id === o.memberId ? null : { q, id: o.memberId })) : onOrg(o.memberId))}>{t(`projectPage.row.${q === 'solution' ? 'confirm' : q}` as 'projectPage.row.place')}</Pick>)}</div>
                {noting?.id === o.memberId && qs.includes(noting.q) && <div><p className="mt-2.5">“{questionText(noting.q, o, lang)}”</p><CopyButton text={messageFor(noting.q, o, net)} label={t('projectPage.copyMessage')} className={`${outline} mt-2`} testId="project-copy-missing" /><Note key={noting.q} slug={slug} q={noting.q} o={o} onSaved={onSaved} onOrg={onOrg} onClose={() => setNoting(null)} /></div>}</li>)}
            </ul>
          </div>
        )}
        {m.first && <div className="rounded-xl border bg-card p-4 text-[14px]" data-testid="project-small"><h3 className="font-semibold">{t('projectPage.small')}</h3><p className="mt-1"><b>{money(m.first.price, lang)}</b>, {m.first.name.charAt(0).toLowerCase() + m.first.name.slice(1)}{orgs.length > 1 ? ` (${m.first.orgName})` : ''}.</p><Source>{t(m.first.own ? 'projectPage.fromOwn' : 'projectPage.fromEstimate')}{m.first.own ? `. ${orgs.find(o => o.orgName === m.first!.orgName)?.ownBudget?.text ?? ''}` : ''}</Source></div>}
        {(m.asked.length > 0 || noCnpj.length > 0 || notes) && <div className="space-y-1.5 rounded-xl border bg-card p-4 text-[14px]" data-testid="project-only-you"><h3 className="font-semibold">{t('projectPage.onlyYou')}</h3>{noCnpj.length > 0 && <p className="text-[13.5px]">{t('projectPage.noCnpj', { names: noCnpj.map(o => o.orgName).join(', ') })}</p>}{orgs.filter(o => o.signer || o.ownBudget || o.words?.street || o.city).map(o => <div key={o.memberId} className="space-y-1 pt-1 text-[13.5px]">{orgs.length > 1 && <b className="block">{o.orgName}</b>}{o.signer && <p>{o.signer}</p>}{o.ownBudget && <p>{t('projectPage.ownBudget')}: {o.ownBudget.text}{o.ownBudget.file ? ` (${o.ownBudget.file})` : ''}</p>}{o.words?.street && <p>{t('projectPage.streetNote', { org: o.orgName, street: o.words.street })}</p>}{o.city && <p>{t('projectPage.withCity')}: {o.city}</p>}</div>)}{m.asked.length > 0 && <Asked m={m} orgs={orgs} lang={lang} />}</div>}
      </aside>
    </div>
  );
}

interface Props { p: ProjectGroup; orgs: OrgFacts[]; lang: Lang; net: Lang; slug: string; onOrg: (id: string) => void; onSaved: () => void; onForm: () => void }
export function ProjectPage({ data, id, tab, slug, lang, onTab, onBack, onProject, onOrg, onSaved, onForm }: {
  data: ProjectPages; id: string; tab: ProjectTab; slug: string; lang: Lang; onTab: (t: ProjectTab) => void; onBack: () => void; onProject: (id: string) => void; onOrg: (id: string) => void; onSaved: () => void; onForm: () => void;
}) {
  const { t } = useTranslation();
  const at = data.projects.findIndex(x => x.id === id), p = data.projects[at];
  const back = <button type="button" onClick={onBack} className="inline-flex min-h-9 items-center gap-1.5 text-[14px] font-semibold text-emerald-700 hover:underline dark:text-emerald-300" data-testid="project-back"><ArrowLeft className="h-4 w-4" />{t('projectsPage.title')}</button>;
  if (!p) return <div>{back}<p className="mt-3 rounded-xl border bg-card p-5 text-[14px]">{t('projectPage.gone')}</p></div>;
  const orgs = orgsOf(data, p), next = data.projects.length > 1 ? data.projects[(at + 1) % data.projects.length] : null;
  const shared: Props = { p, orgs, lang, net: data.language, slug, onOrg, onSaved, onForm };
  return (
    <div data-testid="project-page" data-project={p.id}>
      {back}
      <div className="mb-5 mt-1 flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="min-w-0 flex-1 basis-[320px]">
          <h2 className="text-[24px] font-semibold leading-tight tracking-tight" data-testid="project-page-title">{p.title}</h2>
          <p className="mt-0.5 text-[14px] text-muted-foreground">{orgs.map(o => o.orgName).join(', ')}{p.suggested && <> · <button type="button" onClick={onForm} className="min-h-8 underline underline-offset-2 hover:text-foreground" data-testid="project-rename">{t('projectPage.suggestedName')}</button></>}</p>
        </div>
        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
          <div className="flex w-full rounded-lg bg-stone-200/70 p-1 dark:bg-white/10 sm:w-auto" role="tablist">{TABS.map(({ id: k, icon: Icon }) => (
            <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => onTab(k)} data-testid={`project-tab-${k}`} className={`inline-flex min-h-9 flex-1 items-center justify-center gap-1.5 rounded-md px-1.5 text-[13.5px] font-semibold leading-tight sm:whitespace-nowrap sm:px-3.5 ${tab === k ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'}`}><Icon className="hidden h-4 w-4 sm:block" aria-hidden="true" />{t(`projectPage.tab.${k}` as 'projectPage.tab.group')}</button>
          ))}</div>
          {p.from === 'board'
            ? <a href={`/api/cohort/${slug}/preportfolio/print?group=${encodeURIComponent(p.id)}`} target="_blank" rel="noreferrer" className={outline} data-testid="project-download"><Download className="h-4 w-4" />{t('projectPage.download')}</a>
            : <a href={`/api/project/${p.projectId}/brief?lang=${lang}`} target="_blank" rel="noreferrer" className={outline} data-testid="project-download"><Download className="h-4 w-4" />{t('projectPage.download')}</a>}
        </div>
      </div>
      {tab === 'overview' ? <Overview {...shared} onTab={onTab} /> : tab === 'group' ? <ForGroup key={p.id} {...shared} /> : <ForFunder key={p.id} {...shared} />}
      {next && <div className="mt-8 flex justify-end"><button type="button" onClick={() => onProject(next.id)} className="inline-flex min-h-9 items-center gap-1 text-left text-[14px] font-semibold text-emerald-700 hover:underline dark:text-emerald-300" data-testid="project-next-one">{t('projectPage.nextProject', { title: next.title })}<ChevronRight className="h-4 w-4 shrink-0" /></button></div>}
    </div>
  );
}
