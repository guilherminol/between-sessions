import AxeBuilder from '@axe-core/playwright';

import { expect, loggedInPage, test } from './fixtures';

const tags = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];

for (const route of ['/', '/sessions', '/settings']) {
  test(`${route} has no accessibility violations and no horizontal scroll at 390×844`, async ({
    browser,
  }) => {
    const page = await loggedInPage(browser);
    await page.goto(route);
    await page.getByRole('navigation').waitFor();
    const results = await new AxeBuilder({ page }).withTags(tags).analyze();
    expect(results.violations).toEqual([]);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
    await page.context().close();
  });
}
