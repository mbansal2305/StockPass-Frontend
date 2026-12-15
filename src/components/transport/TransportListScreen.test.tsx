import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { apiClient } from '../../api/client';
import { transformBackendTransport, transportsApi } from '../../api/transports';
import { GatePassStatusBadge, TransportRoute } from './TransportListScreen';
import { RouteClientButton } from './RouteClientDetails';

test('gate pass badge reflects anugya and gatepass flags from the list API', async t => {
  t.mock.method(apiClient, 'post', async () => ({
    data: {
      page: 1,
      page_size: 4,
      total: 4,
      total_pages: 1,
      results: [
        { id: 1, anugya: true, gatepass: true },
        { id: 2, anugya: true, gatepass: false },
        { id: 3, anugya: false, gatepass: false },
        { id: 4, anugya: false, gatepass: true }
      ]
    }
  }));

  const { results } = await transportsApi.listPaginated();
  const labels = results.map(transport =>
    renderToStaticMarkup(<GatePassStatusBadge anugya={transport.anugya} gatepass={transport.gatepass} />)
      .match(/>([^<]+)<\/span>/)?.[1]
  );
  assert.deepEqual(labels, ['T Paid', 'T Paid', 'Unpaid', 'Paid']);
});

test('route client buttons select the direction-specific ID from the transport list', async t => {
  t.mock.method(apiClient, 'post', async () => ({
    data: {
      results: [
        { id: 1, direction: 'inward', from_client_id: 123, to_client_id: 456 },
        { id: 2, direction: 'outward', from_client_id: 789, to_client_id: 321 }
      ]
    }
  }));
  const { results } = await transportsApi.listPaginated();
  const selected: string[] = [];

  for (const transport of results) {
    const clientId = transport.direction === 'inward' ? transport.fromClientId : transport.toClientId;
    const element = RouteClientButton({ clientId, name: 'Client', onSelect: id => selected.push(id) });
    assert.ok(React.isValidElement<{ onClick: () => void }>(element));
    assert.equal(element.type, 'button');
    element.props.onClick();
  }
  assert.deepEqual(selected, ['123', '321']);
});

test('route does not offer client details for missing IDs or aggregated inward locations', () => {
  for (const raw of [
    { direction: 'outward', to_client: 'Client 123' },
    { direction: 'inward', from_client_id: 123, bulk_transport: true }
  ]) {
    const transport = transformBackendTransport(raw);
    const clientId = transport.direction === 'inward' ? transport.fromClientId : transport.toClientId;
    const markup = renderToStaticMarkup(
      <RouteClientButton
        clientId={clientId}
        name="Client"
        onSelect={() => {}}
        disabled={transport.direction === 'inward' && Boolean(transport.bulkTransport)}
      />
    );
    assert.doesNotMatch(markup, /<button/);
  }
});

test('route shows secondary client counts on the correct side for both directions', async t => {
  t.mock.method(apiClient, 'post', async () => ({
    data: {
      results: ['outward', 'inward'].map((direction, index) => ({
        id: index + 1,
        direction,
        from_client_id: 12,
        to_client_id: 14,
        sec_from_clients: [{ client_id: 13, client: 'Extra origin' }],
        sec_to_clients: [{ client_id: 15, client: 'Extra destination' }, { client_id: 16, client: 'Another destination' }]
      }))
    }
  }));
  const { results } = await transportsApi.listPaginated();
  for (const transport of results) {
    const markup = renderToStaticMarkup(
      <TransportRoute transport={transport} fromClient="Origin" toClient="Destination" onSelect={() => {}} />
    );
    const destination = markup.indexOf('>Destination<');
    const origin = markup.indexOf('>Origin<');
    const toCount = markup.indexOf('(+2)');
    const fromCount = markup.indexOf('(+1)');
    assert.ok(destination >= 0 && toCount > destination && origin >= 0 && fromCount > origin);
    if (transport.direction === 'outward') assert.ok(toCount < origin);
    else assert.ok(fromCount < destination);
  }
});

test('route omits zero counts and does not add secondary origins to bulk aggregates', () => {
  const transport = transformBackendTransport({
    bulk_transport: true,
    direction: 'inward',
    sec_from_clients: [{ client_id: 13, client: 'Origin' }]
  });
  const markup = renderToStaticMarkup(
    <TransportRoute transport={transport} fromClient="2 Locations" toClient="Destination" onSelect={() => {}} />
  );
  assert.doesNotMatch(markup, /\(\+\d+\)/);
});
