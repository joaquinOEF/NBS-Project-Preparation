// The first screen of Projetos: three things to do, one card per project.
// What each card says is decided in shared/project-view.ts; nothing here waits
// on a model. docs/projects.md → "The Projects page".
import { ArrowRight, ChevronRight, CloudRain, Download, FileText, FolderPlus, HandCoins, Heart, Layers, MapPin, Mountain, Search, Sun, Users } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { moneyFacts, moneyLine, needLine, nextStep, sceneFor, wantLine, type Lang, type OrgFacts, type ProjectGroup } from '@shared/project-view';
import { ProjectScene } from './ProjectScene';

export interface ProjectPages { projects: ProjectGroup[]; orgs: OrgFacts[]; alone: string[]; running: boolean; language: Lang }
export type ProjectsPart = 'home' | 'gather' | 'form' | 'find' | 'use' | 'project';

export const orgsOf = (d: ProjectPages, p: ProjectGroup) => p.memberIds.map(id => d.orgs.find(o => o.memberId === id)).filter((o): o is OrgFacts => !!o);
export const NEED_ICON = { flood: CloudRain, heat: Sun, landslide: Mountain } as const;

function Tile({ icon: Icon, title, hint, onClick, testId }: { icon: typeof Users; title: string; hint: string; onClick: () => void; testId: string }) {
  return (
    <button type="button" onClick={onClick} data-testid={testId} className="group flex min-h-[76px] flex-col items-center gap-2 rounded-xl border bg-card p-3 text-center sm:flex-row sm:gap-3.5 sm:p-4 sm:text-left shadow-sm transition hover:border-emerald-600/50 hover:shadow focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-700">
      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-emerald-100/70 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300"><Icon className="h-5 w-5" /></span>
      <span className="min-w-0"><span className="block text-[13.5px] font-semibold leading-snug sm:text-[15px]">{title}</span><span className="hidden text-[13px] leading-snug text-muted-foreground sm:block">{hint}</span></span>
    </button>
  );
}

function ProjectCard({ p, orgs, lang, onOpen }: { p: ProjectGroup; orgs: OrgFacts[]; lang: Lang; onOpen: () => void }) {
  const { t } = useTranslation();
  const need = needLine(orgs, lang), step = nextStep(orgs, !!p.joint);
  const NeedIcon = need.hazard ? NEED_ICON[need.hazard] : MapPin;
  const names = orgs.map(o => o.orgName);
  const line = (Icon: typeof Heart, color: string, text: string, testId: string) => (
    <li className="flex items-start gap-2.5"><Icon className={`mt-0.5 h-[17px] w-[17px] shrink-0 ${color}`} aria-hidden="true" /><span data-testid={testId}>{text}</span></li>
  );
  return (
    <button type="button" onClick={onOpen} data-testid={`project-tile-${p.id}`} className="group flex flex-col overflow-hidden rounded-xl border bg-card text-left shadow-sm transition hover:border-emerald-600/50 hover:shadow-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-700">
      <ProjectScene scene={sceneFor(orgs)} className="block aspect-[400/170] w-full" />
      <span className="flex flex-1 flex-col p-4">
        <span className="text-[16px] font-semibold leading-snug" data-testid="project-tile-title">{p.title}</span>
        <span className="mt-0.5 text-[13px] text-muted-foreground" title={names.join(', ')}>{names.length > 3 ? t('projectsHome.andMore', { names: names.slice(0, 2).join(', '), count: names.length - 2 }) : names.join(', ')}</span>
        <ul className="mb-4 mt-3 space-y-2 text-[13.5px] leading-snug">
          {line(Heart, 'text-orange-700 dark:text-orange-400', wantLine(p, orgs, lang), 'tile-want')}
          {line(NeedIcon as typeof Heart, 'text-sky-700 dark:text-sky-400', need.text, 'tile-need')}
          {line(HandCoins, 'text-amber-700 dark:text-amber-400', moneyLine(moneyFacts(p, orgs), orgs.length, lang), 'tile-money')}
        </ul>
        <span className="mt-auto flex items-center justify-between gap-2 border-t pt-3 text-[13.5px] font-semibold text-emerald-700 dark:text-emerald-300" data-testid="tile-next">
          <span>{t(`projectsHome.step.${step.id}` as 'projectsHome.step.place')}{step.who.length > 0 && <span className="block text-[12.5px] font-normal text-muted-foreground">{step.who.length === 1 ? step.who[0].orgName : t('projectsHome.groups', { count: step.who.length })}</span>}</span><ChevronRight className="h-4 w-4 shrink-0 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
        </span>
      </span>
    </button>
  );
}

