import { test, expect } from '@playwright/test';
import { openProjects } from './helpers/projectsPage';
import { randomUUID } from 'node:crypto';
import { TestApi } from './helpers/testApi';
import { analyseSynergies, synergyFactsFrom, type SynergyMember } from '../shared/w3-synergies';
import { E3_QUESTIONNAIRE, askCopyFor, sectionsFieldReader } from '../shared/cbo-questionnaire';
import { analysisForModel, shapeNarrative } from '../server/services/synergyReport';

// COHORT SYNERGIES — the grouping pass behind the "mapear sinergias" button.
//
// The report this replaces was written by hand for ten organisations on 21
// August. Reading it back is what settled the taxonomy, and these tests pin the
// parts of it a naive implementation would lose.

const m = (over: Partial<SynergyMember> & { id: string; orgName: string }): SynergyMember => ({
  bairro: null, siteName: null, hasSite: false, tenure: null, currentUse: null, worry: null,
  familias: [], solutions: [], roles: [], priorCollaboration: null, priorCollaborationDetail: null,
  nbsExperience: null, fundingScale: null, biggestBudget: null, maturityScore: 0, verdict: null,
  studyNeeds: [], bodies: [], docCount: 0, started: true,
  ownWords: { story: null, whyHere: null, baseline: null }, docs: [], correctionsPt: null, approvalInstruments: [], fundingOpen: [], fundingBlocked: [], photoNotesPt: [],
  ...over,
});

// The real cohort, reduced to what the grouping reads.
const REDE: SynergyMember[] = [
  m({ id: 'ksa', orgName: 'Ksa Rosa', bairro: 'Floresta', hasSite: true, siteName: 'Voluntários da Pátria 1039',
      tenure: 'private-owned', worry: 'alagamento', familias: ['agricultura-urbana', 'encostas-e-solo', 'recuperacao-ecossistemas'],
      roles: ['Testar em escala piloto'], nbsExperience: 'yes', fundingScale: 'funded', maturityScore: 9, docCount: 6 }),
  m({ id: 'coop20', orgName: 'COOP20', bairro: 'Floresta', hasSite: true, siteName: 'Garagem Popéia',
      tenure: 'private-owned', worry: 'alagamento', familias: ['aguas-pluviais', 'verde-urbano', 'agricultura-urbana'],
      roles: ['Executar / implementar', 'Escrever o projeto', 'Receber e administrar recursos'],
      priorCollaboration: 'sim', priorCollaborationDetail: 'já fez projeto com a Ksa Rosa',
      nbsExperience: 'yes', fundingScale: 'funded', maturityScore: 8, docCount: 0 }),
  m({ id: 'mistura', orgName: 'Misturaí', bairro: 'Santana', hasSite: true, siteName: 'Horta Planetária',
      tenure: 'public-informal', worry: 'heat', familias: [], nbsExperience: 'yes',
      fundingScale: 'funded', maturityScore: 6, docCount: 0 }),
  m({ id: 'periferia', orgName: 'Periferia Feminista', bairro: 'Morro da Cruz', worry: 'enxurrada',
      maturityScore: 3, docCount: 0 }),
  m({ id: 'sdv', orgName: 'SDV Reciclando', bairro: 'Agronomia', worry: 'enxurrada',
      nbsExperience: 'yes', maturityScore: 4, docCount: 0 }),
  m({ id: 'vitoria', orgName: 'Associação Vitória', bairro: 'Ilha do Pavão', started: false }),
];

