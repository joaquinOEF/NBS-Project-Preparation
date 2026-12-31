import type { Page } from '@playwright/test';

/** Projetos opens on its first screen; the work is one click further, in one of three parts. */
export async function openProjects(page: Page, part: 'gather' | 'form' | 'use') {
  await page.getByTestId('view-projects').click();
  await page.getByTestId(`projects-go-${part}`).click();
}
