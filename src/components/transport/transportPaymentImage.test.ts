import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { QuantityUnit, Transport } from '../../types';
import { downloadPaymentImage, groupPaymentImageRows, imageHeaders, PaymentDraft, PaymentImageInput } from './transportPaymentImage';

const draft: PaymentDraft = {
  status: 'PENDING',
  receivedWeight: 9.2,
  unloadDate: '2026-12-24',
  rent: 100,
  rentType: 'per_unit',
  advanceByClient: 50,
  advanceByFirm: 100,
  shortageAmount: 20,
  extraAmount: 30,
  finalPaid: 40,
  notes: 'Handle carefully'
};

const input = (firm: string, bill: string, unit: QuantityUnit = 'quintal', receivedWeight = 9.2): PaymentImageInput => ({
  transport: {
    id: bill, billNumber: bill, billingFirmId: firm, commodityId: '1', fromClientId: '2', toClientId: '3',
    vehicleNumber: 'TRUCK', transporterId: '4', grossWeight: 10, grossWeightUnit: unit, gatepass: true,
    rent: 100, advanceByClient: 50, advanceByFirm: 100, finalPaid: 40, status: 'PENDING',
    items: [], createdAt: '', loadingDate: '2026-12-20'
  },
  draft: { ...draft, receivedWeight },
  exportPaymentDraft: { amount: 200, mode: 'advance' },
  billingFirm: firm,
  carrier: 'Carrier',
  commodity: 'Wheat',
  from: 'Origin',
  to: 'Destination'
});

test('image groups the selected rows by firm and includes screen values and export details', () => {
  const paid = input('Firm B', 'B2');
  paid.exportPaymentDraft = { amount: 200, mode: 'paid' };
  const groups = groupPaymentImageRows([input('Firm A', 'A1'), paid, input('Firm A', 'A2')]);
  assert.deepEqual([...groups.keys()], ['Firm A', 'Firm B']);
  const rows = groups.get('Firm A')!;
  assert.deepEqual(rows.map(row => row.cells[1]), ['A1', 'A2']);
  const cell = (name: string) => rows[0].cells[imageHeaders.indexOf(name)];
  assert.equal(cell('Load\nDate'), '20 Dec\n2026');
  assert.equal(cell('Unload\nDate'), '24 Dec\n2026');
  assert.equal(cell('To Client'), 'Destination');
  assert.equal(cell('From Client'), 'Origin');
  assert.equal(imageHeaders.indexOf('To Client'), imageHeaders.indexOf('From Client') + 1);
  assert.equal(rows[0].cells.length, imageHeaders.length);
  assert.equal(cell('Gross Wt'), '10 Qtl\nWheat');
  assert.equal(cell('Rcvd Wt'), '9.2 Qtl');
  assert.equal(cell('Diff'), '-0.80 Qtl');
  assert.ok(!imageHeaders.includes('Gate\nPass'));
  assert.equal(cell('Agreed Rent'), '₹100 / Qtl');
  assert.equal(cell('Total Rent'), '₹900');
  assert.equal(cell('Adv. by Firm'), '₹300');
  assert.equal(cell('Paid'), '₹40');
  assert.equal(cell('Notes'), 'Handle carefully');
  assert.equal(cell('Export Amt'), '₹200 (Adv)');
  assert.equal(cell('Extra'), '₹30');
  assert.equal(cell('Left'), '₹520');
  assert.deepEqual(imageHeaders.slice(-4), ['Export Amt', 'Extra', 'Left', 'Status']);
  const paidCells = groups.get('Firm B')![0].cells;
  assert.equal(paidCells[imageHeaders.indexOf('Export Amt')], '₹200 (Paid)');
  assert.equal(paidCells[imageHeaders.indexOf('Adv. by Firm')], '₹100');
  assert.equal(paidCells[imageHeaders.indexOf('Paid')], '₹200');
  assert.equal(paidCells[imageHeaders.indexOf('Left')], '₹560');
});