test.describe('the grouping is derived, and it groups on three axes', () => {
  const a = analyseSynergies(REDE);

  test('territory is not the only axis — the hand-written report used three', () => {
    // Grouping only by bairro would have found Floresta and stopped, losing
    // both of the other two clusters the coordination actually planned around.
    const axes = new Set(a.groups.map(g => g.axis));
    expect(axes.has('territory'), 'Floresta: Ksa Rosa + COOP20').toBe(true);
    expect(axes.has('mechanism'), 'Morro da Cruz + Agronomia share enxurrada, not a border').toBe(true);
  });

  test('the mechanism grouping crosses territories, which is its whole point', () => {
    const mech = a.groups.find(g => g.axis === 'mechanism')!;
    expect(mech.memberIds.sort()).toEqual(['periferia', 'sdv']);
    // "água em alta velocidade… pede soluções distintas das de alagamento em
    // área plana" — the reason has to be on the grouping, not in a comment.
    expect(mech.becausePt.join(' ')).toMatch(/encosta|enxurrada|alta velocidade/i);
  });

  test('a mechanism shared inside one bairro is not a second grouping', () => {
    // Ksa Rosa and COOP20 both name alagamento, but they are already grouped by
    // territory — repeating them as a "mechanism" cluster would inflate the
    // report with the same pair twice.
    const flat = a.groups.filter(g => g.axis === 'mechanism' && g.key.includes('plana'));
    expect(flat).toHaveLength(0);
  });

  test('complementarity is reported, not just overlap', () => {
    // Two orgs wanting the same thing is duplication; two covering different
    // halves is a cluster. The report said exactly this about Floresta.
    const floresta = a.groups.find(g => g.axis === 'territory')!;
    const text = floresta.complementsPt.join(' ');
    expect(text).toMatch(/em comum/i);
    expect(text).toMatch(/complementar/i);
    expect(floresta.becausePt.join(' ')).toMatch(/colabora/i);
  });

  test('organisations with no data are counted, never grouped', () => {
    // A cluster built on an empty record is an invention.
    expect(a.members.map(x => x.id)).not.toContain('vitoria');
    const notStarted = a.transversal.find(t => t.kind === 'not-started')!;
    expect(notStarted.memberIds).toEqual(['vitoria']);
    expect(a.gapsPt.join(' ')).toMatch(/sem nenhum dado/i);
  });

  test('the gaps are stated before any conclusion about the network', () => {
    // Three of the ten had nothing at all. A partial reading presented as
    // complete is a lie, and the hand-written report leads with this.
    expect(a.gapsPt.length).toBeGreaterThan(2);
    expect(a.gapsPt.join(' ')).toMatch(/sem local marcado/i);
    // The risk caveat rides along every time.
    // The report shows no risk index, so it no longer caveats one (10 Nov 2026).
    expect(a.gapsPt.join(' ')).not.toMatch(/médias de bairro|índices de risco/i);
  });

  test('transversal roles do not depend on geography', () => {
    const kinds = a.transversal.map(t => t.kind);
    expect(kinds).toContain('technical-anchor');
    expect(kinds).toContain('can-hold-funds');
    expect(kinds).toContain('no-site-yet');
  });

  test('pooling is what the programme can do that an organisation cannot', () => {
    const withStudies = analyseSynergies([
      ...REDE,
      m({ id: 'a1', orgName: 'A', bairro: 'X', studyNeeds: ['um teste de infiltração do solo'], bodies: ['SMAMUS', 'DMAE'] }),
      m({ id: 'b1', orgName: 'B', bairro: 'Y', studyNeeds: ['um teste de infiltração do solo'], bodies: ['SMAMUS'] }),
    ]);
    // One org hiring one geotechnical engineer is expensive; a cohort
    // commissioning several at once is a procurement.
    expect(withStudies.pooledStudies[0].memberIds.sort()).toEqual(['a1', 'b1']);
    expect(withStudies.pooledBodies.find(p => p.body === 'SMAMUS')!.memberIds).toHaveLength(2);
  });

  test('a cohort this size still produces a readable common denominator', () => {
    expect(a.commonPt.length).toBeGreaterThan(0);
    expect(a.commonPt.join(' ')).toMatch(/organizações/);
  });
});

// ⚠️ EXCLUSION-NEEDS-A-SWITCH. The column and the filter shipped without any
// way to set the flag — no endpoint, no control, no rule — so Vila Flores's own
// test organisation appeared in the report as a real member of the network. A
// half-built guard is worse than none: it reads as handled.

