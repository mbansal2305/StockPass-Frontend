import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { apiClient } from '../../api/client';
import { transportsApi } from '../../api/transports';
import { GatePassStatusBadge } from './TransportListScreen';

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
