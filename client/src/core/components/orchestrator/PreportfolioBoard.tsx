/**
 * The pre-portfolio board — the coordination arranges the Rede's organisations
 * into collective projects (shared/preportfolio.ts).
 *
 * Opens on a SUGGESTION under the coordination's preferences (geography vs
 * theme, a framing risk, whether a project may have one organisation), with
 * one line on why each group sits together. Cards move by drag on a desktop
 * and by "Mover para" anywhere — a phone has no drag. Every move recomputes
 * the project's card here, instantly (layer 2: members, risks, budget,
 * readiness); nothing on this board waits on a model. The draft saves itself.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronRight, Loader2, Plus, Sparkles } from 'lucide-react';
import { projectCard, HORIZON_LABEL, type PortfolioOrg, type PortfolioPrefs } from '@shared/preportfolio';
import { PreportfolioMap, PROJECT_COLORS } from './PreportfolioMap';
import { GroupAssessment } from './GroupAssessment';
import type { ProjectRecord } from '@shared/portfolio-assessment';
import { brl as money } from '@shared/call-projects';

type Group = { id: string; title: string; memberIds: string[]; story?: string; learnings?: string; quote?: string; projectId?: string; destination?: string | null; receiver?: string; cityContact?: string };

/** Names, stories and project links follow the members to the most similar new group. */
export function carryOver(prev: Group[], fresh: Group[]): Group[] {
  const used = new Set<string>();
  return fresh.map(g => {
    let best: Group | null = null, overlap = 0;
    for (const p of prev) {
      if (used.has(p.id) || !(p.title || p.story || p.learnings || p.quote || p.projectId)) continue;
      const n = p.memberIds.filter(id => g.memberIds.includes(id)).length;
      if (n > overlap) { best = p; overlap = n; }
    }
    if (!best) return g;
    used.add(best.id);
    const { title, story, learnings, quote, projectId } = best;
    return { ...g, id: best.id, ...(title ? { title } : {}), ...(story ? { story } : {}), ...(learnings ? { learnings } : {}), ...(quote ? { quote } : {}), ...(projectId ? { projectId } : {}) };
  });
}

const HORIZON_CLS = {
  agora: 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300',
  '2-6-meses': 'border-amber-200 bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300',
  '1-ano': 'border-orange-200 bg-orange-50 text-orange-800 dark:bg-orange-950/40 dark:text-orange-300',
} as const;

type BoardMeta = {
  state: 'empty' | 'ready';
  tray: string[];
  changed: string[];
  generation: { running: boolean; done: number; total: number } | null;
  readyCount: number;
  synergyLines: number;
  generatedAt?: string;
};
const DEFAULT_PREFS_UI: PortfolioPrefs = { geoWeight: 0.5, theme: null, allowSingle: false };
/** The last board per cohort, for this tab session — see the component. */
const boardCache = new Map<string, any>();

