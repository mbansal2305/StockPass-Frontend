import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { PendingTransportRoute } from './DashboardScreen';

test('pending transport route shows counts beside the correct clients in both directions', () => {
  for (const direction of ['outward', 'inward'] as const) {
    const markup = renderToStaticMarkup(
      <PendingTransportRoute transport={{
        direction, bulk_transport: false, from_client: 'Origin', from_client_nos: null,
        to_client: 'Destination', sec_from_count: 1, sec_to_count: 2
      }} />
    );
    const origin = markup.indexOf('>Origin<');
    const destination = markup.indexOf('>Destination<');
    const fromCount = markup.indexOf('(+1)');
    const toCount = markup.indexOf('(+2)');
    assert.ok(origin >= 0 && fromCount > origin && destination >= 0 && toCount > destination);
    if (direction === 'inward') assert.ok(fromCount < destination);
    else assert.ok(toCount < origin);
  }
});

test('pending routes omit empty counts and preserve bulk origin aggregates', () => {
  const markup = renderToStaticMarkup(
    <PendingTransportRoute transport={{
      bulk_transport: true, from_client: null, from_client_nos: 3,
      to_client: 'Destination', sec_from_count: 2, sec_to_count: 0
    }} />
  );
  assert.match(markup, /3 Locations/);
  assert.doesNotMatch(markup, /\(\+\d+\)/);
});