// ⚠️ SELF-POOLING. Pooling counted an organisation once per matching entry
// rather than once per organisation, so an org carrying two solutions that need
// the same thing pooled with ITSELF — printed as "Org A, Org A" and counted in
// the banner's one number that means money. The flow actively offers that
// second solution, and four of the slope solutions share a single requirement.

test.describe('pooling is between organisations, never inside one', () => {
  test('two solutions needing the same study do not make a cluster of one', () => {
    const twoSolutions = analyseSynergies([
      m({ id: 'a', orgName: 'A', bairro: 'X',
          studyNeeds: ['um responsável técnico com ART', 'um responsável técnico com ART'],
          bodies: ['SMAMUS', 'SMAMUS'] }),
      m({ id: 'b', orgName: 'B', bairro: 'Y' }),
      m({ id: 'c', orgName: 'C', bairro: 'Z' }),
    ]);
    expect(twoSolutions.pooledStudies, 'one org is not a joint procurement').toEqual([]);
    expect(twoSolutions.pooledBodies).toEqual([]);
  });

  test('the same need across two organisations still pools, once each', () => {
    const shared = analyseSynergies([
      m({ id: 'a', orgName: 'A', bairro: 'X',
          studyNeeds: ['uma avaliação geotécnica', 'uma avaliação geotécnica'] }),
      m({ id: 'b', orgName: 'B', bairro: 'Y', studyNeeds: ['uma avaliação geotécnica'] }),
      m({ id: 'c', orgName: 'C', bairro: 'Z' }),
    ]);
    expect(shared.pooledStudies[0].memberIds).toEqual(['a', 'b']);
  });
});

// ⚠️ MUTIRÃO-FOR-EVERYONE. The maintenance question presumed a work party for
// every organisation, including the one that had answered "empresa contratada"
// one beat earlier. The branch belongs in the manifest, where askEnum reads it
// — the engine's own string is a fallback that never wins.

test.describe('the maintenance question matches how the thing gets built', () => {
  const copyFor = (model: string) =>
    askCopyFor(
      E3_QUESTIONNAIRE,
      'who_maintains',
      sectionsFieldReader({ intervention_type: { fields: { construction_model: { value: model } } } } as any, E3_QUESTIONNAIRE.sectionId),
      'pt',
    );

  test('a hired contractor is never asked about a mutirão', () => {
    expect(copyFor('contratada')).toMatch(/empresa entregar a obra/i);
    expect(copyFor('contratada')).not.toMatch(/mutirão/i);
    expect(copyFor('parceria')).not.toMatch(/mutirão/i);
  });

  test('a mutirão still hears its own word', () => {
    expect(copyFor('mutirao')).toMatch(/mutirão/i);
    expect(copyFor('mista')).toMatch(/mutirão/i);
  });

  test('the default presumes nothing', () => {
    expect(copyFor('')).toMatch(/a obra terminar/i);
    expect(copyFor('indefinido')).not.toMatch(/mutirão/i);
  });
});

