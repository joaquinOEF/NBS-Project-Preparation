// The frame of the Projects page: its three working screens, reached from the
// first one in any order, because each network works its own way.

import type { ReactNode } from 'react';
import { ArrowLeft, Download } from 'lucide-react';
import { useTranslation } from 'react-i18next';

export function PartScreen({ id, shown, title, hint, onBack, children }: { id: 'gather' | 'form' | 'find' | 'use'; shown: boolean; title: string; hint: string; onBack: () => void; children: ReactNode }) {
  const { t } = useTranslation();
  // Hidden, not unmounted: a reading or a report being written goes on while another screen shows.
  return (
    <section id={`projects-${id}`} hidden={!shown} data-testid={`projects-${id}`}>
      <button type="button" onClick={onBack} className="inline-flex min-h-9 items-center gap-1.5 text-[14px] font-semibold text-emerald-700 hover:underline dark:text-emerald-300" data-testid={`projects-${id}-back`}><ArrowLeft className="h-4 w-4" />{t('projectsPage.title')}</button>
      <h2 className="mt-1 text-[24px] font-semibold tracking-tight">{title}</h2>
      <p className="mb-5 max-w-[75ch] text-[14.5px] text-muted-foreground">{hint}</p>
      {children}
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
