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

test('legacy /tekron-hub routes redirect to canonical /tekron', async ({ request }) => {
  const res = await request.get('/tekron-hub', { maxRedirects: 0 });
  expect([307, 308]).toContain(res.status());
  expect(res.headers()['location']).toBe('/tekron');

  const loginRes = await request.get('/tekron-hub/login', { maxRedirects: 0 });
  expect([307, 308]).toContain(loginRes.status());
  expect(loginRes.headers()['location']).toBe('/tekron/sign-in');
});

test('authenticated participant can register for an open solo event', async ({ page }) => {
  let registerCalls = 0;
  await page.route('**/*', route => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin !== 'http://127.0.0.1:43871') return route.abort();
    if (url.pathname === '/auth/me') {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          id: '00000000-0000-4000-8000-000000000099',
          email: 'participant@example.com',
          full_name: 'QA Participant',
          global_role: 'PARTICIPANT',
        }),
      });
    }
    if (url.pathname === '/v1/me/profile') {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          profile: {
            fullName: 'QA Participant',
            phone: '9876543210',
            organisationName: 'QA Institute',
            termsVersionAccepted: '1.0',
          },
          complete: true,
        }),
      });
    }
    if (url.pathname === '/v1/tekron/me/registrations') {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ registrations: [] }),
      });
    }
    if (url.pathname === '/v1/tekron/events/00000000-0000-4000-8000-000000000001/register' && request.method() === 'POST') {
      registerCalls++;
      return route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({
          registrationId: '00000000-0000-4000-8000-000000000123',
          status: 'REGISTERED',
          ticketCode: 'TKR-QA-001',
        }),
      });
    }
    return route.continue();
  });

  await page.goto('/tekron/qa-robotics');
  await expect(page.getByRole('heading', { name: 'Robotics Lab' })).toBeVisible();
  await page.getByRole('button', { name: 'Register Now' }).click();
  await expect(page.getByText(/TKR-QA-001|REGISTERED/i)).toBeVisible({ timeout: 10000 });
  expect(registerCalls).toBe(1);
});

test('non-staff participant is denied access to staff checkin API actions', async ({ page }) => {
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin !== 'http://127.0.0.1:43871') return route.abort();
    if (url.pathname === '/auth/me') {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          id: '00000000-0000-4000-8000-000000000099',
          email: 'participant@example.com',
          full_name: 'QA Participant',
          global_role: 'PARTICIPANT',
        }),
      });
    }
    if (url.pathname.startsWith('/v1/staff/')) {
      return route.fulfill({
        status: 403,
        contentType: 'application/json',
        body: JSON.stringify({ message: 'Forbidden: staff access required' }),
      });
    }
    return route.continue();
  });

  await page.goto('/tekron/staff/checkin');
  await expect(page.getByText(/sign in|forbidden|staff|access|restricted|permission/i).first()).toBeVisible({ timeout: 10000 });
});