test.describe('keeping a test organisation out of the analysis', () => {
  test.use({ locale: 'pt-BR' });

  test('the flag can actually be set, and it changes the report', async ({ page }) => {
    const api = new TestApi(page.request);
    test.skip(!(await api.ping()).fakeModel, 'needs the fake model');

    const cohort = (await api.createCohort(`Excl ${randomUUID().slice(0, 6)}`)).cohort;
    await api.createCoordinator({
      email: `excl-${randomUUID()}@e2e.test`, password: 'pw-123456', cohortId: cohort.id,
    });
    // The slug that guards the member routes belongs to the COHORT, not the
    // coordinator — /api/cohort/:coordinatorSlug/member/…
    const slug = cohort.coordinatorSlug;

    const real = (await api.inviteMember(cohort.id, { orgName: 'Ksa Rosa', neighborhood: 'Floresta', withSession: true })).member;
    const test_ = (await api.inviteMember(cohort.id, { orgName: 'Vila Flores', neighborhood: 'Floresta', withSession: true })).member;
    for (const m of [real, test_]) {
      await api.seedState(m.cboStateId, {
        phase: 3, language: 'pt',
        sections: [
          { sectionId: 'intervention_site', field: 'bairro', value: 'Floresta' },
          { sectionId: 'intervention_site', field: 'site_worry', value: 'alagamento' },
        ],
      });
    }

    // Both in: Floresta groups them together.
    await page.request.post(`/api/cohort/${cohort.id}/synergies`);
    await expect.poll(async () => {
      const r = await (await page.request.get(`/api/cohort/${cohort.id}/synergies`)).json();
      return r.status;
    }, { timeout: 60_000 }).toBe('done');
    const before = await (await page.request.get(`/api/cohort/${cohort.id}/synergies`)).json();
    expect(before.report.analysis.members.map((m: any) => m.orgName)).toContain('Vila Flores');

    // Flip the switch — the thing that did not exist.
    const patch = await page.request.patch(`/api/cohort/${slug}/member/${test_.id}/portfolio`, {
      data: { exclude: true },
    });
    expect(patch.ok()).toBe(true);

    await page.request.post(`/api/cohort/${cohort.id}/synergies`);
    await expect.poll(async () => {
      const r = await (await page.request.get(`/api/cohort/${cohort.id}/synergies`)).json();
      return r.report?.analysis?.members?.some((m: any) => m.orgName === 'Vila Flores') === false ? 'gone' : 'still';
    }, { timeout: 60_000 }).toBe('gone');

    // It leaves the ANALYSIS, never the roster — a coordinator who cannot see
    // their own test org on the board is worse off, not better.
    await page.goto('/orchestrator');
    await expect(page.getByTestId(`card-orchestrator-project-${test_.id}`)).toBeVisible({ timeout: 30_000 });
    // The synergy reading lives with the projects.
    await openProjects(page, 'use');
    await expect(page.getByTestId('synergy-excluded')).toContainText('fora desta análise');
  });
});

// ⚠️ ONE-ORG-LINE-KILLS-THE-NARRATIVE. Live, on a real cohort: the model
// returned four programme lines where the third named one organisation. The
// schema said `orgNames.min(2)`, so Zod rejected the whole reply, the exception
// discarded it, and the coordinator got "a leitura automática falhou desta vez"
// — losing three usable lines and the portfolio thread to a single over-eager
// sentence, on the artefact the in-person meeting is built around.
//
// The rules did not change. Where they run did: parse loosely, enforce in code,
// so a bad element is dropped instead of taking the answer with it.

test.describe('a bad line is dropped, never fatal', () => {
  const line = (namePt: string, orgNames: string[]) => ({
    namePt, orgNames, rationalePt: 'porque sim', whyItMattersPt: 'importa',
  });
  const raw = (lines: any[], thread = 'o fio condutor') => ({
    portfolioThreadPt: thread, lines, questionsForTheRoomPt: ['e agora?'],
  });

  test('the line with one organisation goes; the other three stay', () => {
    const out = shapeNarrative(raw([
      line('Eixo A', ['Ksa Rosa', 'COOP20']),
      line('Eixo B', ['Misturaí', 'SDV Reciclando']),
      line('Eixo C', ['Periferia Feminista']),
      line('Eixo D', ['Ksa Rosa', 'Misturaí']),
    ]), ['Ksa Rosa', 'COOP20', 'Misturaí', 'SDV Reciclando', 'Periferia Feminista'])!;
    expect(out.lines.map(l => l.namePt)).toEqual(['Eixo A', 'Eixo B', 'Eixo D']);
    expect(out.portfolioThreadPt, 'the thread survives too').toBe('o fio condutor');
  });

  test('an organisation that is not in this cohort is not in the line', () => {
    const out = shapeNarrative(raw([
      line('Eixo A', ['Ksa Rosa', 'Instituto Inventado', 'COOP20']),
    ]), ['Ksa Rosa', 'COOP20'])!;
    expect(out.lines[0].orgNames).toEqual(['Ksa Rosa', 'COOP20']);
  });

  test('a line left with one real organisation is no longer a line', () => {
    const out = shapeNarrative(raw([
      line('Eixo A', ['Ksa Rosa', 'Instituto Inventado']),
    ]), ['Ksa Rosa', 'COOP20'])!;
    expect(out.lines).toEqual([]);
    // The thread is still worth printing, so this is not a failure.
    expect(out.portfolioThreadPt).toBe('o fio condutor');
  });

  test('six lines are capped, not rejected', () => {
    const many = Array.from({ length: 6 }, (_, i) => line(`Eixo ${i}`, ['Ksa Rosa', 'COOP20']));
    expect(shapeNarrative(raw(many), ['Ksa Rosa', 'COOP20'])!.lines).toHaveLength(4);
  });

  test('nothing left and nothing to say is an honest absence', () => {
    expect(shapeNarrative(raw([line('Eixo A', ['Ninguém'])], '  '), ['Ksa Rosa'])).toBeNull();
  });
});

