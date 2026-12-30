import { test, expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { TestApi } from './helpers/testApi';
import { openAdvanced } from './helpers/orchestrator';

// Round-2 polish, verified end-to-end (admin coordinator, on a cohort of its own):
//  • cohort language toggle — solid-emerald active state + a toast (was invisible)
//  • workshop "Open for cohort" + date reachable in the MINIMIZED row
//  • invite greeting has NO emoji (the 👋 broke in real WhatsApp)
//  • delete-cohort actually removes the member (admin-only button)

test.describe('COUGAR polish round 2', () => {
  test('language toggle is obvious + works; minimized workshop CTA; no emoji; delete works', async ({ page, request }) => {
    const api = new TestApi(page.request);
    await api.createCoordinator({ email: `polish-${randomUUID()}@e2e.test`, password: 'polish-pass-1', name: 'Polish' }); // admin
    // Its own cohort: this test changes the language and then deletes it, and the default one is what other tests are looking at.
    const { cohort } = await api.createCohort('e2e polish');
    const member = (await new TestApi(request).inviteMember(cohort.id, { orgName: 'Org Polish', withSession: true })).member;

    await page.goto(`/orchestrator?cohort=${cohort.coordinatorSlug}&view=workshops`);

    // ── Cohort language: click PT → obvious active + persisted ──
    const pt = page.getByTestId('button-cohort-lang-pt');
    await expect(pt).toBeVisible({ timeout: 20_000 });
    await pt.click();
    await expect(pt).toHaveAttribute('aria-pressed', 'true');
    await expect(pt).toHaveClass(/bg-emerald-600/); // unmistakable active fill
    const after = await (await page.request.get(`/api/cohort/${cohort.coordinatorSlug}`)).json();
    expect(after?.cohort?.settings?.language).toBe('pt');
    await page.screenshot({ path: 'test-results/polish-lang.png' });

    // ── Minimized workshop row keeps the date + "Open for cohort" CTA ──
    const toggle0 = page.getByTestId('workshop-toggle-0'); // Workshop 1 (next up) starts expanded
    await toggle0.click(); // minimize it
    await expect(toggle0).toHaveAttribute('aria-expanded', 'false');
    await expect(page.getByTestId('button-open-workshop-0')).toBeVisible(); // CTA still reachable
    await page.screenshot({ path: 'test-results/polish-minimized.png' });

    // ── Invite greeting has no emoji (and no replacement char) ──
    await page.getByTestId('view-orgs').click();
    const card = page.getByTestId(`card-orchestrator-project-${member.id}`);
    await card.click({ position: { x: 24, y: 24 } }); // the card itself, not a pill on it
    const waLink = page.locator('a[href*="wa.me"]').first();
    await expect(waLink).toBeVisible();
    const decoded = decodeURIComponent(((await waLink.getAttribute('href')) || '').split('text=')[1] || '');
    expect(decoded).not.toContain('\u{1F44B}');
    expect(decoded).not.toContain('�');
    expect(decoded).toMatch(/^(Olá|Hi)!\n/); // greeting, straight into the newline — no emoji
    await page.screenshot({ path: 'test-results/polish-share.png' });
    await page.keyboard.press('Escape');

    // ── Delete cohort actually removes the member (admin-only) ──
    await openAdvanced(page);
    const del = page.getByTestId('button-delete-cohort');
    await expect(del).toBeVisible();
    await del.click();
    await page.getByTestId('button-confirm-delete-cohort').click();
    await expect(card).toHaveCount(0, { timeout: 15_000 });
  });
});