export function ProjectsHome({ data, failed, onRetry, slug, lang, applications, onPart, onProject }: {
  data: ProjectPages | null; failed: boolean; onRetry: () => void; slug: string; lang: Lang;
  applications: Array<{ id: string; label: string; projects: number }>; onPart: (p: ProjectsPart, anchor?: string) => void; onProject: (id: string) => void;
}) {
  const { t } = useTranslation();
  const alone = data?.alone.length ?? 0;
  const some = !!data?.projects.length;
  const row = 'flex w-full flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3.5 text-left text-[14px] transition-colors hover:bg-muted/40';
  const go = 'ml-auto inline-flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-300';
  return (
    <div data-testid="projects-home">
      <div className="mb-6 grid grid-cols-2 gap-2 sm:gap-3 xl:grid-cols-4">
        <Tile icon={FolderPlus} title={t('projectsPage.gather')} hint={t('projectsHome.gatherHint')} onClick={() => onPart('gather')} testId="projects-go-gather" />
        <Tile icon={Users} title={t('projectsHome.form')} hint={!some ? t('projectsHome.formFirst') : alone ? t('projectsHome.alone', { count: alone }) : t('projectsHome.formHint')} onClick={() => onPart('form')} testId="projects-go-form" />
        <Tile icon={Search} title={t('opportunities.title')} hint={t('opportunities.hint')} onClick={() => onPart('find')} testId="projects-go-find" />
        <Tile icon={Download} title={t('projectsPage.use')} hint={t('projectsHome.useHint')} onClick={() => onPart('use')} testId="projects-go-use" />
      </div>

      {!data && !failed && <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" aria-busy="true" data-testid="projects-home-loading">{[0, 1, 2].map(i => <div key={i} className="h-[360px] animate-pulse rounded-xl border bg-card/60" />)}</div>}
      {failed && !data && <p className="rounded-xl border bg-card p-5 text-[14px]" role="alert">{t('projectsHome.failed')} <button type="button" onClick={onRetry} className="font-semibold text-emerald-700 underline underline-offset-2">{t('projectsHome.retry')}</button></p>}

      {data && !some && (
        <div className="overflow-hidden rounded-xl border bg-card sm:flex" data-testid="projects-home-empty">
          <ProjectScene scene="people" className="block h-[150px] w-full sm:h-auto sm:w-[300px]" />
          <div className="p-5 sm:p-6">
            <h3 className="text-[17px] font-semibold">{t('projectsHome.emptyTitle')}</h3>
            <p className="mt-1 max-w-[52ch] text-[14px] text-muted-foreground">{t('projectsHome.emptyText')}</p>
            <button type="button" onClick={() => onPart('form')} className="mt-4 inline-flex min-h-10 items-center gap-1.5 rounded-md bg-emerald-700 px-4 text-[14px] font-semibold text-white hover:bg-emerald-800" data-testid="projects-home-start">{t('projectsHome.emptyButton')}<ArrowRight className="h-4 w-4" /></button>
          </div>
        </div>
      )}
      {data && some && <div className={`grid gap-4 sm:grid-cols-2 ${data.projects.length === 4 ? 'xl:grid-cols-4' : 'lg:grid-cols-3'}`} data-testid="projects-home-cards">{data.projects.map(p => <ProjectCard key={p.id} p={p} orgs={orgsOf(data, p)} lang={lang} onOpen={() => onProject(p.id)} />)}</div>}

      {data && (some || applications.length > 0) && (
        <div className="mt-6 divide-y overflow-hidden rounded-xl border bg-card">
          {applications.map(a => (
            <button key={a.id} type="button" onClick={() => onPart('gather', 'applications')} className={row} data-testid="projects-row-application">
              <FileText className="h-[18px] w-[18px] shrink-0 text-amber-700 dark:text-amber-400" aria-hidden="true" /><span><b>{t('projectsHome.application', { label: a.label })}</b> <span className="text-muted-foreground">{t('projectsHome.applicationText', { count: a.projects })}</span></span>
              <span className={go}>{t('projectsHome.open')}<ChevronRight className="h-4 w-4" aria-hidden="true" /></span>
            </button>
          ))}
          {some && data.projects.some(p => p.from === 'board') && (
            <a href={`/api/cohort/${slug}/preportfolio/print`} target="_blank" rel="noreferrer" className={row} data-testid="projects-row-together">
              <Layers className="h-[18px] w-[18px] shrink-0 text-sky-700 dark:text-sky-400" aria-hidden="true" /><span><b>{t('projectsHome.together')}</b> <span className="text-muted-foreground">{t('projectsHome.togetherText')}</span></span>
              <span className={go}>{t('projectsHome.openPdf')}<ChevronRight className="h-4 w-4" aria-hidden="true" /></span>
            </a>
          )}
        </div>
      )}
    </div>
  );
}