// ── What an organisation actually said reaches the pass that pools ──────────
// ⚠️ SynergyFacts was written before the dig existed, so three questions
// written for one organisation and answered in the room reached its own
// document and NOTHING here. The pass whose entire job is finding what a cohort
// has in common could see "alagamento" and never "a escola está sem zelador
// desde 2023, quem desentope somos nós" — which is the sentence that puts two
// organisations in the same conversation.

test.describe('the synergy facts carry what the workshop got out of the room', () => {
  const sections = (over: Record<string, Record<string, string>> = {}) => {
    const mk = (fields: Record<string, string>) => ({
      fields: Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, { value: v }])),
    });
    return {
      org_profile: mk({ org_name: 'CEA Bom Jesus', ...(over.org_profile ?? {}) }),
      intervention_site: mk({
        bairro: 'Partenon', site_name: 'Colégio Caldas Junior', site_worry: 'enxurrada',
        site_area_m2: '2900', land_tenure: 'formal-agreement',
        ...(over.intervention_site ?? {}),
      }),
      intervention_type: mk({
        chosen_solutions: 'biovaletas',
        detail_answer: 'Mais barro, a água empoça',
        dig_json: JSON.stringify([{
          id: 'd1', round: 1, feeds: 'operacao', sourceKind: 'answer',
          basedOn: 'os ralos entopem',
          askPt: 'Quem desentope?', askEn: 'Who unblocks them?',
          notePt: 'A manutenção dos ralos é feita por {answer}, conforme informado pela organização.',
          noteEn: 'The drains are cleared by {answer}, as the organisation reports.',
          answer: 'a própria equipe da organização, porque a escola está sem zelador desde 2023',
        }]),
        ...(over.intervention_type ?? {}),
      }),
      impact_monitoring: mk({ baseline_condition: 'Hoje é tudo concreto.', ...(over.impact_monitoring ?? {}) }),
      operations_sustain: mk({}),
    } as any;
  };

  test('the dig answers arrive, in the document’s own register', () => {
    const f = synergyFactsFrom(sections());
    expect(f.ownWords.dug).toHaveLength(1);
    expect(f.ownWords.dug[0]).toContain('sem zelador desde 2023');
    // Third person, because this text is quoted into a report a room reads —
    // the same rendering the organisation's own document uses, so the two
    // cannot disagree about what was said.
    expect(f.ownWords.dug[0]).toContain('A manutenção dos ralos é feita por');
    expect(f.ownWords.dug[0]).not.toMatch(/\bvocês\b/i);
  });

  test('the decisive detail and the drawn area arrive too', () => {
    const f = synergyFactsFrom(sections());
    expect(f.ownWords.detail).toBe('Mais barro, a água empoça');
    // A cohort's total footprint is a fact about the cohort, and it was on
    // every record already.
    expect(f.areaM2).toBe(2900);
  });

  test('an organisation that answered none of it carries nothing, not nulls in a list', () => {
    const f = synergyFactsFrom(sections({ intervention_type: { chosen_solutions: 'biovaletas', dig_json: '', detail_answer: '' } }));
    expect(f.ownWords.dug).toEqual([]);
    expect(f.ownWords.detail).toBeNull();
  });

  test('a skipped dig question is not an answer', () => {
    // "" means asked and skipped; "não sei" is a finding for the coordination,
    // not a sentence for a report.
    const skipped = JSON.stringify([
      { id: 'a', round: 1, feeds: 'problema', sourceKind: 'answer', basedOn: 'x',
        askPt: 'q?', askEn: 'q?', notePt: 'X {answer}.', noteEn: 'X {answer}.', answer: '' },
      { id: 'b', round: 1, feeds: 'problema', sourceKind: 'answer', basedOn: 'x',
        askPt: 'q?', askEn: 'q?', notePt: 'Y {answer}.', noteEn: 'Y {answer}.', answer: 'não sei' },
    ]);
    const f = synergyFactsFrom(sections({ intervention_type: { chosen_solutions: 'biovaletas', dig_json: skipped } }));
    expect(f.ownWords.dug).toEqual([]);
  });

  test('and they reach the block the model actually reads', () => {
    const f = synergyFactsFrom(sections());
    const member: SynergyMember = {
      id: 'm1', orgName: 'CEA Bom Jesus', bairro: 'Partenon', siteName: f.siteName,
      hasSite: f.hasSite, tenure: f.tenure, currentUse: f.currentUse, worry: 'enxurrada',
      familias: f.familias, solutions: f.solutions, roles: f.roles,
      priorCollaboration: null, priorCollaborationDetail: f.priorCollaborationDetail,
      nbsExperience: f.nbsExperience, fundingScale: f.fundingScale, biggestBudget: f.biggestBudget,
      maturityScore: 12, verdict: 'needs_study', studyNeeds: f.studyNeeds, bodies: f.bodies,
      docCount: 0, ownWords: f.ownWords, areaM2: f.areaM2, correctionsPt: f.correctionsPt,
      docs: [], approvalInstruments: f.approvalInstruments, fundingOpen: f.fundingOpen,
      fundingBlocked: f.fundingBlocked, photoNotesPt: f.photoNotesPt, started: true,
    } as any;
    const block = analysisForModel(analyseSynergies([member]));
    expect(block).toContain('sem zelador desde 2023');
    expect(block).toContain('o detalhe que decide');
    expect(block).toContain('2.900 m²');
  });
});

