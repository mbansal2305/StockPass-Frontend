import { QuantityUnit, Transport, TransportRentType, TransportStatus } from '../../types';
import { formatCurrency, formatDate, formatQuantityWithUnit } from '../../utils/formatters';

export interface PaymentDraft {
  status: TransportStatus;
  receivedWeight: number;
  unloadDate: string;
  rent: number;
  rentType: TransportRentType;
  advanceByClient: number;
  advanceByFirm: number;
  shortageAmount: number;
  extraAmount: number;
  finalPaid: number;
  notes: string;
}

export interface ExportPaymentDraft {
  amount: number;
  mode: 'advance' | 'paid';
}

export const effectivePaymentAmounts = (draft: PaymentDraft, exportPaymentDraft: ExportPaymentDraft) => ({
  advanceByFirm: draft.advanceByFirm + (exportPaymentDraft.mode === 'advance' ? exportPaymentDraft.amount : 0),
  finalPaid: exportPaymentDraft.mode === 'paid' ? exportPaymentDraft.amount : draft.finalPaid
});

export const quantityToQuintals = (quantity: number, unit: QuantityUnit | undefined): number => {
  if (unit === 'mt') return quantity * 10;
  if (unit === 'kg') return quantity / 100;
  return quantity;
};

export const unitName = (unit: QuantityUnit | undefined): string => {
  if (unit === 'mt') return 'MT';
  if (unit === 'kg') return 'KG';
  return 'Qtl';
};

export const paymentTotals = (gross: number, draft: PaymentDraft, exportPaymentDraft: ExportPaymentDraft) => {
  const billableQuantity = draft.receivedWeight > 0 ? Math.min(gross, draft.receivedWeight) : gross;
  const totalRent = Math.trunc(draft.rentType === 'per_unit' ? Math.floor(billableQuantity) * draft.rent : draft.rent);
  const paymentAmounts = effectivePaymentAmounts(draft, exportPaymentDraft);
  const left = totalRent - draft.advanceByClient - paymentAmounts.advanceByFirm - draft.shortageAmount - paymentAmounts.finalPaid + draft.extraAmount;
  return { totalRent, left, ...paymentAmounts };
};

export interface PaymentImageInput {
  transport: Transport;
  draft: PaymentDraft;
  exportPaymentDraft: ExportPaymentDraft;
  billingFirm: string;
  carrier: string;
  commodity: string;
  from: string;
  to: string;
}

interface ImageRow {
  cells: string[];
  shortageOver70Kg: boolean;
  positiveDifference: boolean;
  leftOver100: boolean;
  status: TransportStatus;
}

interface ImageLine {
  text: string;
  bold: boolean;
  fontSize: number;
}

