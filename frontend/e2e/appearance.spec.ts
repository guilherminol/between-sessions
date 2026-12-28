import { collectPageErrors, expect, loggedInPage, test } from './fixtures';

/**
 * Appearance (Sketch 006, owner's pick: C · Cacau): Automático / Claro / Escuro on the Ajustes
 * screen. Verified end to end: the pre-paint resolver, `color-scheme`, the two theme-color metas,
 * persistence across reloads, the approved breathing of Ajustes, and a clean console (CSP
 * refusals show up as console errors in Chromium).
 */

const STORAGE_KEY = 'entre-sessoes:appearance';

type Meta = { content: string; media: string | null; theme: string | null };

const colorSchemeMeta = (page: import('@playwright/test').Page): Promise<string | null> =>
  page.locator('meta[name="color-scheme"]').getAttribute('content');

const colorSchemeAtReady = (page: import('@playwright/test').Page): Promise<string | null> =>
  page
    .evaluate(
      () => (window as unknown as { __colorSchemeAtReady?: string | null }).__colorSchemeAtReady,
    )
    .then((value) => value ?? null);

/** Records whether the theme was resolved before React rendered anything (no flash). */
async function watchFirstPaint(page: import('@playwright/test').Page): Promise<void> {
  await page.addInitScript(() => {
    const w = window as unknown as {
      __appearanceBeforeRender?: boolean;
      __colorSchemeAtReady?: string | null;
    };
    document.addEventListener('DOMContentLoaded', () => {
      const root = document.getElementById('root');
      w.__appearanceBeforeRender =
        document.documentElement.hasAttribute('data-appearance') &&
        (root === null || root.childElementCount === 0);
      // what theme-init.js left in the meta before React ran (Samsung Internet reads it)
      w.__colorSchemeAtReady =
        document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]')?.content ?? null;
    });
  });
}

const themeMetas = (page: import('@playwright/test').Page): Promise<Meta[]> =>
  page.evaluate(() =>
    Array.from(document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')).map((m) => ({
      content: m.content,
      media: m.getAttribute('media'),
      theme: m.getAttribute('data-appearance-theme'),
    })),
  );

/** Chromium serializes `only light` (and the minifier's `light only`) as "light only". */
const colorScheme = (page: import('@playwright/test').Page): Promise<string> =>
  page
    .evaluate(() => getComputedStyle(document.documentElement).colorScheme)
    .then((value) => value.replace('only light', 'light only'));

const radio = (page: import('@playwright/test').Page, name: string) =>
  page.getByRole('radiogroup', { name: 'Aparência do caderno' }).getByRole('radio', { name });