test.describe('a sentence the coordination’s table does not support is dropped, the rest stands', () => {
  test('one bad sentence costs one sentence', async () => {
    const { checkCrossClaims } = await import('../server/services/synergyReport');
    const cross: any = {
      items: [{ id: 'teto-verde', name: 'Teto verde' }, { id: 'compostagem', name: 'Compostagem' }],
      orgs: [{ memberId: 'a', name: 'Associação Aurora', has: [], wants: ['teto-verde'], onPlatform: [] }, { memberId: 'b', name: 'Coletivo Beira-Rio', has: ['compostagem'], wants: [], onPlatform: [] }],
      versus: [],
    };
    const analysis: any = { members: [{ id: 'a', solutions: [], tested: [] }, { id: 'b', solutions: [], tested: [] }] };
    const out = checkCrossClaims({
      portfolioThreadPt: 'A rede trabalha com água e calor. Segundo a planilha da coordenação, o Coletivo Beira-Rio quer teto verde.',
      lines: [{ namePt: 'Calor', orgNames: ['Associação Aurora', 'Coletivo Beira-Rio'], rationalePt: 'Segundo a planilha da coordenação, a Associação Aurora quer teto verde. O Coletivo Beira-Rio já tem compostagem, segundo a planilha.', whyItMattersPt: 'Uma compra só.' }],
      questionsForTheRoomPt: ['Segundo a planilha, a Associação Aurora já tem compostagem — pode mostrar?', 'Faz sentido para vocês?'],
      tensionsPt: [], sequencingPt: [],
    }, cross, analysis);
    expect(out.portfolioThreadPt).toBe('A rede trabalha com água e calor.');
    expect(out.lines[0].rationalePt).toBe('Segundo a planilha da coordenação, a Associação Aurora quer teto verde. O Coletivo Beira-Rio já tem compostagem, segundo a planilha.');
    expect(out.lines[0].orgNames).toHaveLength(2);
    expect(out.questionsForTheRoomPt).toEqual(['Faz sentido para vocês?']);
  });
});