const formatInputCurrency = (amount: number): string =>
  `₹${amount.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

const formatImageDate = (date: string | undefined): string =>
  formatDate(date).replace(/ (\d{4})$/, '\n$1');

export const imageHeaders = [
  'Load\nDate', 'Bill / Type', 'Vehicle / Transporter', 'From Client', 'To Client', 'Gross Wt',
  'Rcvd Wt', 'Diff', 'Unload\nDate', 'Agreed Rent', 'Total Rent',
  'Adv. by Party / Hammali', 'Adv. by Firm', 'Shortage', 'Paid', 'Notes',
  'Export Amt', 'Extra', 'Left', 'Status'
];

export const groupPaymentImageRows = (inputs: PaymentImageInput[]): Map<string, ImageRow[]> => {
  const groups = new Map<string, ImageRow[]>();
  inputs.forEach(({ transport, draft, exportPaymentDraft, billingFirm, carrier, commodity, from, to }) => {
    const gross = Number(transport.grossWeight) || 0;
    const received = Number(draft.receivedWeight) || 0;
    const differenceQtl = quantityToQuintals(received - gross, transport.grossWeightUnit);
    const { totalRent, advanceByFirm, finalPaid, left } = paymentTotals(gross, draft, exportPaymentDraft);
    const row: ImageRow = {
      cells: [
        formatImageDate(transport.loadingDate),
        [transport.billNumber, transport.transportType && transport.transportType !== 'Normal' ? transport.transportType : ''].filter(Boolean).join('\n'),
        `${transport.vehicleNumber}\n${carrier}`,
        from,
        to,
        `${formatQuantityWithUnit(gross, transport.grossWeightUnit)}\n${commodity}`,
        `${received.toLocaleString('en-IN', { maximumFractionDigits: 2 })} ${unitName(transport.grossWeightUnit)}`,
        `${differenceQtl > 0 ? '+' : ''}${differenceQtl.toFixed(2)} Qtl`,
        formatImageDate(draft.unloadDate),
        `${formatInputCurrency(draft.rent)} ${draft.rentType === 'per_unit' ? `/ ${unitName(transport.grossWeightUnit)}` : 'Fix'}`,
        formatCurrency(totalRent),
        formatInputCurrency(draft.advanceByClient),
        formatInputCurrency(advanceByFirm),
        formatInputCurrency(draft.shortageAmount),
        formatInputCurrency(finalPaid),
        draft.notes || '-',
        `${formatInputCurrency(exportPaymentDraft.amount)} (${exportPaymentDraft.mode === 'advance' ? 'Adv' : 'Paid'})`,
        formatInputCurrency(draft.extraAmount),
        formatCurrency(left),
        draft.status
      ],
      shortageOver70Kg: differenceQtl < -0.7 - 1e-9,
      positiveDifference: differenceQtl > 0,
      leftOver100: left > 100,
      status: draft.status
    };
    const rows = groups.get(billingFirm) || [];
    rows.push(row);
    groups.set(billingFirm, rows);
  });
  return groups;
};

const columnWidths = [80, 115, 160, 170, 170, 140, 110, 110, 80, 120, 105, 130, 110, 105, 105, 180, 145, 105, 105, 100];
const grossColumn = imageHeaders.indexOf('Gross Wt');
const receivedColumn = imageHeaders.indexOf('Rcvd Wt');
const differenceColumn = imageHeaders.indexOf('Diff');
const exportColumn = imageHeaders.indexOf('Export Amt');
const leftColumn = imageHeaders.indexOf('Left');
const statusColumn = imageHeaders.indexOf('Status');
const moneyColumns = new Set([
  'Agreed Rent', 'Total Rent', 'Adv. by Party / Hammali', 'Adv. by Firm', 'Shortage',
  'Paid', 'Export Amt', 'Extra', 'Left'
].map(header => imageHeaders.indexOf(header)));
const padding = 8;
const lineHeight = 23;

const wrapText = (context: CanvasRenderingContext2D, text: string, width: number): string[] => {
  const lines: string[] = [];
  text.split('\n').forEach(paragraph => {
    let line = '';
    for (const word of paragraph.trim().split(/\s+/)) {
      if (!word) continue;
      const combined = line ? `${line} ${word}` : word;
      if (context.measureText(combined).width <= width) {
        line = combined;
        continue;
      }
      if (line) lines.push(line);
      line = '';
      for (const character of Array.from(word)) {
        if (line && context.measureText(line + character).width > width) {
          lines.push(line);
          line = '';
        }
        line += character;
      }
    }
    lines.push(line);
  });
  return lines;
};

export const downloadPaymentImage = async (inputs: PaymentImageInput[], fileName: string): Promise<void> => {
  const groups = groupPaymentImageRows(inputs);
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Unable to create the payment image.');

  const width = columnWidths.reduce((sum, value) => sum + value, 0);
  const wrapRow = (cells: string[], isHeader = false) => cells.map((cell, index) =>
    cell.split('\n').flatMap((paragraph, paragraphIndex) => {
      const bold = isHeader || moneyColumns.has(index) || index === receivedColumn || index === differenceColumn
        || ([1, 2, grossColumn].includes(index) && paragraphIndex === 0);
      const enlarged = !isHeader && (moneyColumns.has(index) || index === receivedColumn || index === differenceColumn
        || ((index === 1 || index === grossColumn) && paragraphIndex === 0));
      const fontSize = !isHeader && moneyColumns.has(index) ? 18 : enlarged ? 16 : 14;
      context.font = `${bold ? 'bold ' : ''}${fontSize}px Arial, sans-serif`;
      return wrapText(context, paragraph, columnWidths[index] - 2 * padding).map(text => ({ text, bold, fontSize }));
    })
  );
  const header = wrapRow(imageHeaders, true);
  const sections = Array.from(groups, ([name, rows]) => ({
    name,
    rows: rows.map(row => ({ ...row, lines: wrapRow(row.cells) }))
  }));
  const rowHeight = (lines: ImageLine[][]) => Math.max(...lines.map(cell => cell.length)) * lineHeight + 2 * padding;
  const height = 50 + sections.reduce((sum, section) =>
    sum + 36 + rowHeight(header) + section.rows.reduce((rowSum, row) => rowSum + rowHeight(row.lines), 0), 0);
  const scale = Math.min(1, 32767 / width, 32767 / height, Math.sqrt(16777216 / (width * height)));
  if (scale < 0.25) throw new Error('Too much text for one image. Submit fewer rows and try again.');
  canvas.width = Math.floor(width * scale);
  canvas.height = Math.floor(height * scale);
  context.scale(scale, scale);
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, width, height);
  context.font = 'bold 20px Arial, sans-serif';
  context.fillStyle = '#0f172a';
  context.fillText('Transport Payments', padding, 30);

  let y = 50;
  const drawRow = (lines: ImageLine[][], row?: ImageRow) => {
    const height = rowHeight(lines);
    let x = 0;
    lines.forEach((cellLines, index) => {
      context.fillStyle = index === exportColumn ? '#fef08a'
        : !row ? '#e2e8f0'
        : index === statusColumn && row.status === 'PAID' ? '#dcfce7'
        : index === statusColumn && row.status === 'PENDING' ? '#fef3c7'
        : '#ffffff';
      context.fillRect(x, y, columnWidths[index], height);
      context.strokeStyle = '#cbd5e1';
      context.strokeRect(x, y, columnWidths[index], height);
      context.fillStyle = row && ((index === differenceColumn && row.shortageOver70Kg) || (index === leftColumn && row.leftOver100)) ? '#dc2626'
        : row && index === differenceColumn && row.positiveDifference ? '#166534'
        : row && index === statusColumn && row.status === 'PAID' ? '#166534'
        : row && index === statusColumn && row.status === 'PENDING' ? '#92400e'
        : '#0f172a';
      cellLines.forEach((line, lineIndex) => {
        context.font = `${line.bold ? 'bold ' : ''}${line.fontSize}px Arial, sans-serif`;
        context.fillText(line.text, x + padding, y + padding + 18 + lineIndex * lineHeight);
      });
      x += columnWidths[index];
    });
    y += height;
  };
  sections.forEach(section => {
    context.fillStyle = '#dbeafe';
    context.fillRect(0, y, width, 36);
    context.font = 'bold 16px Arial, sans-serif';
    context.fillStyle = '#1e3a8a';
    context.textAlign = 'center';
    context.fillText(section.name, width / 2, y + 24);
    context.textAlign = 'start';
    y += 36;
    drawRow(header);
    section.rows.forEach(row => drawRow(row.lines, row));
  });
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(result => result ? resolve(result) : reject(new Error('Unable to create the payment image.')), 'image/png');
  });
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
};
