import { test, expect } from '@playwright/test';

test('guest can find an event and inspect registration without taking a seat', async ({ page }) => {
  const mutations: string[] = [];
  await page.route('**/*', route => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin !== 'http://127.0.0.1:43871') return route.abort();
    if (request.method() !== 'GET' && url.pathname.startsWith('/v1/')) {
      mutations.push(url.pathname);
      return route.abort();
    }
    return route.continue();
  });
  const response = await page.goto('/tekron');
  expect(response?.headers()['permissions-policy']).toContain('camera=()');
  const search = page.getByRole('searchbox', { name: 'Search Tekron events' });
  await search.fill('unavailable');
  await expect(page.getByText('0 of 1 events')).toBeVisible();
  await search.fill('robot');
  await page.getByRole('link', { name: /Robotics Lab/ }).click();
  await expect(page.getByRole('heading', { name: 'Robotics Lab' })).toBeVisible();
  await expect(page.getByText(/QA Hall.*IST/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Register Now' })).toBeVisible();
  expect(mutations).toEqual([]);
});

test('camera is available to the same-origin staff scanner', async ({ request }) => {
  const response = await request.get('/tekron/staff/checkin');
  expect(response.status()).toBe(200);
  expect(response.headers()['permissions-policy']).toContain('camera=(self)');
});