test('difference is marked red only when the shortage exceeds 70 kg, in every supported unit', () => {
  for (const [unit, gross, equal, over, under] of [
    ['kg', 1000, 930, 929.99, 930.01],
    ['quintal', 10, 9.3, 9.299, 9.301],
    ['mt', 10, 9.93, 9.929, 9.931]
  ] as const) {
    const inputs = [
      input('Firm', 'equal', unit, equal),
      input('Firm', 'over', unit, over),
      input('Firm', 'under', unit, under)
    ];
    inputs.forEach(row => { row.transport.grossWeight = gross; });
    const rows = groupPaymentImageRows(inputs).get('Firm')!;
    assert.deepEqual(rows.map(row => row.shortageOver70Kg), [false, true, false], unit);
  }
});

test('image renderer styles payment details, statuses and shortages and scales a full page', async t => {
  const text: { value: string; color: string; font: string; align: string; x: number; y: number }[] = [];
  const fills: string[] = [];
  const scales: number[] = [];
  const context = {
    font: '',
    fillStyle: '',
    strokeStyle: '',
    textAlign: 'start',
    measureText: (value: string) => ({ width: value.length * (context.font.includes('18px') ? 10 : context.font.includes('16px') ? 9 : 8) }),
    scale: (x: number) => { scales.push(x); },
    fillRect: () => { fills.push(context.fillStyle); },
    strokeRect: () => {},
    fillText: (value: string, x: number, y: number) => { text.push({ value, color: context.fillStyle, font: context.font, align: context.textAlign, x, y }); }
  };
  const canvas = {
    width: 0,
    height: 0,
    getContext: () => context,
    toBlob: (callback: (blob: Blob) => void) => callback(new Blob(['png'], { type: 'image/png' }))
  };
  const link = { href: '', download: '', click: () => {}, remove: () => {} };
  const previousDocument = Object.getOwnPropertyDescriptor(globalThis, 'document');
  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  Object.defineProperty(globalThis, 'document', { configurable: true, value: {
    createElement: (tag: string) => tag === 'canvas' ? canvas : link,
    body: { appendChild: () => {} }
  } });
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { setTimeout: (callback: () => void) => callback() } });
  t.after(() => {
    if (previousDocument) Object.defineProperty(globalThis, 'document', previousDocument);
    else Reflect.deleteProperty(globalThis, 'document');
    if (previousWindow) Object.defineProperty(globalThis, 'window', previousWindow);
    else Reflect.deleteProperty(globalThis, 'window');
  });
  t.mock.method(URL, 'createObjectURL', () => 'blob:test');
  t.mock.method(URL, 'revokeObjectURL', () => {});

  const inputs = Array.from({ length: 100 }, (_, index) => {
    const row = input('Firm', String(index), 'quintal', index === 1 ? 9.3 : 9.2);
    row.draft.notes = 'Long payment note '.repeat(5);
    return row;
  });
  inputs[0].transport.billNumber = 'ABCDEFGHIJKLMNO';
  inputs[0].to = 'ADANI WILMAR LIMITED, NIMRANI';
  inputs[0].from = 'ABIS FOODS AND PROTEINS';
  inputs[0].draft.status = 'PAID';
  inputs[1].draft.rentType = 'fix';
  inputs[1].draft.rent = 480;
  inputs[2].draft.rentType = 'fix';
  inputs[2].draft.rent = 481;
  inputs[3].draft.status = 'REJECTED';
  inputs[4].draft.receivedWeight = 10.1;
  inputs[5].draft.receivedWeight = 10;
  inputs[6].draft.receivedWeight = 9.99;
  inputs[7].draft.extraAmount = 12345678;
  await downloadPaymentImage(inputs, 'payments.png');
  assert.equal(link.download, 'payments.png');
  assert.ok(scales[0] < 1 && scales[0] >= 0.25);
  assert.ok(canvas.width * canvas.height <= 16777216);
  assert.ok(fills.includes('#fef08a'));
  assert.ok(fills.includes('#dcfce7'));
  assert.ok(fills.includes('#fef3c7'));
  assert.ok(text.some(item => item.value === '-0.80 Qtl' && item.color === '#dc2626'));
  assert.ok(text.some(item => item.value === '-0.70 Qtl' && item.color === '#0f172a'));
  assert.ok(text.some(item => item.value === '+0.10 Qtl' && item.color === '#166534'));
  assert.ok(text.some(item => item.value === '0.00 Qtl' && item.color === '#0f172a'));
  assert.ok(text.some(item => item.value === '-0.01 Qtl' && item.color === '#0f172a'));
  assert.ok(text.some(item => item.value === '₹100' && item.color === '#0f172a'));
  assert.ok(!text.some(item => item.value === '₹100' && item.color === '#dc2626'));
  assert.ok(text.some(item => item.value === '₹101' && item.color === '#dc2626'));
  assert.ok(text.some(item => item.value === 'PAID' && item.color === '#166534'));
  assert.ok(text.some(item => item.value === 'PENDING' && item.color === '#92400e'));
  assert.ok(text.some(item => item.value === 'REJECTED' && item.color === '#0f172a'));
  assert.ok(text.some(item => item.value === 'ABCDEFGHIJK' && item.font === 'bold 16px Arial, sans-serif'));
  assert.ok(text.some(item => item.value === 'LMNO' && item.font === 'bold 16px Arial, sans-serif'));
  assert.ok(text.some(item => item.value === 'TRUCK' && item.font.startsWith('bold ')));
  assert.ok(text.some(item => item.value === '10 Qtl' && item.font === 'bold 16px Arial, sans-serif'));
  assert.ok(text.some(item => item.value === '9.2 Qtl' && item.font === 'bold 16px Arial, sans-serif'));
  assert.ok(text.some(item => item.value === '-0.80 Qtl' && item.font === 'bold 16px Arial, sans-serif'));
  const to = text.find(item => item.value === 'ADANI WILMAR');
  const from = text.find(item => item.value === 'ABIS FOODS AND');
  assert.ok(to && from);
  assert.equal(to.y, from.y);
  assert.ok(from.x < to.x);
  assert.ok(text.some(item => item.value === 'LIMITED, NIMRANI'));
  assert.ok(text.some(item => item.value === 'PROTEINS'));
  assert.ok(text.some(item => item.value === 'Carrier' && item.font === '14px Arial, sans-serif'));
  assert.ok(text.some(item => item.value === 'Wheat' && item.font === '14px Arial, sans-serif'));
  const firm = text.find(item => item.value === 'Firm');
  assert.ok(firm);
  assert.equal(firm.align, 'center');
  assert.ok(Math.abs(firm.x - canvas.width / scales[0] / 2) < 1);
  assert.ok(text.some(item => item.value === 'Load' && item.align === 'start'));
  assert.ok(!text.some(item => item.value.startsWith('Billing Firm:')));
  assert.ok(!text.some(item => item.value === 'Gate' || item.value === 'Pass'));
  assert.equal(text.filter(item => item.value === '₹200 (Adv)').length, 100);
  const firstRowY = from.y;
  for (const amount of ['₹100 / Qtl', '₹900', '₹50', '₹300', '₹20', '₹40', '₹200 (Adv)', '₹30', '₹520']) {
    assert.ok(text.some(item => item.y === firstRowY && item.value === amount && item.font === 'bold 18px Arial, sans-serif'), amount);
  }
  const wrappedAmount = text.find(item => item.value === '₹1,23,45' && item.font === 'bold 18px Arial, sans-serif');
  assert.ok(wrappedAmount);
  assert.ok(text.some(item => item.value === ',678' && item.x === wrappedAmount.x && item.y === wrappedAmount.y + 23));
});