export function PreportfolioBoard({ cohortSlug, onConfirmed, onOpenProject }: { cohortSlug: string; onConfirmed?: () => void; onOpenProject?: (id: string) => void }) {
  const { t, i18n } = useTranslation();
  const lang: 'pt' | 'en' = i18n.language?.startsWith('pt') ? 'pt' : 'en';
  const brl = (n: number) => money(n, lang);
  const base = `/api/cohort/${cohortSlug}/preportfolio`;
  // The last board seen, per cohort, for this tab session: switching tabs
  // re-mounts this component, and the coordinator should see the board at once
  // — the fetch below only refreshes it.
  const cached = boardCache.get(base);
  const [orgs, setOrgs] = useState<PortfolioOrg[]>(cached?.orgs ?? []);
  const [prefs, setPrefs] = useState<PortfolioPrefs>(cached?.prefs ?? { geoWeight: 0.5, theme: null, allowSingle: false });
  const [groups, setGroups] = useState<Group[]>(cached?.groups ?? []);
  // What the coordination recorded about each project; null = this account is not sent it.
  const [records, setRecords] = useState<Record<string, ProjectRecord> | null>(cached?.records ?? null);
  const [board, setBoard] = useState<BoardMeta>(cached?.meta ?? { state: 'empty', tray: [], changed: [], generation: null, readyCount: 0, synergyLines: 0 });
  const [loading, setLoading] = useState(!cached);
  const [saving, setSaving] = useState<'idle' | 'saving' | 'saved' | 'failed'>('idle');
  const [dragging, setDragging] = useState<string | null>(null);
  // Which project's plan links are open — the passages, not just their count.
  const [plansOpen, setPlansOpen] = useState<Record<string, boolean>>({});
  const first = useRef(true);

  type Narrative = { title: string; why: string; synergies: string[]; cautions: string[] };
  const [narratives, setNarratives] = useState<Record<string, Narrative | null | 'loading' | 'empty'>>(cached?.narratives ?? {});
  const setKey = (ids: string[]) => [...ids].sort().join('|');

  const apply = useCallback((d: any, opts: { keepGroups?: boolean } = {}) => {
    const meta: BoardMeta = { state: d.state ?? 'ready', tray: d.tray ?? [], changed: d.changed ?? [], generation: d.generation ?? null, readyCount: d.readyCount ?? 0, synergyLines: d.synergyLines ?? 0, generatedAt: d.generatedAt };
    const fromServer: Record<string, Narrative | 'empty'> = {};
    for (const g of d.groups ?? []) {
      if (g.narrative) fromServer[setKey(g.memberIds)] = g.narrative;
      else if (g.narrativeEmpty) fromServer[setKey(g.memberIds)] = 'empty';
    }
    setOrgs(d.orgs ?? []);
    setBoard(meta);
    setNarratives(prev => {
      const next = { ...prev, ...fromServer };
      boardCache.set(base, { ...(boardCache.get(base) ?? {}), narratives: next });
      return next;
    });
    if (!opts.keepGroups) {
      first.current = true; // loaded, not moved: no autosave
      setPrefs(d.prefs ?? DEFAULT_PREFS_UI);
      setRecords(d.records ?? null);
      setGroups((d.groups ?? []).map(({ narrative, narrativeEmpty, ...g }: any) => g));
    }
    boardCache.set(base, { ...(boardCache.get(base) ?? {}), orgs: d.orgs ?? [], prefs: d.prefs ?? DEFAULT_PREFS_UI, meta, ...(opts.keepGroups ? {} : { records: d.records ?? null, groups: (d.groups ?? []).map(({ narrative, narrativeEmpty, ...g }: any) => g) }) });
  }, [base]); // eslint-disable-line react-hooks/exhaustive-deps

  const load = useCallback(async (opts: { keepGroups?: boolean } = {}) => {
    const r = await fetch(`${base}?lang=${lang}`, { credentials: 'include' }).catch(() => null);
    if (r?.ok) apply(await r.json(), opts);
  }, [base, lang, apply]);

  useEffect(() => {
    let cancelled = false;
    void load({ keepGroups: false }).finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [load]);

  // An answer about a call's project, given above this board, changes its marked lines.
  useEffect(() => { const on = () => void load({ keepGroups: true }); window.addEventListener('call-files-changed', on); return () => window.removeEventListener('call-files-changed', on); }, [load]);

  // While "Gerar"/"Atualizar" is running, or a plan reading is in flight, look
  // again now and then. Never re-arranges the groups the coordinator is moving.
  const busy = !!board.generation?.running || orgs.some(o => o.planLinksPending);
  useEffect(() => {
    if (!busy) return;
    const h = setTimeout(() => { void load({ keepGroups: true }); }, 4000);
    return () => clearTimeout(h);
  }, [busy, board, orgs, load]);

  // The draft saves itself, a beat after the last move.
  useEffect(() => {
    if (loading || board.state !== 'ready') return;
    if (first.current) { first.current = false; return; }
    boardCache.set(base, { ...(boardCache.get(base) ?? {}), groups, records });
    setSaving('saving');
    const h = setTimeout(async () => {
      const r = await fetch(base, {
        method: 'PUT', credentials: 'include', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prefs, groups, ...(records ? { records } : {}) }),
      }).catch(() => null);
      setSaving(r?.ok ? 'saved' : 'failed');
      if (r?.ok) window.dispatchEvent(new Event('preportfolio-saved'));
    }, 700);
    return () => clearTimeout(h);
  }, [groups, prefs, records, base, loading, board.state]);

  // A group the coordinator MADE by moving cards has no narrative yet: ask for
  // it once the board settles (cached on the server by member set). Groups
  // from "Gerar" already have theirs, or an empty answer that is not retried.
  useEffect(() => {
    if (loading || board.state !== 'ready' || board.generation?.running) return;
    const h = setTimeout(() => {
      for (const g of groups) {
        const k = setKey(g.memberIds);
        if (narratives[k] !== undefined) continue;
        if (!g.memberIds.some(id => orgs.find(o => o.memberId === id)?.solutionId)) { setNarratives(prev => ({ ...prev, [k]: 'empty' })); continue; }
        setNarratives(prev => ({ ...prev, [k]: 'loading' }));
        fetch(`${base}/narrative`, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ memberIds: g.memberIds }) })
          .then(r => (r.ok ? r.json() : null))
          .then(d => setNarratives(prev => ({ ...prev, [k]: d?.narrative ?? 'empty' })))
          .catch(() => setNarratives(prev => ({ ...prev, [k]: null })));
      }
    }, 2500);
    return () => clearTimeout(h);
  }, [groups, loading, base, board.state, board.generation?.running]); // eslint-disable-line react-hooks/exhaustive-deps

  // "Gerar" (and "Gerar de novo"): arrange under these options and run the
  // passes once on the server. Names and stories carry over on the server.
  const [genPrefs, setGenPrefs] = useState<PortfolioPrefs>(cached?.prefs ?? DEFAULT_PREFS_UI);
  const [genStart, setGenStart] = useState<'sugestao' | 'sinergias'>('sugestao');
  const [regenOpen, setRegenOpen] = useState(false);
  const generate = async () => {
    if (board.state === 'ready' && !window.confirm(t('orchestrator.preportfolio.confirmRegenerate', { defaultValue: 'Gerar de novo refaz o arranjo e os textos. Nomes e histórias passam para o grupo mais parecido. Continuar?' }) as string)) return;
    setRegenOpen(false);
    setBoard(b => ({ ...b, generation: { running: true, done: 0, total: 0 } }));
    const r = await fetch(`${base}/generate`, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ prefs: genPrefs, start: genStart, lang }) }).catch(() => null);
    if (r?.ok) { setNarratives({}); await load({ keepGroups: false }); window.dispatchEvent(new Event('preportfolio-saved')); }
  };
  const refresh = async () => {
    setBoard(b => ({ ...b, generation: { running: true, done: 0, total: 0 }, changed: [] }));
    await fetch(`${base}/refresh`, { method: 'POST', credentials: 'include' }).catch(() => null);
    setNarratives({});
    await load({ keepGroups: true });
  };

  const move = (memberId: string, toId: string) => {
    setGroups(prev => {
      let next = prev.map(g => ({ ...g, memberIds: g.memberIds.filter(id => id !== memberId) }));
      if (toId === '__new') next = [...next, { id: `g${Date.now()}`, title: '', memberIds: [memberId] }];
      else next = next.map(g => (g.id === toId ? { ...g, memberIds: [...g.memberIds, memberId] } : g));
      return next.filter(g => g.memberIds.length);
    });
  };
  const rename = (id: string, title: string) => setGroups(prev => prev.map(g => (g.id === id ? { ...g, title } : g)));
  const setText = (id: string, k: 'story' | 'learnings' | 'quote', v: string) => setGroups(prev => prev.map(g => (g.id === id ? { ...g, [k]: v } : g)));
  const [confirmMsg, setConfirmMsg] = useState<string | null>(null);
  const confirm = async () => {
    setConfirmMsg(null);
    // Save what is on screen first — the autosave may still be waiting.
    const put = await fetch(base, { method: 'PUT', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ prefs, groups, ...(records ? { records } : {}) }) }).catch(() => null);
    const r = put?.ok ? await fetch(`${base}/confirm`, { method: 'POST', credentials: 'include' }).catch(() => null) : null;
    if (!r?.ok) { setConfirmMsg(t('orchestrator.preportfolio.confirmFailed', { defaultValue: 'Não confirmou — tenta de novo.' })); return; }
    const d = await r.json();
    first.current = true; // the returned groups carry project ids; not a user move
    setGroups(d.groups ?? groups);
    onConfirmed?.();
    setConfirmMsg(t('orchestrator.preportfolio.confirmed', { defaultValue: '{{c}} projetos criados, {{u}} atualizados. Cada um tem a sua conversa e o seu link na lista abaixo.', c: d.created, u: d.updated }));
  };

  const byId = useMemo(() => new Map(orgs.map(o => [o.memberId, o])), [orgs]);
  const totals = useMemo(() => {
    const cards = groups.map(g => projectCard(g.memberIds, orgs, lang));
    const priced = cards.filter(c => c.budget);
    return { projects: groups.length, low: priced.reduce((s, c) => s + c.budget!.low, 0), high: priced.reduce((s, c) => s + c.budget!.high, 0) };
  }, [groups, orgs, lang]);

  if (loading) return <div className="flex justify-center py-6 text-muted-foreground"><Loader2 className="h-5 w-5 animate-spin" /></div>;
  if (!orgs.length) {
    return (
      <p className="rounded-lg border border-dashed border-border px-3 py-4 text-[13px] text-muted-foreground" data-testid="preportfolio-empty">
        {t('orchestrator.preportfolio.empty', { defaultValue: 'Nenhuma organização com registro ainda — o pré-portfólio aparece quando houver.' })}
      </p>
    );
  }

  const GEO = [
    { w: 1, label: t('orchestrator.preportfolio.geo', { defaultValue: 'Mais território' }) },
    { w: 0.5, label: t('orchestrator.preportfolio.balanced', { defaultValue: 'Equilíbrio' }) },
    { w: 0, label: t('orchestrator.preportfolio.theme', { defaultValue: 'Mais tema' }) },
  ];
  const THEMES: Array<{ id: PortfolioPrefs['theme']; label: string }> = [
    { id: null, label: t('orchestrator.preportfolio.noTheme', { defaultValue: 'Sem tema' }) },
    { id: 'flood', label: t('orchestrator.preportfolio.flood', { defaultValue: 'Água' }) },
    { id: 'heat', label: t('orchestrator.preportfolio.heat', { defaultValue: 'Calor' }) },
    { id: 'landslide', label: t('orchestrator.preportfolio.landslide', { defaultValue: 'Encosta' }) },
  ];
  const chip = (on: boolean) => `rounded-full border px-2.5 py-1 text-[12px] ${on ? 'border-emerald-700 bg-emerald-700 text-white' : 'border-border hover:bg-muted/50'}`;

  const nameOf = (id: string) => byId.get(id)?.orgName ?? id;
  // The options "Gerar" runs with — the same panel on the first creation and on "Gerar de novo".
  const options = (
    <div className="space-y-2.5" data-testid="preportfolio-prefs">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="w-32 text-[12px] font-medium">{t('orchestrator.preportfolio.groupBy', { defaultValue: 'Agrupar por' })}</span>
        {GEO.map(g => (
          <button key={g.w} type="button" className={chip(genPrefs.geoWeight === g.w)} onClick={() => setGenPrefs(p => ({ ...p, geoWeight: g.w }))} data-testid={`pref-geo-${g.w}`}>{g.label}</button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="w-32 text-[12px] font-medium">{t('orchestrator.preportfolio.frame', { defaultValue: 'Tema que organiza' })}</span>
        {THEMES.map(th => (
          <button key={String(th.id)} type="button" className={chip(genPrefs.theme === th.id)} onClick={() => setGenPrefs(p => ({ ...p, theme: th.id }))} data-testid={`pref-theme-${th.id ?? 'none'}`}>{th.label}</button>
        ))}
      </div>
      {board.synergyLines > 0 || board.state === 'ready' ? (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="w-32 text-[12px] font-medium">{t('orchestrator.preportfolio.startFrom', { defaultValue: 'Começar por' })}</span>
          <button type="button" className={chip(genStart === 'sugestao')} onClick={() => setGenStart('sugestao')} data-testid="pref-start-sugestao">{t('orchestrator.preportfolio.startSuggestion', { defaultValue: 'Sugestão da plataforma' })}</button>
          <button type="button" className={chip(genStart === 'sinergias')} onClick={() => setGenStart('sinergias')} data-testid="pref-start-sinergias">{t('orchestrator.preportfolio.startSynergy', { defaultValue: 'Linhas do relatório de sinergias' })}</button>
        </div>
      ) : null}
      <label className="flex items-center gap-1.5 text-[12px]">
        <input type="checkbox" checked={genPrefs.allowSingle} onChange={e => setGenPrefs(p => ({ ...p, allowSingle: e.target.checked }))} data-testid="pref-single" />
        {t('orchestrator.preportfolio.single', { defaultValue: 'Permitir projeto de uma organização só' })}
      </label>
    </div>
  );
  const progress = board.generation?.running ? (
    <p className="flex items-center gap-1.5 text-[12.5px] text-muted-foreground" data-testid="preportfolio-progress">
      <Loader2 className="h-3.5 w-3.5 animate-spin" />
      {board.generation.total
        ? t('orchestrator.preportfolio.progress', { defaultValue: 'Escrevendo os projetos: {{done}} de {{total}} — leva cerca de 1 minuto. Pode sair desta tela.', done: board.generation.done, total: board.generation.total })
        : t('orchestrator.preportfolio.starting', { defaultValue: 'Montando o arranjo…' })}
    </p>
  ) : null;
  const tray = board.tray.length > 0 ? (
    <div className="rounded-lg border border-dashed border-border/70 px-3 py-2 text-[12px]" data-testid="preportfolio-tray">
      <span className="font-medium">{t('orchestrator.preportfolio.trayTitle', { defaultValue: 'Ainda sem proposta inicial ({{n}})', n: board.tray.length })}</span>
      <span className="text-muted-foreground"> — {t('orchestrator.preportfolio.trayHint', { defaultValue: 'entram no pré-portfólio quando fecharem o Encontro 4' })}: </span>
      {board.tray.map(nameOf).join(', ')}
    </div>
  ) : null;

  // Not created yet: the options, and one button. Nothing is computed until then.
  if (board.state === 'empty') {
    return (
      <section className="mb-6 space-y-3 rounded-xl border border-border/70 bg-card p-4" data-testid="preportfolio-create">
        <div>
          <h3 className="text-[15px] font-semibold">{t('orchestrator.preportfolio.createTitle', { defaultValue: 'Criar o pré-portfólio' })}</h3>
          <p className="max-w-[72ch] text-[12.5px] text-muted-foreground">
            {t('orchestrator.preportfolio.createLede', { defaultValue: 'A plataforma agrupa as organizações com proposta inicial em projetos coletivos, escreve por que cada grupo faz sentido e liga cada projeto aos planos da cidade. Roda uma vez e fica salvo; depois vocês movem, nomeiam e confirmam.' })}
          </p>
          <p className="mt-1 text-[12.5px]" data-testid="preportfolio-ready-count">
            {t('orchestrator.preportfolio.readyCount', { defaultValue: '{{n}} organizações com proposta inicial prontas para agrupar.', n: board.readyCount, count: board.readyCount })}
          </p>
        </div>
        <details><summary className="cursor-pointer text-[12.5px] text-muted-foreground hover:text-foreground" data-testid="preportfolio-options">{t('projectsPage.moreOptions')}</summary><div className="mt-2">{options}</div></details>
        <button type="button" onClick={generate} disabled={!board.readyCount || !!board.generation?.running}
          className="inline-flex items-center gap-1.5 rounded-md bg-emerald-700 px-3 py-1.5 text-[13px] font-semibold text-white disabled:opacity-40" data-testid="preportfolio-generate">
          <Sparkles className="h-3.5 w-3.5" />{t('orchestrator.preportfolio.generate', { defaultValue: 'Gerar pré-portfólio' })}
        </button>
        {progress}
        {tray}
      </section>
    );
  }

  return (
    <section className="mb-6 space-y-3" data-testid="preportfolio-board">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h3 className="text-[15px] font-semibold">{t('orchestrator.preportfolio.title', { defaultValue: 'Pré-portfólio' })}</h3>
          <p className="max-w-[70ch] text-[12.5px] text-muted-foreground">
            {t('orchestrator.preportfolio.lede', { defaultValue: 'Projetos coletivos a partir das propostas iniciais. Mova as organizações entre os projetos; cada cartão se refaz na hora. O rascunho se salva sozinho.' })}
          </p>
        </div>
        <span className="text-[11.5px] text-muted-foreground" data-testid="preportfolio-saving">
          {saving === 'saving' ? t('orchestrator.preportfolio.saving', { defaultValue: 'salvando…' })
            : saving === 'saved' ? t('orchestrator.preportfolio.saved', { defaultValue: 'rascunho salvo' })
            : saving === 'failed' ? t('orchestrator.preportfolio.failed', { defaultValue: 'não salvou — tenta mover de novo' }) : ''}
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border/70 bg-card px-3 py-2" data-testid="preportfolio-toolbar">
        <span className="text-[12px] text-muted-foreground" data-testid="preportfolio-generated-at">
          {board.generatedAt ? t('orchestrator.preportfolio.generatedAt', { defaultValue: 'Gerado em {{when}}', when: new Date(board.generatedAt).toLocaleString(lang === 'pt' ? 'pt-BR' : 'en-GB', { dateStyle: 'short', timeStyle: 'short' }) }) : null}
        </span>
        <button type="button" onClick={() => setRegenOpen(o => !o)} className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 text-[12px] hover:bg-muted/50" data-testid="preportfolio-regenerate-open">
          <Sparkles className="h-3 w-3" />{t('orchestrator.preportfolio.regenerate', { defaultValue: 'Gerar de novo' })}
        </button>
        <a href={`${base}/print`} target="_blank" rel="noreferrer" className="ml-auto inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 text-[12px] hover:bg-muted/50" data-testid="preportfolio-print">
          {t('orchestrator.preportfolio.print', { defaultValue: 'Pré-portfólio (PDF)' })}
        </a>
        <button type="button" onClick={confirm} className="inline-flex items-center gap-1 rounded-md bg-emerald-700 px-2 py-1 text-[12px] font-semibold text-white" data-testid="preportfolio-confirm">
          {t('orchestrator.preportfolio.confirm', { defaultValue: 'Confirmar arranjo' })}
        </button>
      </div>
      {regenOpen && (
        <div className="space-y-2 rounded-lg border border-border/70 bg-card px-3 py-2.5" data-testid="preportfolio-regenerate">
          {options}
          <button type="button" onClick={generate} className="inline-flex items-center gap-1 rounded-md bg-emerald-700 px-2.5 py-1 text-[12px] font-semibold text-white" data-testid="preportfolio-generate">
            <Sparkles className="h-3 w-3" />{t('orchestrator.preportfolio.regenerateRun', { defaultValue: 'Gerar de novo com estas opções' })}
          </button>
        </div>
      )}
      {board.changed.length > 0 && !board.generation?.running && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-[12.5px] text-amber-900 dark:bg-amber-950/30 dark:text-amber-200" data-testid="preportfolio-changed">
          {t('orchestrator.preportfolio.changed', { defaultValue: '{{count}} propostas iniciais mudaram desde a geração: {{names}}.', count: board.changed.length, names: board.changed.map(nameOf).join(', ') })}
          <button type="button" onClick={refresh} className="rounded-md bg-amber-700 px-2 py-0.5 text-[12px] font-semibold text-white" data-testid="preportfolio-refresh">
            {t('orchestrator.preportfolio.refresh', { defaultValue: 'Atualizar' })}
          </button>
        </div>
      )}
      {progress}
      {confirmMsg && <p className="text-[12.5px] text-emerald-800 dark:text-emerald-300" data-testid="preportfolio-confirm-msg">{confirmMsg}</p>}
      <p className="text-[12.5px]" data-testid="preportfolio-totals">
        {t('orchestrator.preportfolio.totals', {
          defaultValue: '{{n}} projetos · estimativa somada {{range}}',
          n: totals.projects, count: totals.projects,
          range: totals.high ? `${brl(totals.low)}–${brl(totals.high)}` : '—',
        })}
      </p>

      <PreportfolioMap orgs={orgs} groups={groups} />

      <div className="grid grid-cols-1 items-start gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {groups.map((g, gi) => {
          const card = projectCard(g.memberIds, orgs, lang);
          return (
            <div
              key={g.id}
              className={`rounded-xl border bg-card p-3 space-y-2 ${dragging ? 'border-dashed border-emerald-400' : 'border-border/70'}`}
              onDragOver={e => e.preventDefault()}
              onDrop={e => { e.preventDefault(); const id = e.dataTransfer.getData('text/plain'); if (id) move(id, g.id); setDragging(null); }}
              data-testid={`preportfolio-group-${gi}`}
            >
              <div className="flex items-center gap-2">
              <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold text-white" style={{ background: PROJECT_COLORS[gi % PROJECT_COLORS.length] }}>{gi + 1}</span>
              <input
                value={g.title}
                onChange={e => rename(g.id, e.target.value)}
                placeholder={t('orchestrator.preportfolio.namePlaceholder', { defaultValue: 'Nome do projeto' }) as string}
                className="w-full bg-transparent text-[15px] font-semibold outline-none placeholder:font-normal placeholder:text-muted-foreground"
                data-testid={`preportfolio-title-${gi}`}
              />
              </div>
              <p className="text-[12.5px] text-muted-foreground" data-testid={`preportfolio-reason-${gi}`}>{card.reason}</p>
              {(() => {
                const n = narratives[setKey(g.memberIds)];
                if (g.title || !n || n === 'loading' || n === 'empty' || !n.title) return null;
                return (
                  <button type="button" onClick={() => rename(g.id, n.title)} className="text-left text-[12.5px] text-muted-foreground" title={t('orchestrator.preportfolio.useTitle', { defaultValue: 'Usar este nome' }) as string} data-testid={`preportfolio-use-title-${gi}`}>
                    {t('orchestrator.preportfolio.suggestedName', { defaultValue: 'Nome sugerido' })}: <span className="font-semibold text-emerald-800 underline-offset-2 hover:underline dark:text-emerald-300">{n.title}</span>
                  </button>
                );
              })()}
              <ul className="space-y-1.5">
                {g.memberIds.map(id => {
                  const o = byId.get(id);
                  if (!o) return null;
                  return (
                    <li
                      key={id}
                      draggable
                      onDragStart={e => { e.dataTransfer.setData('text/plain', id); setDragging(id); }}
                      onDragEnd={() => setDragging(null)}
                      className="cursor-grab rounded-lg border border-border/70 bg-background px-2.5 py-1.5"
                      data-testid={`preportfolio-org-${id}`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-[13.5px] font-semibold">{o.orgName}</p>
                          <p className="text-[12.5px] text-muted-foreground">
                            {[o.solutionLabel ?? t('orchestrator.preportfolio.noSolution', { defaultValue: 'sem solução' }), o.bairro].filter(Boolean).join(' · ')}
                          </p>
                          {/* What a funding application asks for it: marked, never in the column's total. */}
                          {(o.calls ?? []).map(c => (
                            <p key={c.label + c.title} className="m-0 mt-0.5 text-[10.5px] text-muted-foreground" data-testid={`preportfolio-call-${id}`} title={c.nature.join(' · ')}>
                              <span className="rounded-full bg-amber-100 px-1.5 py-px font-medium text-amber-950 dark:bg-amber-900 dark:text-amber-50">{c.label}</span>{' '}
                              {t('orchestrator.preportfolio.callLine', { defaultValue: '“{{title}}”{{asked}} · fora da soma', title: c.title, asked: c.asked ? ` · ${c.asked}` : '' })}
                            </p>
                          ))}
                          {/* A joint project (J3): one unit; each member's own proposal is background, outside the sum. */}
                          {o.unit?.kind === 'joint' && (
                            <div className="mt-0.5 text-[10.5px] text-muted-foreground" data-testid={`preportfolio-joint-${id}`}>
                              <span className="rounded-full border border-emerald-300 bg-emerald-50 px-1.5 py-px font-medium text-emerald-800 dark:border-emerald-700 dark:bg-emerald-950 dark:text-emerald-200">
                                {t('orchestrator.preportfolio.jointBadge')}
                              </span>{' '}
                              {o.unit.title}
                              <p className="m-0 mt-0.5">
                                {t('orchestrator.preportfolio.jointBackground')}{' '}
                                {o.unit.background.map((b, bi) => (
                                  <span key={b.memberId} data-testid={`preportfolio-background-${b.memberId}`}>
                                    {bi > 0 ? ' · ' : ''}{b.orgName}{b.solutionLabel ? ` (${b.solutionLabel})` : ''}
                                  </span>
                                ))}
                              </p>
                            </div>
                          )}
                        </div>
                        <span className={`shrink-0 rounded-full border px-1.5 py-0.5 text-[10px] ${HORIZON_CLS[o.horizon]}`}>{HORIZON_LABEL[o.horizon][lang]}</span>
                      </div>
                      <select
                        value={g.id}
                        onChange={e => move(id, e.target.value)}
                        className="mt-1 w-full rounded border border-border bg-background px-1 py-0.5 text-[11px] text-muted-foreground"
                        aria-label={t('orchestrator.preportfolio.moveTo', { defaultValue: 'Mover para' }) as string}
                        data-testid={`preportfolio-move-${id}`}
                      >
                        {groups.map((h, hi) => (
                          <option key={h.id} value={h.id}>{`${t('orchestrator.preportfolio.moveTo', { defaultValue: 'Mover para' })}: ${h.title || `${t('orchestrator.preportfolio.project', { defaultValue: 'Projeto' })} ${hi + 1}`}`}</option>
                        ))}
                        <option value="__new">{t('orchestrator.preportfolio.newProject', { defaultValue: 'Mover para: um projeto novo' })}</option>
                      </select>
                    </li>
                  );
                })}
              </ul>
              <details className="border-t border-border/70 pt-2" data-testid={`preportfolio-why-${gi}`}>
                <summary className="cursor-pointer text-[12.5px] font-medium text-muted-foreground hover:text-foreground">{t('projectsPage.groupWhy')}</summary>
                <div className="space-y-2 pt-2">
              {(() => {
                const n = narratives[setKey(g.memberIds)];
                if (n === 'loading') return <p className="flex items-center gap-1 text-[11px] text-muted-foreground"><Loader2 className="h-3 w-3 animate-spin" />{t('orchestrator.preportfolio.writing', { defaultValue: 'escrevendo por que juntas…' })}</p>;
                if (!n || n === 'empty') return null;
                return (
                  <div className="space-y-1 rounded-lg bg-muted/40 px-2.5 py-2 text-[12.5px] leading-relaxed" data-testid={`preportfolio-narrative-${gi}`}>
                    <p>{n.why}</p>
                    {n.synergies.length + n.cautions.length > 0 && <details data-testid={`preportfolio-more-${gi}`}>
                    <summary className="cursor-pointer text-muted-foreground hover:text-foreground">{t('projectsPage.groupMore', { synergies: n.synergies.length, cautions: n.cautions.length })}</summary>
                    {n.synergies.length > 0 && <ul className="list-disc pl-4">{n.synergies.map((x, i) => <li key={i}>{x}</li>)}</ul>}
                    {n.cautions.length > 0 && <ul className="list-disc pl-4 text-amber-800 dark:text-amber-300">{n.cautions.map((x, i) => <li key={i}>{x}</li>)}</ul>}
                    </details>}
                  </div>
                );
              })()}
              {card.censusLine && (
                <p className="text-[11px] leading-snug text-foreground/80" title={card.censusLine.source} data-testid={`preportfolio-census-${gi}`}>
                  {card.censusLine.text} <span className="text-muted-foreground">({card.censusLine.source})</span>
                </p>
              )}
              <div className="flex flex-wrap gap-1.5 text-[11px]" data-testid={`preportfolio-card-${gi}`}>
                {card.riskLabels.length > 0 && <span className="rounded-full border border-sky-200 bg-sky-50 px-2 py-0.5 text-sky-800 dark:bg-sky-950/40 dark:text-sky-300">{card.riskLabels.join(' · ')}</span>}
                <span className="rounded-full border border-border px-2 py-0.5" data-testid={`preportfolio-budget-${gi}`}>{card.budget ? `${brl(card.budget.low)}–${brl(card.budget.high)}` : t('orchestrator.preportfolio.noBudget', { defaultValue: 'sem estimativa' })}</span>
                <span className={`rounded-full border px-2 py-0.5 ${HORIZON_CLS[card.horizon]}`} title={card.slowest ? `${card.slowest.orgName}: ${card.slowest.why.join('; ')}` : ''} data-testid={`preportfolio-horizon-${gi}`}>{card.horizonLabel}</span>
                {card.unpriced.length > 0 && <span className="rounded-full border border-dashed border-border px-2 py-0.5 text-muted-foreground">{t('orchestrator.preportfolio.unpriced', { defaultValue: 'sem valor: {{names}}', names: card.unpriced.join(', ') })}</span>}
                {card.planLinks.length > 0 && (
                  <button type="button" onClick={() => setPlansOpen(p => ({ ...p, [g.id]: !p[g.id] }))} aria-expanded={!!plansOpen[g.id]}
                    className="rounded-full border border-violet-200 bg-violet-50 px-2 py-0.5 text-violet-800 hover:bg-violet-100 dark:bg-violet-950/40 dark:text-violet-300"
                    data-testid={`preportfolio-plans-${gi}`}>
                    {t('orchestrator.preportfolio.plans', { defaultValue: '{{n}} conexões com planos', n: card.planLinks.length, count: card.planLinks.length })} {plansOpen[g.id] ? '▴' : '▾'}
                  </button>
                )}
                {card.unvisited.length > 0 && <span className="rounded-full border border-dashed border-amber-300 px-2 py-0.5 text-amber-800 dark:text-amber-300">{t('orchestrator.preportfolio.unvisited', { defaultValue: 'sem visita: {{n}}', n: card.unvisited.length })}</span>}
                {card.pilotSized.length > 0 && (
                  <span className="rounded-full border border-dashed border-amber-300 px-2 py-0.5 text-amber-800 dark:text-amber-300" data-testid={`preportfolio-pilot-${gi}`}
                    title={t('orchestrator.preportfolio.pilotTitle', { defaultValue: 'Estimado no tamanho dito no Encontro 3 ({{names}}). A medição na visita técnica fecha o tamanho.', names: card.pilotSized.join(', ') }) as string}>
                    {t('orchestrator.preportfolio.pilot', { defaultValue: 'escala piloto: {{n}}', n: card.pilotSized.length })}
                  </span>
                )}
              </div>
              {/* ⚠️ The passages, readable on the board — a count with a hover
                  tooltip meant the Rede's differentiator (Antonia, 13 Oct) could
                  only be shown on paper. Same objects the print renders. */}
              {plansOpen[g.id] && card.planLinks.length > 0 && (
                <ul className="space-y-1.5 rounded-md border border-violet-200 bg-violet-50/50 p-2 text-[11.5px] dark:border-violet-900 dark:bg-violet-950/20" data-testid={`preportfolio-plans-list-${gi}`}>
                  {card.planLinks.map((l, k) => (
                    <li key={`${l.docId}-${k}`} className="space-y-0.5" data-testid="preportfolio-plan-link">
                      <p className="m-0"><span className="font-semibold">{l.title}</span>{l.owner ? <span className="text-muted-foreground"> · {l.owner}</span> : null} <span className="text-muted-foreground">· {l.orgName}</span></p>
                      <p className="m-0">{l.connection}</p>
                      <blockquote className="m-0 border-l-2 border-violet-300 pl-2 italic text-muted-foreground">“{l.passage}”</blockquote>
                    </li>
                  ))}
                </ul>
              )}
                </div>
              </details>
              {/* Sent only to an account that may see it (docs/portfolio-assessment.md). */}
              {g.memberIds.some(id => byId.get(id)?.evidence) && (
                <GroupAssessment index={gi} memberIds={g.memberIds} orgs={orgs} destination={g.destination ?? null}
                  receiver={g.receiver ?? ''} cityContact={g.cityContact ?? ''} records={records ?? {}}
                  onGroup={patch => setGroups(prev => prev.map(x => (x.id === g.id ? { ...x, ...patch } : x)))}
                  onRecord={(key, patch) => setRecords(prev => ({ ...(prev ?? {}), [key]: { ...(prev?.[key] ?? {}), ...patch } }))}
                  onDestination={d => setGroups(prev => prev.map(x => (x.id === g.id ? { ...x, destination: d } : x)))} />
              )}
              {/* Vila Flores's part of the page: the story the numbers cannot tell. */}
              <details className="rounded-lg border border-dashed border-border/70 px-2 py-1" data-testid={`preportfolio-story-${gi}`}>
                <summary className="cursor-pointer text-[11.5px] font-medium text-muted-foreground">
                  {t('orchestrator.preportfolio.storyTitle', { defaultValue: 'História do projeto (Vila Flores)' })}{g.story ? ' ✓' : ''}
                </summary>
                <div className="space-y-1.5 py-1.5">
                  {([
                    ['story', t('orchestrator.preportfolio.story', { defaultValue: 'A história: como essas organizações chegaram até aqui' }), 3],
                    ['learnings', t('orchestrator.preportfolio.learnings', { defaultValue: 'O que a Rede aprendeu nesse caminho' }), 2],
                    ['quote', t('orchestrator.preportfolio.quote', { defaultValue: 'Uma frase de alguém da comunidade (com o nome)' }), 1],
                  ] as const).map(([k, label, rows]) => (
                    <label key={k} className="block text-[11px] text-muted-foreground">
                      {label}
                      <textarea value={(g as any)[k] ?? ''} rows={rows} onChange={e => setText(g.id, k, e.target.value)}
                        className="mt-0.5 w-full rounded border border-border bg-background px-1.5 py-1 text-[12px] text-foreground" data-testid={`preportfolio-${k}-${gi}`} />
                    </label>
                  ))}
                </div>
              </details>
              {onOpenProject && <button type="button" onClick={() => onOpenProject(g.id)} className="inline-flex min-h-8 items-center gap-1 text-[13px] font-semibold text-emerald-700 hover:underline dark:text-emerald-300" data-testid={`preportfolio-open-${gi}`}>{t('projectsHome.openProject')}<ChevronRight className="h-3.5 w-3.5" /></button>}
              {g.projectId && <p className="text-[10.5px] text-emerald-700 dark:text-emerald-400">{t('orchestrator.preportfolio.isProject', { defaultValue: '✓ confirmado como projeto' })}</p>}
            </div>
          );
        })}
        {/* Only while a card is being dragged: "Mover para → um projeto novo" does the same on any screen. */}
        {dragging && (
        <div
          className="flex min-h-[64px] items-center justify-center rounded-xl border border-dashed border-border/70 text-[12px] text-muted-foreground"
          onDragOver={e => e.preventDefault()}
          onDrop={e => { e.preventDefault(); const id = e.dataTransfer.getData('text/plain'); if (id) move(id, '__new'); setDragging(null); }}
          data-testid="preportfolio-new-drop"
        >
          <Plus className="mr-1 h-3.5 w-3.5" />{t('orchestrator.preportfolio.dropNew', { defaultValue: 'Solte aqui para um projeto novo' })}
        </div>
        )}
      </div>
      {tray}
    </section>
  );
}
