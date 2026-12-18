import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { apiClient } from './client';
import { personalRentApi } from './personalRent';

test('rent reads use the filtered property and yearly matrix endpoints', async t => {
  const properties = [{ id: 7, name: 'Main Shop', expected_rent: '15000.00', prev_expected_rent: null }];
  const matrix = { year: 2026, properties: [{ id: 7, name: 'Main Shop' }], months: Array.from({ length: 12 }, (_, index) => ({
    month: index + 1, month_name: String(index + 1), rents: [index === 0
      ? { id: 101, property_id: 7, c_at: '2026-01-15T10:00:00Z', rcvd_date: '2026-01-15', rent_amount: '12000.00', expected_rent: '15000.00' }
      : { id: null, property_id: 7, c_at: null, rcvd_date: null, rent_amount: null, expected_rent: null }]
  })) };
  const get = t.mock.method(apiClient, 'get', async (endpoint: string) => ({
    success: true,
    data: endpoint.includes('/property/') ? properties : matrix
  }));
  assert.deepEqual(await personalRentApi.properties(), properties);
  assert.deepEqual(await personalRentApi.year(2026), matrix);
  assert.deepEqual(get.mock.calls.map(call => call.arguments[0]), [
    '/personal-master/property/sel/?is_rent=true',
    '/personal-rent/year/?year=2026'
  ]);
});

test('rent dashboard and grand summary return portfolio totals from their GET endpoints', async t => {
  const dashboard = { year: 2025, recorded_rent: '2100.00', target_rent: '18000.00', progress_percent: '11.7' };
  const summary = {
    years: [2024, 2025],
    properties: [{ property_id: 7, property_name: 'Main Shop', yearly_totals: { '2024': '100.00', '2025': '200.00' }, grand_total: '300.00' }],
    totals_by_year: { '2024': '100.00', '2025': '200.00' },
    grand_total: '300.00'
  };
  const get = t.mock.method(apiClient, 'get', async (endpoint: string) => ({
    success: true, data: endpoint.includes('/dashboard/') ? dashboard : summary
  }));
  assert.deepEqual(await personalRentApi.dashboard(2025), dashboard);
  assert.deepEqual(await personalRentApi.grandSummary(), summary);
  assert.deepEqual(get.mock.calls.map(call => call.arguments), [
    ['/personal-rent/dashboard/?year=2025'],
    ['/personal-rent/grand-summary/']
  ]);
});

test('rent dashboard rejects a different year or invalid progress', async t => {
  const data = { year: 2024, recorded_rent: '1.00', target_rent: '2.00', progress_percent: '50.0' };
  t.mock.method(apiClient, 'get', async () => ({ success: true, data }));
  await assert.rejects(personalRentApi.dashboard(2025), /Invalid rent dashboard response/);
  data.year = 2025;
  data.progress_percent = 'invalid';
  await assert.rejects(personalRentApi.dashboard(2025), /Invalid rent dashboard response/);
  data.progress_percent = '125.0';
  assert.equal((await personalRentApi.dashboard(2025)).progress_percent, '125.0');
});

test('grand summary rejects missing yearly totals instead of treating them as zero', async t => {
  t.mock.method(apiClient, 'get', async () => ({ success: true, data: {
    years: [2024, 2025],
    properties: [{ property_id: 7, property_name: 'Shop', yearly_totals: { '2024': '100.00' }, grand_total: '100.00' }],
    totals_by_year: { '2024': '100.00', '2025': '0.00' }, grand_total: '100.00'
  } }));
  await assert.rejects(personalRentApi.grandSummary(), /Invalid rent grand summary response/);
});

test('rent mutations send decimal strings and use record and property IDs correctly', async t => {
  const post = t.mock.method(apiClient, 'post', async () => ({ success: true, data: { id: 101 } }));
  const patch = t.mock.method(apiClient, 'patch', async () => ({ success: true, data: { id: 101 } }));
  await personalRentApi.add({ property_id: 7, year: 2026, month: 1, rent_amount: '12000.00', rcvd_date: '2026-01-15' });
  await personalRentApi.add({ property_id: 7, year: 2026, month: 2, rent_amount: '0.00' });
  await personalRentApi.update(101, '13500.00', '2026-01-18');
  await personalRentApi.update(101, '14000.00');
  await personalRentApi.updateExpected(7, '16000.00');
  assert.deepEqual(post.mock.calls[0].arguments, ['/personal-rent/add/', { property_id: 7, year: 2026, month: 1, rent_amount: '12000.00', rcvd_date: '2026-01-15' }]);
  assert.deepEqual(post.mock.calls[1].arguments, ['/personal-rent/add/', { property_id: 7, year: 2026, month: 2, rent_amount: '0.00' }]);
  assert.deepEqual(patch.mock.calls.map(call => call.arguments), [
    ['/personal-rent/upd/', { id: 101, rent_amount: '13500.00', rcvd_date: '2026-01-18' }],
    ['/personal-rent/upd/', { id: 101, rent_amount: '14000.00' }],
    ['/personal-rent/expected/upd/', { property_id: 7, expected_rent: '16000.00' }]
  ]);
});

test('rent API rejects invalid or unsuccessful responses', async t => {
  t.mock.method(apiClient, 'get', async () => ({ success: false, message: 'Cannot load rents' }));
  await assert.rejects(personalRentApi.year(2026), /Cannot load rents/);
});

test('rent API rejects a matrix with missing rent cells', async t => {
  t.mock.method(apiClient, 'get', async () => ({ success: true, data: { year: 2026, properties: [], months: [{ month: 1 }] } }));
  await assert.rejects(personalRentApi.year(2026), /Invalid rent matrix response/);
});

test('rent API rejects recorded amounts without a record ID', async t => {
  const months = Array.from({ length: 12 }, (_, index) => ({
    month: index + 1, month_name: String(index + 1),
    rents: [{ id: null, property_id: 7, rcvd_date: null, rent_amount: '100.00', expected_rent: null }]
  }));
  t.mock.method(apiClient, 'get', async () => ({ success: true, data: { year: 2026, properties: [{ id: 7, name: 'Shop' }], months } }));
  await assert.rejects(personalRentApi.year(2026), /Invalid rent matrix response/);
});
