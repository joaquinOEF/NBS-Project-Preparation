/**
 * What a group of projects has, what is missing, and what to do next — inside
 * each column of the pre-portfolio board (shared/portfolio-assessment.ts,
 * docs/portfolio-assessment.md).
 *
 * Pure arithmetic over the cards, so it follows a drag at once. Closed by
 * default: the board is where groups are formed, and this is the next step.
 * Every colour has its word beside it, and describes the evidence on record.
 */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { PortfolioOrg } from '@shared/preportfolio';
import {
  assessGroup, recordKey, withRecords, ASSESSMENT_AUDIENCE, DESTINATIONS, REQUIREMENTS_REVIEWED, STATE_LABEL,
  type DestinationId, type EvidenceState, type ProjectRecord, destinationOf,
} from '@shared/portfolio-assessment';

const DOT: Record<EvidenceState, string> = {
  tem: 'bg-emerald-600',
  parte: 'bg-amber-500',
  falta: 'bg-rose-500',
  'sem-registro': 'border border-dashed border-muted-foreground bg-transparent',
};
const SHOWN = 3;
const FIELD = 'mt-0.5 w-full rounded border border-border bg-background px-1 py-0.5 text-[12px] text-foreground';

export function GroupAssessment({ index, memberIds, orgs, destination, onDestination, receiver, cityContact, records, onGroup, onRecord }: {
  index: number;
  memberIds: string[];
  orgs: PortfolioOrg[];
  destination: string | null;
  onDestination: (d: DestinationId | null) => void;
  /** A unit's id, or `ext:` + a partner's name. */
  receiver: string;
  cityContact: string;
  records: Record<string, ProjectRecord>;
  onGroup: (patch: { receiver?: string; cityContact?: string }) => void;
  onRecord: (key: string, patch: ProjectRecord) => void;
}) {
  const { t, i18n } = useTranslation();
  const lang: 'pt' | 'en' = i18n.language?.startsWith('pt') ? 'pt' : 'en';
  const [openCriterion, setOpenCriterion] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const a = assessGroup(memberIds, withRecords(orgs, records), { destination: destinationOf(destination)?.id ?? null, receiver, cityContact, lang });
  const units = memberIds.map(id => orgs.find(o => o.memberId === id)).filter((o): o is PortfolioOrg => !!o);
  const needed = a.priorities.filter(p => p.needed);
  const list = all ? a.priorities : needed.slice(0, SHOWN);

  return (
    <details className="rounded-lg border border-border/70 px-2 py-1" data-testid={`assessment-${index}`}>
      <summary className="cursor-pointer text-[11.5px] font-medium">
        {t('orchestrator.assessment.title')}
        <span className="ml-1.5 text-muted-foreground" data-testid={`assessment-count-${index}`}>{t('orchestrator.assessment.steps', { n: needed.length, count: needed.length })}</span>
      </summary>
      <div className="space-y-2.5 py-2 text-[11.5px] leading-snug">
        {(ASSESSMENT_AUDIENCE as string) === 'oef' && (
          <p className="m-0 text-[11px] text-muted-foreground" data-testid={`assessment-internal-${index}`}>{t('orchestrator.assessment.internal')}</p>
        )}
        <label className="block text-[11px] text-muted-foreground">
          {t('orchestrator.assessment.prepareFor')}
          <select value={a.destination?.id ?? ''} onChange={e => onDestination(destinationOf(e.target.value)?.id ?? null)}
            className="mt-0.5 w-full rounded border border-border bg-background px-1 py-0.5 text-[12px] text-foreground" data-testid={`assessment-destination-${index}`}>
            <option value="">{t('orchestrator.assessment.general')}</option>
            {DESTINATIONS.map(d => <option key={d.id} value={d.id}>{d.label[lang]}</option>)}
          </select>
        </label>
        {a.destination && !REQUIREMENTS_REVIEWED && <p className="m-0 text-[11px] text-muted-foreground">{t('orchestrator.assessment.draftRules')}</p>}

        <ul className="m-0 list-none space-y-1 p-0">
          {a.criteria.map(c => {
            const isOpen = openCriterion === c.id;
            const more = c.measures.length > 0 || c.notes.length > 0;
            return (
              <li key={c.id} data-testid={`assessment-${c.id}-${index}`}>
                <button type="button" disabled={!more} aria-expanded={isOpen} onClick={() => setOpenCriterion(isOpen ? null : c.id)} className="block w-full rounded px-1 py-0.5 text-left hover:bg-muted/50">
                  <span className="flex items-center gap-1.5">
                    <span className="font-semibold">{c.label}</span>
                    {c.state && <span className="inline-flex items-center gap-1 text-[10.5px] text-muted-foreground"><span className={`inline-block h-2 w-2 rounded-full ${DOT[c.state]}`} />{STATE_LABEL[c.state][lang]}</span>}
                    {more && <span className="ml-auto text-[14px] leading-none text-muted-foreground" aria-hidden="true">{isOpen ? '▴' : '▾'}</span>}
                  </span>
                  <span className="block">{c.headline}</span>
                  {/* A funding application says it: beside the reading, never counted in it. */}
                  {c.withCalls.map(x => <span key={x} className="mt-0.5 block border-l-2 border-amber-400 pl-1.5 text-muted-foreground" data-testid={`assessment-calls-${c.id}-${index}`}>{x}</span>)}
                </button>
                {isOpen && (
                  <div className="ml-1 mt-0.5 space-y-1 border-l-2 border-border pl-2">
                    {c.measures.map(m => (
                      <p key={m.id} className="m-0">
                        <span className={`mr-1 inline-block h-2 w-2 rounded-full ${DOT[m.state]}`} />{m.label}: {t('orchestrator.assessment.of', { have: m.have, of: m.of })}
                        {m.missing.length > 0 && <span className="block text-muted-foreground">{t('orchestrator.assessment.missing', { names: m.missing.join(', ') })}</span>}
                        {m.unknown.length > 0 && <span className="block text-muted-foreground">{t('orchestrator.assessment.unknown', { names: m.unknown.join(', ') })}</span>}
                      </p>
                    ))}
                    {c.notes.map(x => <p key={x} className="m-0 text-muted-foreground">{x}</p>)}
                  </div>
                )}
              </li>
            );
          })}
        </ul>

        <div>
          <p className="m-0 mb-1 font-semibold">{t('orchestrator.assessment.next')}</p>
          {a.priorities.length === 0 && <p className="m-0 text-muted-foreground">{t('orchestrator.assessment.nothing')}</p>}
          <ol className="m-0 list-decimal space-y-1.5 pl-4" data-testid={`assessment-priorities-${index}`}>
            {list.map(p => (
              <li key={p.id} data-testid={`assessment-priority-${p.id}`} className={p.needed ? '' : 'text-muted-foreground'}>
                <span className="block font-medium">{p.action}</span>
                <span className="block">{p.gap}</span>
                <span className="block text-muted-foreground">{t('orchestrator.assessment.who', { who: p.who })}{p.needed ? '' : ` ${t('orchestrator.assessment.notAsked')}`}</span>
              </li>
            ))}
          </ol>
          {a.priorities.length > Math.min(SHOWN, needed.length) && (
            <button type="button" onClick={() => setAll(v => !v)} className="mt-1 underline" data-testid={`assessment-all-${index}`}>
              {all ? t('orchestrator.assessment.less') : t('orchestrator.assessment.more', { n: a.priorities.length })}
            </button>
          )}
        </div>

        {/* What happened outside the platform. Filling one closes its step; emptying it opens it again. */}
        <details className="border-t border-border/70 pt-1.5" data-testid={`assessment-record-${index}`}>
          <summary className="cursor-pointer font-semibold">{t('orchestrator.assessment.record')}</summary>
          <div className="space-y-2 pt-1.5 text-[11px] text-muted-foreground">
            <label className="block">
              {t('orchestrator.assessment.cityContact')}
              <input value={cityContact} onChange={e => onGroup({ cityContact: e.target.value })} maxLength={200} className={FIELD} data-testid={`record-contact-${index}`} />
            </label>
            <label className="block">
              {t('orchestrator.assessment.receiver')}
              <select value={receiver.startsWith('ext:') ? 'ext:' : units.some(u => u.memberId === receiver) ? receiver : ''} onChange={e => onGroup({ receiver: e.target.value })} className={FIELD} data-testid={`record-receiver-${index}`}>
                <option value="">{t('orchestrator.assessment.undecided')}</option>
                {units.map(u => <option key={u.memberId} value={u.memberId}>{u.orgName}</option>)}
                <option value="ext:">{t('orchestrator.assessment.partner')}</option>
              </select>
            </label>
            {receiver.startsWith('ext:') && (
              <label className="block">
                {t('orchestrator.assessment.partnerName')}
                <input value={receiver.slice(4)} onChange={e => onGroup({ receiver: `ext:${e.target.value}` })} maxLength={150} className={FIELD} data-testid={`record-partner-${index}`} />
              </label>
            )}
            {units.map(u => {
              const key = recordKey(u), r = records[key] ?? {};
              return (
                <div key={key} className="space-y-1 border-l-2 border-border pl-2">
                  <p className="m-0 font-medium text-foreground">{u.orgName}</p>
                  {!!u.evidence?.approvals?.length && (
                    <label className="block">
                      {t('orchestrator.assessment.permit', { bodies: u.evidence.approvals.join(', ') })}
                      <select value={r.permit ?? ''} onChange={e => onRecord(key, { permit: (e.target.value || undefined) as ProjectRecord['permit'] })} className={FIELD} data-testid={`record-permit-${u.memberId}`}>
                        <option value="">{t('orchestrator.assessment.permitNone')}</option>
                        <option value="requested">{t('orchestrator.assessment.permitRequested')}</option>
                        <option value="given">{t('orchestrator.assessment.permitGiven')}</option>
                      </select>
                    </label>
                  )}
                  <label className="block">
                    {t('orchestrator.assessment.upkeep')}
                    <input value={r.upkeep ?? ''} onChange={e => onRecord(key, { upkeep: e.target.value })} maxLength={200} className={FIELD} data-testid={`record-upkeep-${u.memberId}`} />
                  </label>
                </div>
              );
            })}
          </div>
        </details>
      </div>
    </details>
  );
}
