import { RentCell } from '../../api/personalRent';

export function rentPaise(value: string): bigint | null {
  const match = /^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(value);
  if (!match) return null;
  const amount = BigInt(match[2]) * 100n + BigInt((match[3] || '').padEnd(2, '0'));
  return match[1] ? -amount : amount;
}

export function formatRentPaise(amount: bigint): string {
  const rounded = roundRentPaise(amount);
  return `${rounded < 0n ? '-' : ''}₹${(rounded < 0n ? -rounded : rounded).toLocaleString('en-IN')}`;
}

export function formatRentAmount(value: string): string {
  const amount = rentPaise(value);
  return amount === null ? value : formatRentPaise(amount);
}

export function roundRentPaise(amount: bigint): bigint {
  const absolute = amount < 0n ? -amount : amount;
  const rounded = (absolute + 50n) / 100n;
  return amount < 0n ? -rounded : rounded;
}

export function rentInputValue(value: string | null): string {
  if (value === null || value === '') return '';
  const amount = rentPaise(value);
  return amount === null ? value : String(roundRentPaise(amount));
}

export function rentStatus(cell: RentCell): 'unrecorded' | 'unknown' | 'partial' | 'paid' {
  if (cell.id === null) return 'unrecorded';
  const actual = cell.rent_amount === null ? null : rentPaise(cell.rent_amount);
  const expected = cell.expected_rent === null ? null : rentPaise(cell.expected_rent);
  if (actual === null || expected === null) return 'unknown';
  return actual < expected ? 'partial' : 'paid';
}

function creationTime(value: string | null | undefined): { milliseconds: number; fraction: string } | null {
  if (!value) return null;
  const match = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(?:\.(\d+))?(?:Z|[+-]\d{2}:?\d{2})$/i.exec(value);
  if (!match) return null;
  const milliseconds = Date.parse(value);
  if (!Number.isFinite(milliseconds)) return null;
  return { milliseconds, fraction: (match[1] ?? '').slice(3).replace(/0+$/, '') };
}

export function hasRentCreationTime(cell: { c_at?: string | null }): boolean {
  return creationTime(cell.c_at) !== null;
}

export function compareRentCreationTime(a: { c_at?: string | null }, b: { c_at?: string | null }): number {
  const first = creationTime(a.c_at);
  const second = creationTime(b.c_at);
  if (!first) return second ? 1 : 0;
  if (!second) return -1;
  if (first.milliseconds !== second.milliseconds) return second.milliseconds - first.milliseconds;
  const length = Math.max(first.fraction.length, second.fraction.length);
  const firstFraction = first.fraction.padEnd(length, '0');
  const secondFraction = second.fraction.padEnd(length, '0');
  return firstFraction === secondFraction ? 0 : firstFraction > secondFraction ? -1 : 1;
}

export function rentTotal(cells: (RentCell | undefined)[]): bigint | null {
  let total = 0n;
  for (const cell of cells) {
    if (!cell) return null;
    if (cell.rent_amount !== null) {
      const amount = rentPaise(cell.rent_amount);
      if (amount === null) return null;
      total += amount;
    }
  }
  return total;
}
