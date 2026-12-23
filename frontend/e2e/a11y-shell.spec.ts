import AxeBuilder from '@axe-core/playwright';

import { collectPageErrors, expect, loggedInPage, test } from './fixtures';

const tags = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];

// Both approved themes (Sketch 006): the light one and the Cacau dark one reached through the
// system preference (Automático resolves before the first paint).
for (const colorScheme of ['light', 'dark'] as const) {
  for (const route of ['/', '/sessions', '/settings']) {
    test(`${route} (${colorScheme}) has no accessibility violations, no horizontal scroll at 390×844 and a clean console`, async ({
      browser,
    }) => {
      const page = await loggedInPage(browser);
      const errors = collectPageErrors(page);
      await page.emulateMedia({ colorScheme });
      await page.goto(route);
      await page.getByRole('navigation').waitFor();
      await expect(page.locator('html')).toHaveAttribute('data-appearance', colorScheme);
      const results = await new AxeBuilder({ page }).withTags(tags).analyze();
      expect(results.violations).toEqual([]);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      expect(overflow).toBeLessThanOrEqual(0);
      expect(errors).toEqual([]);
      await page.context().close();
    });
  }
}
