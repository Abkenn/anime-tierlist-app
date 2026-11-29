import { expect, type Page, test } from '@playwright/test';
import type { LocalTierlist } from '../src/app/_lib/local-tierlist';

type Point = { x: number; y: number };

const readDraft = (page: Page) =>
  page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('anime-tierlist');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      return await new Promise<LocalTierlist>((resolve, reject) => {
        const request = db.transaction('drafts').objectStore('drafts').get('personal-tierlist');
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
    } finally {
      db.close();
    }
  });

const drag = async (page: Page, touch: boolean, from: Point, destination: () => Promise<Point>) => {
  const session = touch ? await page.context().newCDPSession(page) : null;
  const points = (point: Point) => [{ ...point, radiusX: 2, radiusY: 2, id: 1 }];
  if (session) {
    await session.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: points(from),
    });
  } else {
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
  }
  const to = await destination();
  for (let step = 1; step <= 12; step++) {
    const point = {
      x: from.x + ((to.x - from.x) * step) / 12,
      y: from.y + ((to.y - from.y) * step) / 12,
    };
    if (session) {
      await session.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: points(point),
      });
      await page.waitForTimeout(20);
    } else {
      await page.mouse.move(point.x, point.y);
    }
  }
  if (session) {
    await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await session.detach();
  } else {
    await page.mouse.up();
  }
};

