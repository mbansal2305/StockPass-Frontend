import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { apiClient } from '../../api/client';
import { transportsApi } from '../../api/transports';
import { BusinessClient } from '../../types';
import { TransportPaymentBill, TransportPaymentBillDraft } from './TransportPaymentBill';

const draft: TransportPaymentBillDraft = {
  receivedWeight: 0,
  unloadDate: '',
  rent: 0,
  rentType: 'fix',
  advanceByClient: 0,
  advanceByFirm: 0,
  shortageAmount: 0,
  extraAmount: 0,
  finalPaid: 0,
  notes: ''
};

const client: BusinessClient = {
  id: '3',
  name: 'Old Firm Name',
  address: 'Firm Address',
  city: '',
  pincode: '',
  type: 'my_firm',
  flag: 'neutral'
};

test('payment bill uses billing firm from the payment list, with client details', async t => {
  t.mock.method(apiClient, 'post', async () => ({
    data: {
      results: [{ id: 1, billing_firm: { id: 3, name: 'Payment Firm', image_url: 'https://example.com/firm.png' } }]
    }
  }));
  const { results } = await transportsApi.listPaymentsPaginated();
  assert.equal(results[0].billingFirmImageUrl, 'https://example.com/firm.png');

  const markup = renderToStaticMarkup(<TransportPaymentBill
    transport={results[0]} draft={draft} clients={[client]} transporters={[]} currentUser={null} onClose={() => {}}
  />);
  assert.match(markup, /Payment Firm/);
  assert.match(markup, /Firm Address/);
  assert.doesNotMatch(markup, /Old Firm Name/);
});

test('payment bill falls back to a matched client or firm option', async t => {
  t.mock.method(apiClient, 'post', async () => ({
    data: { results: [{ id: 1, billing_firm_id: 3 }] }
  }));
  const { results } = await transportsApi.listPaymentsPaginated();
  const render = (clients: BusinessClient[]) => renderToStaticMarkup(<TransportPaymentBill
    transport={results[0]} draft={draft} clients={clients} transporters={[]}
    billingFirmOptions={[{ id: '3', name: 'Option Firm' }]} currentUser={null} onClose={() => {}}
  />);
  assert.match(render([client]), /Old Firm Name/);
  assert.match(render([]), /Option Firm/);
});
