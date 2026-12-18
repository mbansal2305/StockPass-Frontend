import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { compareRentCreationTime, formatRentPaise, hasRentCreationTime, rentInputValue, rentPaise, rentStatus, rentTotal } from './rentLedger';

test('rent totals preserve decimal precision and ignore unrecorded cells', () => {
  const total = rentTotal([
    { id: 1, property_id: 7, rcvd_date: null, rent_amount: '0.10', expected_rent: '1.00' },
    { id: 2, property_id: 7, rcvd_date: '2026-01-18', rent_amount: '0.20', expected_rent: '1.00' },
    { id: null, property_id: 7, rcvd_date: null, rent_amount: null, expected_rent: null }
  ]);
  assert.equal(total, 30n);
  assert.equal(formatRentPaise(total!), '₹0');
  assert.equal(formatRentPaise(rentPaise('123456789012345.67')!), '₹12,34,56,78,90,12,346');
});

test('amounts round to whole rupees for display without modifying the original', () => {
  const original = '15000.50';
  assert.equal(rentInputValue(original), '15001');
  assert.equal(original, '15000.50');
  assert.equal(rentInputValue('15000.49'), '15000');
  assert.equal(formatRentPaise(rentPaise('-1.50')!), '-₹2');
  assert.equal(formatRentPaise(rentPaise('-0.49')!), '₹0');
  assert.equal(rentInputValue(null), '');
});

test('rent totals are unavailable for missing or invalid data', () => {
  assert.equal(rentTotal([undefined]), null);
  assert.equal(rentTotal([{ id: 1, property_id: 7, rcvd_date: null, rent_amount: 'invalid', expected_rent: null }]), null);
});

test('receipt status compares exact amounts with the recorded expected snapshot', () => {
  const cell = { id: 1, property_id: 7, rcvd_date: null, rent_amount: '14999.99', expected_rent: '15000.00' };
  assert.equal(rentStatus(cell), 'partial');
  assert.equal(rentStatus({ ...cell, rent_amount: '15000.00' }), 'paid');
  assert.equal(rentStatus({ ...cell, rent_amount: '16000.00' }), 'paid');
  assert.equal(rentStatus({ ...cell, expected_rent: null }), 'unknown');
  assert.equal(rentStatus({ ...cell, rent_amount: 'invalid' }), 'unknown');
  assert.equal(rentStatus({ ...cell, id: null, rent_amount: null }), 'unrecorded');
});

test('receipt history sorts by creation time, not receipt date or rent month', () => {
  const cell = { property_id: 7, rent_amount: '100.00', expected_rent: '100.00' };
  const entries = [
    { ...cell, id: 1, rcvd_date: '2026-03-10', c_at: '2026-03-11T09:00:00.123400Z' },
    { ...cell, id: 2, rcvd_date: '2026-03-10', c_at: '2026-03-11T14:30:00.123500+05:30' },
    { ...cell, id: 3, rcvd_date: '2026-01-01', c_at: '2026-03-11T09:01:00Z' }
  ];
  assert.deepEqual(entries.sort(compareRentCreationTime).map(entry => entry.id), [3, 2, 1]);
});

test('missing or ambiguous creation timestamps are placed after valid entries', () => {
  const cell = { property_id: 7, rent_amount: '100.00', expected_rent: '100.00', rcvd_date: null };
  const entries = [
    { ...cell, id: 1, c_at: null },
    { ...cell, id: 2, c_at: '2026-03-11T09:00:00' },
    { ...cell, id: 3, c_at: '2026-03-11T09:00:00Z' }
  ];
  assert.deepEqual(entries.sort(compareRentCreationTime).map(entry => entry.id), [3, 1, 2]);
  assert.equal(hasRentCreationTime(entries[1]), false);
  assert.equal(hasRentCreationTime(entries[0]), true);
});
