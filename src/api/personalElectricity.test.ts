import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { apiClient } from './client';
import { personalElectricityApi } from './personalElectricity';

const matrix = () => ({
  year: 2026,
  properties: [{ id: 42, name: 'Rental Property', ivrs: 'IVRS-001' }],
  months: Array.from({ length: 12 }, (_, index) => ({
    month: index + 1,
    month_name: String(index + 1),
    electricity_bills: [index === 0
      ? { id: 101, property_id: 42, c_at: '2026-01-12T09:30:00Z', rcvd_date: '2026-01-12', electricity_amount: '0.00' }
      : { id: null, property_id: 42, c_at: null, rcvd_date: null, electricity_amount: null }]
  }))
});

test('electricity yearly matrix accepts recorded zero and unrecorded cells', async t => {
  const data = matrix();
  const get = t.mock.method(apiClient, 'get', async () => ({ success: true, data }));
  assert.deepEqual(await personalElectricityApi.year(2026), data);
  assert.deepEqual(get.mock.calls[0].arguments, ['/personal-electricity/year/?year=2026']);
});

test('electricity matrix rejects wrong years, missing cells and inconsistent unrecorded bills', async t => {
  let data = matrix();
  t.mock.method(apiClient, 'get', async () => ({ success: true, data }));
  await assert.rejects(personalElectricityApi.year(2025), /Invalid electricity matrix/);
  data.months[0].electricity_bills = [];
  await assert.rejects(personalElectricityApi.year(2026), /Invalid electricity matrix/);
  data = matrix();
  data.months[1].electricity_bills[0].electricity_amount = '0.00';
  await assert.rejects(personalElectricityApi.year(2026), /Invalid electricity matrix/);
});

test('electricity dashboard and grand summary use portfolio endpoints', async t => {
  const dashboard = { year: 2026, recorded_electricity: '145.50' };
  const summary = { years: [2026], properties: [{ property_id: 42, property_name: 'Rental Property', yearly_totals: { '2026': '145.50' }, grand_total: '145.50' }], totals_by_year: { '2026': '145.50' }, grand_total: '145.50' };
  const get = t.mock.method(apiClient, 'get', async (endpoint: string) => ({ success: true, data: endpoint.includes('/dashboard/') ? dashboard : summary }));
  assert.deepEqual(await personalElectricityApi.dashboard(2026), dashboard);
  assert.deepEqual(await personalElectricityApi.grandSummary(), summary);
  assert.deepEqual(get.mock.calls.map(call => call.arguments), [['/personal-electricity/dashboard/?year=2026'], ['/personal-electricity/grand-summary/']]);
});

test('electricity mutations send only the documented fields and preserve decimal values', async t => {
  const post = t.mock.method(apiClient, 'post', async () => ({ success: true, data: { id: 101 } }));
  const patch = t.mock.method(apiClient, 'patch', async () => ({ success: true, data: { id: 101 } }));
  await personalElectricityApi.add({ property_id: 42, year: 2026, month: 1, electricity_amount: '130.00', rcvd_date: '2026-01-12' });
  await personalElectricityApi.update(101, '145.50', '2026-01-15');
  assert.deepEqual(post.mock.calls[0].arguments, ['/personal-electricity/add/', { property_id: 42, year: 2026, month: 1, electricity_amount: '130.00', rcvd_date: '2026-01-12' }]);
  assert.deepEqual(patch.mock.calls[0].arguments, ['/personal-electricity/upd/', { id: 101, electricity_amount: '145.50', rcvd_date: '2026-01-15' }]);
});

test('electricity API surfaces failed responses and invalid summary data', async t => {
  let response: unknown = { success: false, message: 'Cannot load bills' };
  t.mock.method(apiClient, 'get', async () => response);
  await assert.rejects(personalElectricityApi.year(2026), /Cannot load bills/);
  response = { success: true, data: { years: [2026], properties: [], totals_by_year: {}, grand_total: '0.00' } };
  await assert.rejects(personalElectricityApi.grandSummary(), /Invalid electricity grand summary/);
  response = { success: true, data: { year: 2025, recorded_electricity: '0.00' } };
  await assert.rejects(personalElectricityApi.dashboard(2026), /Invalid electricity dashboard/);
});