for (const touch of [true, false]) {
  for (const count of [5, 5000]) {
    test(`${touch ? 'mobile touch' : 'desktop'} manages a ${count}-item Auto board`, async ({
      browser,
      baseURL,
    }) => {
      test.setTimeout(90_000);
      const context = await browser.newContext({
        baseURL,
        viewport: touch ? { width: 390, height: 844 } : { width: 1440, height: 900 },
        isMobile: touch,
        hasTouch: touch,
        serviceWorkers: 'block',
      });
      const page = await context.newPage();
      const errors: string[] = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await context.route('**/*', async (route) => {
        if (route.request().method() === 'POST') {
          await route.fulfill({
            status: 404,
            headers: { 'x-nextjs-action-not-found': '1' },
            body: 'Isolated board regression',
          });
        } else {
          await route.continue();
        }
      });
      await context.addInitScript(
        ({ count }) => {
          // Seed only this fresh test context, before the app opens its draft.
          if (sessionStorage.getItem('management-fixture')) {
            return;
          }
          sessionStorage.setItem('management-fixture', '1');
          const request = indexedDB.open('anime-tierlist', 1);
          request.onupgradeneeded = () => request.result.createObjectStore('drafts');
          request.onsuccess = () => {
            const db = request.result;
            const transaction = db.transaction('drafts', 'readwrite');
            transaction.objectStore('drafts').put(
              {
                version: 1,
                seed: 'e'.repeat(64),
                revision: 0,
                ranks: ['S+', 'S', 'A', 'Watching'],
                imageMode: 'natural',
                posterSize: 'dynamic',
                positionsLocked: false,
                items: Array.from({ length: count }, (_, index) => ({
                  id: `fixture-${index}`,
                  label: `Anime ${index}`,
                  rank:
                    ({ 0: 'S+', 1: 'S', [count - 1]: 'Watching' } as Record<number, string>)[
                      index
                    ] ?? 'A',
                  image: {
                    src: '/storybook/tier-portrait-2-3.svg',
                    width: 200,
                    height: 300,
                    alt: `Anime ${index}`,
                  },
                  trim: { left: 0.1, top: 0.1, right: 0.9, bottom: 0.9 },
                })),
              },
              'personal-tierlist',
            );
            transaction.oncomplete = () => db.close();
          };
        },
        { count },
      );
      const activate = async (locator: ReturnType<Page['locator']>) =>
        touch ? locator.tap() : locator.click();
      const poster = page.locator('[data-tier-item-id="fixture-0"]');
      const openMenu = async () => {
        await poster.scrollIntoViewIfNeeded();
        if (touch) {
          await poster.tap();
          await page.getByRole('button', { name: 'Edit poster', exact: true }).tap();
        } else {
          const bounds = await poster.boundingBox();
          await poster.click({
            button: 'right',
            position: { x: 3, y: (bounds?.height ?? 44) - 4 },
          });
        }
        await expect(page.getByRole('menuitem', { name: /^Edit label:/ })).toBeVisible();
      };
      try {
        await page.goto('/');
        await expect(page.getByRole('radio', { name: 'Auto' })).toBeChecked();
        await expect(poster).toBeVisible();
        await expect.poll(async () => (await readDraft(page)).items.length).toBe(count);
        if (count === 5000) {
          expect(await page.locator('[data-tier-item-id]').count()).toBeLessThan(count / 4);
        }
        for (const size of ['Small', 'Medium', 'Large', 'Auto']) {
          await activate(page.getByRole('radio', { name: size, exact: true }));
          await expect(poster).toBeVisible();
          if (touch) {
            await expect
              .poll(async () => {
                const label = await page
                  .locator('[data-tier-rank="S+"] > :first-child')
                  .boundingBox();
                const image = await poster.boundingBox();
                return Math.abs((label?.width ?? 0) - (image?.height ?? 1000));
              })
              .toBeLessThanOrEqual(1);
          }
        }
        await openMenu();
        await activate(page.getByRole('menuitem', { name: /^Edit label:/ }));
        await page.getByRole('textbox', { name: 'Item label' }).fill('Renamed anime');
        await page.getByRole('textbox', { name: 'Item label' }).press('Enter');
        await page.keyboard.press('Escape');
        await expect.poll(async () => (await readDraft(page)).items[0].label).toBe('Renamed anime');

        await openMenu();
        await activate(page.getByRole('menuitem', { name: 'Edit trim', exact: true }));
        const trim = page.getByRole('dialog', { name: 'Edit custom ratio crop' });
        const edge = trim.getByRole('slider', { name: 'left crop edge', exact: true });
        const bounds = await edge.boundingBox();
        if (!bounds) {
          throw new Error('Trim handle has no geometry');
        }
        await drag(
          page,
          touch,
          { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 },
          async () => ({ x: bounds.x + bounds.width / 2 + 15, y: bounds.y + bounds.height / 2 }),
        );
        await activate(trim.getByRole('button', { name: 'Done', exact: true }));
        await expect.poll(async () => (await readDraft(page)).items[0].trim?.left).not.toBe(0.1);

        const beforeCrop = JSON.stringify((await readDraft(page)).items[0].trim);
        await openMenu();
        await activate(page.getByRole('menuitem', { name: 'Edit crop', exact: true }));
        await poster.focus();
        await page.keyboard.press('ArrowRight');
        await activate(page.getByRole('button', { name: 'Done', exact: true }));
        await expect
          .poll(async () => JSON.stringify((await readDraft(page)).items[0].trim))
          .not.toBe(beforeCrop);

        await openMenu();
        await activate(page.getByRole('menuitem', { name: 'Add text', exact: true }));
        const text = page.getByRole('dialog', { name: 'Item text' });
        await text.getByRole('textbox', { name: 'Title', exact: true }).fill('Saved poster text');
        await activate(text.getByRole('button', { name: 'Save', exact: true }));
        await expect
          .poll(async () => (await readDraft(page)).items[0].title?.text)
          .toBe('Saved poster text');

        const lock = page.getByRole('button', { name: 'Lock positions' });
        await activate(lock);
        await poster.focus();
        await page.keyboard.press('ArrowDown');
        await expect(poster).toHaveAccessibleName('Item Renamed anime in S+');
        await activate(lock);
        await poster.scrollIntoViewIfNeeded();
        const source = await poster.boundingBox();
        const target = await page.locator('[data-tier-rank="S"]').boundingBox();
        if (!source || !target) {
          throw new Error('Poster or destination has no geometry');
        }
        await drag(
          page,
          touch,
          { x: source.x + source.width / 2, y: source.y + source.height / 2 },
          async () => ({ x: target.x + 140, y: target.y + 30 }),
        );
        await expect(poster).toHaveAccessibleName('Item Renamed anime in S');
        await expect
          .poll(
            async () => (await readDraft(page)).items.find((item) => item.id === 'fixture-0')?.rank,
          )
          .toBe('S');

        await page.reload();
        await expect(poster).toHaveAccessibleName('Item Renamed anime in S');
        const lastRow = page.locator('[data-tier-rank="Watching"]');
        await lastRow.scrollIntoViewIfNeeded();
        const last = page.locator(`[data-tier-item-id="fixture-${count - 1}"]`);
        await expect(last).toBeVisible();
        if (touch) {
          await last.tap();
          await page.getByRole('button', { name: 'Edit poster', exact: true }).tap();
        } else {
          const bounds = await last.boundingBox();
          await last.click({ button: 'right', position: { x: 3, y: (bounds?.height ?? 44) - 4 } });
        }
        await expect(
          page.getByRole('menuitem', { name: new RegExp(`Edit label: Anime ${count - 1}`) }),
        ).toBeVisible();
        await page.keyboard.press('Escape');
        await page.locator('[data-tier-workspace-scroll]').evaluate((element) => {
          element.scrollTop = 0;
        });
        await page.locator('[data-tier-viewport]').evaluate((element) => {
          element.scrollTop = 0;
        });
        await expect(poster).toBeVisible();
        const removalSource = await poster.boundingBox();
        if (!removalSource) {
          throw new Error('Removal source has no geometry');
        }
        await drag(
          page,
          touch,
          {
            x: removalSource.x + removalSource.width / 2,
            y: removalSource.y + removalSource.height / 2,
          },
          async () => {
            const discard = page.locator('[data-tier-discard]');
            await expect(discard).toBeVisible();
            const box = await discard.boundingBox();
            if (!box) {
              throw new Error('Discard target has no geometry');
            }
            return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
          },
        );
        await expect
          .poll(async () => (await readDraft(page)).items.some((item) => item.id === 'fixture-0'))
          .toBe(false);
        const imageUrl = `${baseURL}/storybook/tier-landscape.svg`;
        const search = page.getByRole('searchbox', { name: 'Find anime or paste an image URL' });
        await search.fill(imageUrl);
        await search.press('Enter');
        const result = page.locator('aside[aria-label="Anime search"] button[title^="Unknown"]');
        await expect(result).toBeEnabled();
        await activate(result);
        await expect
          .poll(async () =>
            (await readDraft(page)).items.some((item) => item.id === `url-${imageUrl}`),
          )
          .toBe(true);
        await page.reload();
        await expect.poll(async () => (await readDraft(page)).items.length).toBe(count);
        expect(errors).toEqual([]);
      } finally {
        await context.close();
      }
    });
  }
}
