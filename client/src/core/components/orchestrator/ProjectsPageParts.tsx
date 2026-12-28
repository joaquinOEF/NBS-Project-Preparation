// The frame of the Projects page: what the page does, in three parts, and the
// parts themselves. They open and close in any order, all open to begin with:
// none waits for another, because each network works its own way.

import { useState, type ReactNode } from 'react';
import { ChevronDown, Download, FileText, FolderDown, Users } from 'lucide-react';
import { useTranslation } from 'react-i18next';

type Part = 'gather' | 'form' | 'use';
const store = (id: Part) => `projects-page-closed-${id}`;
const wasClosed = (id: Part) => { try { return localStorage.getItem(store(id)) === '1'; } catch { return false; } };

export function PageSection({ id, title, hint, children }: { id: Part; title: string; hint: string; children: ReactNode }) {
  const [closed, setClosed] = useState(() => wasClosed(id));
  const toggle = () => setClosed(c => { try { localStorage.setItem(store(id), c ? '0' : '1'); } catch { /* private window: it opens next time */ } return !c; });
  return (
    <section id={`projects-${id}`} className="mb-8 scroll-mt-4" data-testid={`projects-${id}`}>
      <button type="button" onClick={toggle} aria-expanded={!closed} className="mb-3 flex w-full items-start justify-between gap-3 border-b pb-2 text-left" data-testid={`projects-${id}-toggle`}>
        <span><span className="block text-[17px] font-semibold">{title}</span><span className="block max-w-[75ch] text-[13px] text-muted-foreground">{hint}</span></span>
        <ChevronDown className={`mt-1 h-4 w-4 shrink-0 text-muted-foreground transition-transform ${closed ? '-rotate-90' : ''}`} />
      </button>
      {/* Hidden, not unmounted: a reading or a report being written goes on while the part is closed. */}
      <div hidden={closed}>{children}</div>
    </section>
  );
}

/** Everything on the page as one folder, for whoever prefers to work outside the platform (docs/call-files.md). */
export function DownloadEverything({ slug }: { slug: string }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language?.startsWith('pt') ? 'pt' : 'en';
  return (
    <div className="mb-4 flex flex-wrap items-start justify-between gap-x-8 gap-y-3 rounded-xl border bg-card p-4 sm:p-5" data-testid="projects-download">
      <div className="min-w-0 flex-1 basis-[280px]">
        <h3 className="text-[15px] font-semibold">{t('projectsPage.zipTitle')}</h3>
        <p className="mt-1 max-w-[70ch] text-[13px] text-muted-foreground">{t('projectsPage.zipText')}</p>
        <p className="mt-1 max-w-[70ch] text-[12.5px] text-muted-foreground">{t('projectsPage.zipNote')}</p>
      </div>
      <a href={`/api/cohort/${slug}/projects.zip?lang=${lang}`} className="inline-flex h-9 items-center gap-1.5 rounded-md bg-emerald-700 px-3 text-[13px] font-semibold text-white hover:bg-emerald-800" data-testid="projects-zip">
        <Download className="h-3.5 w-3.5" />{t('projectsPage.zipButton')}
      </a>
    </div>
  );
}

/** What the page does, with this network's own numbers. It stays, so a new person on the team can read it any day. */
export function HowProjectsForm({ organisations, files, read, created }: { organisations: number; files: number; read: number; created: number }) {
  const { t } = useTranslation();
  const go = (id: Part) => document.getElementById(`projects-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  const parts: Array<{ id: Part; icon: ReactNode; title: string; lines: string[] }> = [
    { id: 'gather', icon: <FileText className="h-5 w-5" />, title: t('projectsPage.gather'), lines: [
      t('projectsPage.nOrgs', { count: organisations }), files ? `${t('projectsPage.nFiles', { count: files })}, ${t('projectsPage.nRead', { count: read })}` : t('projectsPage.noFiles')] },
    { id: 'form', icon: <Users className="h-5 w-5" />, title: t('projectsPage.form'), lines: [t('projectsPage.formHow'), ...(created ? [t('projectsPage.nCreated', { count: created })] : [])] },
    { id: 'use', icon: <FolderDown className="h-5 w-5" />, title: t('projectsPage.use'), lines: [t('projectsPage.useHow')] },
  ];
  return (
    <section className="mb-8 rounded-xl border bg-card p-4 sm:p-5" data-testid="projects-how">
      <h3 className="text-[16px] font-semibold">{t('projectsPage.how')}</h3>
      <p className="max-w-[80ch] text-[13px] text-muted-foreground">{t('projectsPage.howText')}</p>
      <div className="mt-3 grid gap-3 md:grid-cols-3">
        {parts.map(p => (
          <button key={p.id} type="button" onClick={() => go(p.id)} className="flex items-start gap-3 rounded-lg border bg-background p-3 text-left transition-colors hover:bg-muted/50" data-testid={`projects-how-${p.id}`}>
            <span className="mt-0.5 text-emerald-700 dark:text-emerald-300">{p.icon}</span>
            <span className="text-[13px]"><span className="block font-semibold">{p.title}</span>{p.lines.map(l => <span key={l} className="block text-muted-foreground">{l}</span>)}</span>
          </button>
        ))}
      </div>
    </section>
  );
}
