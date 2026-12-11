import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { apiClient } from './client';
import { transformBackendOrderToFrontend } from './orders';
import { transformBackendTransport, transportsApi } from './transports';

test('null m_by suppresses update metadata author without falling back to an alias', async t => {
  const raw = { id: 1, m_by: null, updated_by: 'Other user' };
  assert.equal(transformBackendOrderToFrontend(raw).updatedBy, undefined);
  assert.equal(transformBackendTransport(raw).updatedBy, undefined);

  t.mock.method(apiClient, 'get', async () => ({ data: raw }));
  assert.equal((await transportsApi.getBulk('1')).updatedBy, undefined);
});

test('update metadata author is retained when present or provided as an alias', async t => {
  for (const raw of [{ id: 1, m_by: 'Editor' }, { id: 1, updated_by: 'Editor' }]) {
    assert.equal(transformBackendOrderToFrontend(raw).updatedBy, 'Editor');
    assert.equal(transformBackendTransport(raw).updatedBy, 'Editor');
    t.mock.method(apiClient, 'get', async () => ({ data: raw }));
    assert.equal((await transportsApi.getBulk('1')).updatedBy, 'Editor');
    t.mock.restoreAll();
  }
});

test('transport add, update and get preserve direction', async t => {
  const post = t.mock.method(apiClient, 'postForm', async () => ({ data: { id: 1, direction: 'inward' } }));
  const patch = t.mock.method(apiClient, 'patchForm', async () => ({ data: { id: 1, direction: 'outward' } }));
  const get = t.mock.method(apiClient, 'get', async () => ({ data: { id: 1, direction: 'inward' } }));

  const added = await transportsApi.add({ billingFirmId: '1', commodityId: '2', direction: 'inward' });
  const updated = await transportsApi.update({ id: '1', billingFirmId: '1', commodityId: '2', direction: 'outward' });
  const loaded = await transportsApi.get('1');

  const addForm = post.mock.calls[0].arguments[1];
  const updateForm = patch.mock.calls[0].arguments[1];
  assert.ok(addForm);
  assert.ok(updateForm);
  assert.equal(addForm.get('direction'), 'inward');
  assert.equal(updateForm.get('direction'), 'outward');
  assert.equal(get.mock.calls[0].arguments[0], '/transports/get?id=1');
  assert.equal(added.direction, 'inward');
  assert.equal(updated.direction, 'outward');
  assert.equal(loaded.direction, 'inward');
});

test('bulk transport status update sends its id and lowercase status as form data', async t => {
  const patch = t.mock.method(apiClient, 'patchForm', async () => ({
    success: true,
    data: { id: 42, status: 'paid' }
  }));

  await transportsApi.updateBulkStatus('42', 'paid');

  const form = patch.mock.calls[0].arguments[1];
  assert.equal(patch.mock.calls[0].arguments[0], '/bulk-transports/status/upd');
  assert.ok(form);
  assert.equal(form.get('id'), '42');
  assert.equal(form.get('status'), 'paid');
});

test('bulk transport list keeps its destination client id and name', async t => {
  t.mock.method(apiClient, 'postForm', async () => ({
    data: {
      results: [{ id: 1, to_client: { id: 42, name: 'Destination' } }]
    }
  }));

  const result = await transportsApi.listBulk();

  assert.equal(result.results[0].destinationId, '42');
  assert.equal(result.results[0].destination, 'Destination');
});

test('inward bill number is fetched and validated', async t => {
  const get = t.mock.method(apiClient, 'get', async () => ({
    success: true, data: { bill_no: ' IN-2026-0001 ' }
  }));
  assert.equal(await transportsApi.getInwardBillNumber(), 'IN-2026-0001');
  assert.equal(get.mock.calls[0].arguments[0], '/transports/billno/in');
  get.mock.mockImplementation(async () => ({ success: true, data: { bill_no: '  ' } }));
  await assert.rejects(transportsApi.getInwardBillNumber(), /did not return an inward bill number/);
});

test('transport list preserves inward and outward directions from the API', async t => {
  t.mock.method(apiClient, 'post', async () => ({
    data: {
      page: 1,
      page_size: 2,
      total: 2,
      total_pages: 1,
      results: [
        { id: 1, bill_no: 'IN-1', direction: 'inward', billing_firm: { id: 3, name: 'Billing Firm', city: 'Neemuch', image_url: 'https://example.com/firm.png' } },
        { id: 2, bill_no: 'OUT-1', direction: 'outward', image_url: 'http://localhost:8000/media/profile_picture/firm.png' }
      ]
    }
  }));

  const result = await transportsApi.listPaginated();
  assert.deepEqual(result.results.map(transport => transport.direction), ['inward', 'outward']);
  assert.equal(result.results[0].billingFirmImageUrl, 'https://example.com/firm.png');
  assert.equal(result.results[0].billingFirmCity, 'Neemuch');
  assert.equal(result.results[1].billingFirmImageUrl, 'http://localhost:8000/media/profile_picture/firm.png');
});

test('transport list sends the selected direction filter', async t => {
  const post = t.mock.method(apiClient, 'post', async () => ({
    data: { page: 1, page_size: 100, total: 0, total_pages: 1, results: [] }
  }));

  await transportsApi.listPaginated({
    direction: 'outward',
    from_party: [11, 12],
    to_party: [21],
    transport_type: 'delivery'
  });

  assert.equal(post.mock.calls[0].arguments[0], '/transports/lst');
  assert.deepEqual(post.mock.calls[0].arguments[1], {
    page: 1,
    page_size: 100,
    direction: 'outward',
    from_party: [11, 12],
    to_party: [21],
    transport_type: 'delivery'
  });
});

test('transport list sends null when no transport type is selected', async t => {
  const post = t.mock.method(apiClient, 'post', async () => ({
    data: { page: 1, page_size: 100, total: 0, total_pages: 1, results: [] }
  }));

  await transportsApi.listPaginated();

  assert.equal(post.mock.calls[0].arguments[1].transport_type, null);
});

test('transport payment list sends separate party filters and transport type', async t => {
  const post = t.mock.method(apiClient, 'post', async () => ({
    data: { page: 1, page_size: 100, total: 0, total_pages: 1, results: [] }
  }));

  await transportsApi.listPaymentsPaginated({
    from_party: [11],
    to_party: [21, 22],
    transport_type: 'finance'
  });

  assert.equal(post.mock.calls[0].arguments[0], '/transports/payments/lst');
  assert.deepEqual(post.mock.calls[0].arguments[1], {
    page: 1,
    page_size: 100,
    from_party: [11],
    to_party: [21, 22],
    transport_type: 'finance'
  });
});

test('gate pass toggle sends the transport id and returns the updated value', async t => {
  const patch = t.mock.method(apiClient, 'patch', async () => ({
    success: true,
    data: { id: 123, gatepass: true }
  }));

  assert.equal(await transportsApi.toggleGatepass('123'), true);
  assert.equal(patch.mock.calls[0].arguments[0], '/transports/gatepass/toggle/');
  assert.deepEqual(patch.mock.calls[0].arguments[1], { id: 123 });
});
