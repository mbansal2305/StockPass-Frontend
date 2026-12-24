import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { Transport } from '../../types';
import { createPaymentExcelRow } from './TransportPaymentsScreen';

const transport: Transport = {
  id: '1',
  billNumber: '123',
  vehicleNumber: 'mp45ab',
  billingFirmId: '1',
  commodityId: '2',
  commodityName: '  wheat  ',
  fromClientId: '3',
  toClientId: '4',
  transporterId: '5',
  transporterBank: { accountNumber: 'abc', accountName: 'Name', email: 'USER@EXAMPLE.COM' },
  grossWeight: 10,
  rent: 100,
  advanceByClient: 0,
  advanceByFirm: 0,
  finalPaid: 0,
  status: 'PENDING',
  items: [],
  createdAt: ''
};

test('Excel columns M and N contain the commodity initial and existing bill reference', () => {
  const row = createPaymentExcelRow(transport, 500, 'Rice', new Date(2026, 11, 25));
  assert.equal(row[12], 'W_B123MP45AB');
  assert.equal(row[13], 'W_B123MP45AB');
  assert.equal(row[2], 'ABC');
  assert.equal(row[3], 500);
  assert.equal(row[4], 'NAME');
  assert.equal(row[22], '25/12/2026');
  assert.equal(row[27], 'user@example.com');
});

test('Excel reference uses the commodity lookup or reports a missing commodity', () => {
  const missingName = { ...transport, commodityName: '  ' };
  const row = createPaymentExcelRow(missingName, 500, 'rice', new Date(2026, 11, 25));
  assert.deepEqual(row.slice(12, 14), ['R_B123MP45AB', 'R_B123MP45AB']);
  assert.throws(() => createPaymentExcelRow(missingName, 500, undefined, new Date()), /Missing commodity.*123/);
});
