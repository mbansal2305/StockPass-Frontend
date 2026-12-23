import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { apiClient } from './client';
import { personalMasterApi } from './personalMaster';

test('personal property list sends trimmed search and parses pagination', async t => {
  const post = t.mock.method(apiClient, 'post', async () => ({
    success: true,
    data: { page: 2, page_size: 10, total: 11, total_pages: 2, results: [{ id: 8, name: 'Warehouse', ivrs: 'IVRS-001' }] }
  }));

  const result = await personalMasterApi.listProperties(' Warehouse ', 2);

  assert.deepEqual(post.mock.calls[0].arguments, ['/personal-master/property/lst/', {
    search: 'Warehouse',
    page: 2,
    page_size: 10
  }]);
  assert.deepEqual(result, {
    results: [{ id: 8, name: 'Warehouse', ivrs: 'IVRS-001' }],
    page: 2,
    pageSize: 10,
    total: 11,
    totalPages: 2
  });
});

test('personal property list sends the selected management flag as a top-level filter', async t => {
  const post = t.mock.method(apiClient, 'post', async () => ({
    success: true,
    data: { page: 1, page_size: 10, total: 1, total_pages: 1, results: [{ id: 8, name: 'Warehouse' }] }
  }));

  await personalMasterApi.listProperties('', 1, 10, 'is_electricity');

  assert.deepEqual(post.mock.calls[0].arguments[1], {
    page: 1,
    page_size: 10,
    is_electricity: true
  });
});

test('personal property create/update/delete use their dedicated endpoints', async t => {
  const post = t.mock.method(apiClient, 'post', async (_endpoint: string, body: any) => ({
    success: true,
    data: { id: 12, ...body }
  }));
  const patch = t.mock.method(apiClient, 'patch', async (_endpoint: string, body: any) => ({
    success: true,
    data: body
  }));
  const del = t.mock.method(apiClient, 'delete', async () => ({ success: true }));

  await personalMasterApi.addProperty({ name: 'Home', is_rent: false, is_electricity: true, is_land: false, ivrs: 'IVRS-001' });
  await personalMasterApi.updateProperty(12, { cost: 1000, ivrs: 'IVRS-001' });
  await personalMasterApi.deleteProperty(12);

  assert.equal(post.mock.calls[0].arguments[0], '/personal-master/property/add/');
  assert.deepEqual(post.mock.calls[0].arguments[1], { name: 'Home', is_rent: false, is_electricity: true, is_land: false, ivrs: 'IVRS-001' });
  assert.deepEqual(patch.mock.calls[0].arguments, ['/personal-master/property/upd/', { id: 12, cost: 1000, ivrs: 'IVRS-001' }]);
  assert.equal(del.mock.calls[0].arguments[0], '/personal-master/property/del/');
  assert.equal((del.mock.calls[0].arguments[1] as RequestInit).body, JSON.stringify({ id: 12 }));
});

test('personal property detail lookup returns IVRS from the detail route', async t => {
  const property = { id: 101, name: 'Warehouse A', ivrs: 'IVRS-001' };
  const get = t.mock.method(apiClient, 'get', async () => ({ success: true, data: property }));

  assert.deepEqual(await personalMasterApi.getProperty(101), property);
  assert.deepEqual(get.mock.calls[0].arguments, ['/personal-master/property/get/?id=101']);
});

test('personal member detail lookup uses its dedicated route', async t => {
  const member = { id: 21, name: 'Amit', phone_number: '9876543210' };
  const get = t.mock.method(apiClient, 'get', async () => ({ success: true, data: member }));

  assert.deepEqual(await personalMasterApi.getFamilyMember(21), member);
  assert.deepEqual(get.mock.calls[0].arguments, ['/personal-master/member/get/?id=21']);
});

test('family member endpoints use member routes and omit blank search', async t => {
  const post = t.mock.method(apiClient, 'post', async (_endpoint: string, body: any) => ({
    success: true,
    data: { page: 1, page_size: 10, total: 0, total_pages: 1, results: [] }
  }));

  await personalMasterApi.listFamilyMembers('  ');

  assert.deepEqual(post.mock.calls[0].arguments, ['/personal-master/member/lst/', { page: 1, page_size: 10 }]);
});

test('insurance list sends member, trimmed search and pagination', async t => {
  const policy = { id: 42, member_id: 7, policy_number: 'POL-12345' };
  const post = t.mock.method(apiClient, 'post', async () => ({
    success: true,
    data: { page: 2, page_size: 10, total: 11, total_pages: 2, results: [policy] }
  }));
  assert.deepEqual(await personalMasterApi.listInsurance(' ABC ', 2, 10, 7), {
    results: [policy], page: 2, pageSize: 10, total: 11, totalPages: 2
  });
  assert.deepEqual(post.mock.calls[0].arguments, ['/personal-master/insurance/lst/', {
    search: 'ABC', member_id: 7, page: 2, page_size: 10
  }]);
  await personalMasterApi.listInsurance('  ');
  assert.deepEqual(post.mock.calls[1].arguments[1], { page: 1, page_size: 10 });
});

test('insurance CRUD and family member options use dedicated routes', async t => {
  const policy = {
    id: 42, member_id: 7, dob: '1985-04-12', policy_number: 'POL-12345', insurer: 'ABC Life',
    start_date: '2020-01-15', maturity_date: '2040-01-15', insured_amount: '500000.00',
    premium_amount: '15000.00', notes: 'Annual premium'
  };
  const options = [{ id: 7, name: 'Alex' }];
  const get = t.mock.method(apiClient, 'get', async (endpoint: string) => ({
    success: true, data: endpoint.includes('/member/') ? options : policy
  }));
  const post = t.mock.method(apiClient, 'post', async () => ({ success: true, data: policy }));
  const patch = t.mock.method(apiClient, 'patch', async () => ({ success: true, data: policy }));
  const del = t.mock.method(apiClient, 'delete', async () => ({ success: true }));
  const { id, ...input } = policy;

  assert.deepEqual(await personalMasterApi.listMemberOptions(), options);
  assert.deepEqual(await personalMasterApi.getInsurance(id), policy);
  assert.deepEqual(await personalMasterApi.addInsurance(input), policy);
  await personalMasterApi.updateInsurance(id, { premium_amount: '16000.00', notes: 'Updated' });
  await personalMasterApi.deleteInsurance(id);

  assert.deepEqual(get.mock.calls.map(call => call.arguments[0]), ['/personal-master/member/sel/', '/personal-master/insurance/get/?id=42']);
  assert.deepEqual(post.mock.calls[0].arguments, ['/personal-master/insurance/add/', input]);
  assert.deepEqual(patch.mock.calls[0].arguments, ['/personal-master/insurance/upd/', { id: 42, premium_amount: '16000.00', notes: 'Updated' }]);
  assert.deepEqual(del.mock.calls[0].arguments, ['/personal-master/insurance/del/', { body: JSON.stringify({ id: 42 }) }]);
});

test('insurance rejects unsuccessful responses and invalid member options', async t => {
  t.mock.method(apiClient, 'get', async () => ({ success: true, data: {} }));
  t.mock.method(apiClient, 'delete', async () => ({ success: false, message: 'Delete failed' }));
  await assert.rejects(personalMasterApi.listMemberOptions(), /Invalid family member options response/);
  await assert.rejects(personalMasterApi.deleteInsurance(42), /Delete failed/);
});