test.describe('Aparência', () => {
  test('Automático follows the system before the first paint, with color-scheme and theme-color in step', async ({
    browser,
  }) => {
    const page = await loggedInPage(browser);
    const errors = collectPageErrors(page);
    await watchFirstPaint(page);
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.goto('/settings');
    await expect(page.locator('html')).toHaveAttribute('data-appearance', 'dark');
    expect(await colorScheme(page)).toBe('dark');
    expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe(
      'rgb(35, 23, 20)',
    );
    expect(await themeMetas(page)).toEqual([
      { content: '#F7F4EE', media: '(prefers-color-scheme: light)', theme: 'light' },
      { content: '#231714', media: '(prefers-color-scheme: dark)', theme: 'dark' },
    ]);
    expect(
      await page.evaluate(
        () =>
          (window as unknown as { __appearanceBeforeRender?: boolean }).__appearanceBeforeRender,
      ),
    ).toBe(true);
    expect(await colorSchemeAtReady(page)).toBe('light dark');
    expect(await colorSchemeMeta(page)).toBe('light dark');
    await expect(radio(page, 'Automático')).toHaveAttribute('aria-checked', 'true');
    await expect(
      page.getByText('Automático segue a aparência do sistema. Agora: escuro.'),
    ).toBeVisible();

    // The OS flips while the page is open: the theme follows without a reload
    await page.emulateMedia({ colorScheme: 'light' });
    await expect(page.locator('html')).toHaveAttribute('data-appearance', 'light');
    expect(await colorSchemeMeta(page)).toBe('light dark');
    await expect(
      page.getByText('Automático segue a aparência do sistema. Agora: claro.'),
    ).toBeVisible();
    // Automático is the default: nothing is stored until the user picks a theme
    expect(await page.evaluate((key) => localStorage.getItem(key), STORAGE_KEY)).toBeNull();
    expect(errors).toEqual([]);
    await page.context().close();
  });

  test('Claro forces the light theme even under a dark system, persists it and opts out of forced darkening', async ({
    browser,
  }) => {
    const page = await loggedInPage(browser);
    const errors = collectPageErrors(page);
    await watchFirstPaint(page);
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.goto('/settings');
    await expect(page.locator('html')).toHaveAttribute('data-appearance', 'dark');
    await radio(page, 'Claro').click();
    await expect(page.locator('html')).toHaveAttribute('data-appearance', 'light');
    expect(await colorSchemeMeta(page)).toBe('only light');
    expect(await colorScheme(page)).toBe('light only');
    expect(await themeMetas(page)).toEqual([
      { content: '#F7F4EE', media: null, theme: 'light' },
      { content: '#F7F4EE', media: null, theme: 'dark' },
    ]);
    expect(await page.evaluate((key) => localStorage.getItem(key), STORAGE_KEY)).toBe('light');
    await expect(radio(page, 'Claro')).toHaveAttribute('aria-checked', 'true');
    await expect(page.getByText('Tema claro sempre, mesmo com o sistema em escuro.')).toBeVisible();

    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-appearance', 'light');
    expect(await colorSchemeAtReady(page)).toBe('only light'); // pinned by theme-init.js at boot
    expect(await colorSchemeMeta(page)).toBe('only light');
    expect(await colorScheme(page)).toBe('light only');
    expect(await themeMetas(page)).toEqual([
      { content: '#F7F4EE', media: null, theme: 'light' },
      { content: '#F7F4EE', media: null, theme: 'dark' },
    ]);
    expect(
      await page.evaluate(
        () =>
          (window as unknown as { __appearanceBeforeRender?: boolean }).__appearanceBeforeRender,
      ),
    ).toBe(true);
    await expect(radio(page, 'Claro')).toHaveAttribute('aria-checked', 'true');
    expect(errors).toEqual([]);
    await page.context().close();
  });

  test('Escuro forces the Cacau theme under a light system and persists it', async ({
    browser,
  }) => {
    const page = await loggedInPage(browser);
    const errors = collectPageErrors(page);
    await watchFirstPaint(page);
    await page.emulateMedia({ colorScheme: 'light' });
    await page.goto('/settings');
    await expect(page.locator('html')).toHaveAttribute('data-appearance', 'light');
    await radio(page, 'Escuro').click();
    await expect(page.locator('html')).toHaveAttribute('data-appearance', 'dark');
    expect(await colorSchemeMeta(page)).toBe('dark');
    expect(await colorScheme(page)).toBe('dark');
    expect(await themeMetas(page)).toEqual([
      { content: '#231714', media: null, theme: 'light' },
      { content: '#231714', media: null, theme: 'dark' },
    ]);
    expect(await page.evaluate((key) => localStorage.getItem(key), STORAGE_KEY)).toBe('dark');
    await expect(page.getByText('Tema escuro sempre, mesmo com o sistema em claro.')).toBeVisible();
    expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe(
      'rgb(35, 23, 20)',
    );

    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-appearance', 'dark');
    expect(await colorSchemeAtReady(page)).toBe('dark'); // pinned by theme-init.js at boot
    expect(await colorSchemeMeta(page)).toBe('dark');
    expect(await colorScheme(page)).toBe('dark');
    await expect(radio(page, 'Escuro')).toHaveAttribute('aria-checked', 'true');
    expect(
      await page.evaluate(
        () =>
          (window as unknown as { __appearanceBeforeRender?: boolean }).__appearanceBeforeRender,
      ),
    ).toBe(true);
    expect(errors).toEqual([]);
    await page.context().close();
  });

  test('arrow keys move the selection and apply it; every screen of the dark theme keeps a clean console', async ({
    browser,
  }) => {
    const page = await loggedInPage(browser);
    const errors = collectPageErrors(page);
    await page.emulateMedia({ colorScheme: 'light' });
    await page.goto('/settings');
    await radio(page, 'Claro').click(); // applies Claro and leaves focus on its radio
    await expect(radio(page, 'Claro')).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await expect(radio(page, 'Escuro')).toBeFocused();
    await expect(radio(page, 'Escuro')).toHaveAttribute('aria-checked', 'true');
    await expect(page.locator('html')).toHaveAttribute('data-appearance', 'dark');
    await page.keyboard.press('Home');
    await expect(radio(page, 'Automático')).toHaveAttribute('aria-checked', 'true');
    await expect(page.locator('html')).toHaveAttribute('data-appearance', 'light');
    expect(await colorSchemeMeta(page)).toBe('light dark');

    // The other screens under the forced Cacau theme
    await radio(page, 'Escuro').click();
    for (const route of ['/', '/sessions']) {
      await page.goto(route);
      await expect(page.locator('html')).toHaveAttribute('data-appearance', 'dark');
      await expect(page.getByRole('navigation')).toBeVisible();
    }
    expect(errors).toEqual([]);
    await page.context().close();
  });

  test('Ajustes breathes as approved: 24 px between the title block and the cards, 20 px inside, Acesso → Aparência → Privacidade e dados → IA', async ({
    browser,
  }) => {
    const page = await loggedInPage(browser, { authenticator: true });
    await page.goto('/settings');
    await page.getByRole('button', { name: 'Cadastrar passkey' }).click();
    await expect(page.locator('.panel__row-meta').first()).toHaveText(
      /Adicionada em \d{1,2} [a-z]{3}/,
    );
    await expect(page.getByRole('radiogroup', { name: 'Aparência do caderno' })).toBeVisible();
    const layout = await page.evaluate(() => {
      const head = document.querySelector('.settings__head')?.getBoundingClientRect();
      const cards = Array.from(
        document.querySelectorAll('.settings > .panel, .settings > .sess-header'),
      ).map((el) => el.getBoundingClientRect());
      const panel = document.querySelector('.settings .panel');
      const row = document.querySelector('.settings .panel__row');
      const button = document.querySelector('.settings .panel .ed-type');
      const px = (el: Element | null, prop: 'paddingTop' | 'fontSize' | 'minHeight') =>
        el === null ? null : getComputedStyle(el)[prop];
      return {
        headToCard: head && cards[0] ? cards[0].top - head.bottom : null,
        cardToCard: cards[1] && cards[0] ? cards[1].top - cards[0].bottom : null,
        cardToCard2: cards[2] && cards[1] ? cards[2].top - cards[1].bottom : null,
        // Phase 4: the Inteligência artificial card (plan 04-02) follows Privacidade with the same rhythm.
        cardToCard3: cards[3] && cards[2] ? cards[3].top - cards[2].bottom : null,
        lede: document.querySelector('.settings__lede')?.textContent,
        headings: Array.from(
          document.querySelectorAll('.settings .panel__heading, .settings .sess-header__heading'),
        ).map((h) => h.textContent),
        panelPadding: px(panel, 'paddingTop'),
        titleSize: px(document.querySelector('.settings__title'), 'fontSize'),
        rowHeight: row === undefined || row === null ? null : row.getBoundingClientRect().height,
        buttonMinHeight: px(button, 'minHeight'),
      };
    });
    expect(layout.headToCard).toBe(24);
    expect(layout.cardToCard).toBe(24);
    expect(layout.cardToCard2).toBe(24);
    expect(layout.cardToCard3).toBe(24);
    expect(layout.lede).toBe('Acesso, aparência e privacidade deste caderno.');
    expect(layout.headings).toEqual([
      'Acesso',
      'Aparência',
      'Privacidade e dados',
      'Inteligência artificial',
    ]);
    expect(layout.panelPadding).toBe('20px');
    expect(layout.titleSize).toBe('28px');
    expect(layout.rowHeight).toBeGreaterThanOrEqual(48);
    expect(layout.buttonMinHeight).toBe('44px');
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
    await page.context().close();
  });
});
