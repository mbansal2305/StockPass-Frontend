import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { transformBackendOrderToFrontend } from './orders';

test('order transport mapping preserves route names and secondary location counts', () => {
  const order = transformBackendOrderToFrontend({
    id: 1,
    order_transports: [{
      id: 2,
      direction: 'inward',
      transport_type: 'finance',
      orderless: 'true',
      from_client: 'Origin',
      to_client: { name: 'Destination' },
      sec_from_count: 2,
      sec_to_count: 3
    }]
  });

  assert.deepEqual(order.orderTransports?.map(transport => ({
    direction: transport.direction,
    transportType: transport.transportType,
    orderless: transport.orderless,
    fromClientName: transport.fromClientName,
    toClientName: transport.toClientName,
    secFromCount: transport.secFromCount,
    secToCount: transport.secToCount
  })), [{
    direction: 'inward',
    transportType: 'Finance',
    orderless: true,
    fromClientName: 'Origin',
    toClientName: 'Destination',
    secFromCount: 2,
    secToCount: 3
  }]);
});
