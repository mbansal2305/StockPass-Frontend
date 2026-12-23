import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { apiClient } from '../../api/client';
import { transportsApi } from '../../api/transports';
import { RouteLocationDetails } from './TransportDetailScreen';

test('route details display saved origin and destination splits in the gross weight unit', async t => {
  t.mock.method(apiClient, 'get', async () => ({ data: {
    id: 1, gross_wt_unit: 'quintal', from_client_gross_wt: '12.5', to_client_gross_wt: '15',
    sec_from_clients: [{ client_id: 2, client: 'Origin depot', gross_wt: '7.5' }],
    sec_to_clients: [{ client_id: 3, client: 'Destination depot', gross_wt: '5' }]
  } }));
  const transport = await transportsApi.get('1');
  const origin = renderToStaticMarkup(<RouteLocationDetails
    kind="origin" mainName="Main origin" mainWeight={transport.fromClientGrossWeight}
    secondaryClients={transport.secondaryFromClients} unit={transport.grossWeightUnit} getClientName={() => undefined}
  />);
  const destination = renderToStaticMarkup(<RouteLocationDetails
    kind="destination" mainName="Main destination" mainWeight={transport.toClientGrossWeight}
    secondaryClients={transport.secondaryToClients} unit={transport.grossWeightUnit} getClientName={() => undefined}
  />);
  assert.match(origin, /Main origin.*\(12\.5 Qtl\)/);
  assert.match(origin, /Origin depot.*\(7\.5 Qtl\)/);
  assert.match(destination, /Main destination.*\(15 Qtl\)/);
  assert.match(destination, /Destination depot.*\(5 Qtl\)/);
});

test('route details distinguish missing weights from zero and hide splits for an unsplit side', () => {
  const props = { mainName: 'Main', unit: 'kg' as const, getClientName: () => undefined };
  const missing = renderToStaticMarkup(<RouteLocationDetails
    {...props} kind="destination" mainWeight={0}
    secondaryClients={[{ id: '2', grossWeight: 0 }, { id: '3' }]}
  />);
  assert.equal((missing.match(/0 KG/g) || []).length, 2);
  assert.match(missing, /Client #3.*\(Not available\)/);
  const unsplit = renderToStaticMarkup(<RouteLocationDetails {...props} kind="origin" mainWeight={10} />);
  assert.doesNotMatch(unsplit, /10 KG/);
  assert.doesNotMatch(unsplit, /Secondary Origins/);
});
