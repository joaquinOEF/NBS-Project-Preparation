import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { hasCnpj, knowsNbs, peopleText, wasFunded } from '../shared/org-answers';
import { orgProfileOptionLabels } from '../shared/cbo-field-catalog';
import { synergyFactsFrom } from '../shared/w3-synergies';

// The answers are stored as the words on the chip. Reading them as ids made
// every funded organisation "never funded". shared/org-answers.ts

test('the words on the chip, in both languages, and the old ids all read the same', () => {
  for (const lang of ['pt', 'en'] as const) {
    const [yes, no] = orgProfileOptionLabels('funding_history', lang);
    expect(wasFunded({ funding_history: yes })).toBe(true);
    expect(wasFunded({ funding_history: no })).toBe(false);
    const cnpj = orgProfileOptionLabels('has_cnpj', lang);
    expect(cnpj.map(hasCnpj)).toEqual([true, false, false]);
    const nbs = orgProfileOptionLabels('nbs_experience', lang);
    expect(nbs.map(knowsNbs)).toEqual([true, false, false, true, true, true]);
  }
  expect(wasFunded({ funding_history: 'yes' })).toBe(true);
  expect(wasFunded({ prior_project_scale: 'Projeto com financiamento' })).toBe(true);
  expect(wasFunded({ prior_project_scale: 'Atividades pontuais' })).toBe(false);
  expect(wasFunded({}) || hasCnpj('') || knowsNbs(null)).toBe(false);
});

test('an organisation that was funded is not told a call needs the track record it has', () => {
  const facts = (v: string) => synergyFactsFrom({
    org_profile: { fields: { funding_history: { value: v }, has_cnpj: { value: 'Sim, temos CNPJ' } } },
    intervention_site: { fields: {} }, intervention_type: { fields: {} }, impact_monitoring: { fields: {} }, operations_sustain: { fields: {} },
  } as any);
  const blockedNow = facts('Sim, já recebemos').fundingBlocked, blockedBefore = facts('Ainda não').fundingBlocked;
  expect(blockedBefore.length).toBe(blockedNow.length + 1);
  expect(blockedBefore.join(' ')).toContain('Teia');
  expect(blockedNow.join(' ')).not.toContain('Teia');
});

test('people are counted once', () => {
  expect(peopleText('6 a 15 pessoas', true)).toBe('6 a 15 pessoas');
  expect(peopleText('12', true)).toBe('12 pessoas');
});

test('nobody compares these answers with an id again', () => {
  const bad: string[] = [];
  for (const dir of ['shared', 'server/services', 'server/routes']) for (const f of fs.readdirSync(dir).filter(x => x.endsWith('.ts') && x !== 'org-answers.ts')) {
    fs.readFileSync(path.join(dir, f), 'utf8').split('\n').forEach((l, i) => {
      if (/(funding_history|has_cnpj|nbs_experience|prior_project_scale)[^=\n]{0,20}=== ?'(yes|no|funded)'/.test(l)) bad.push(`${dir}/${f}:${i + 1}`);
    });
  }
  expect(bad, 'use shared/org-answers.ts').toEqual([]);
});
