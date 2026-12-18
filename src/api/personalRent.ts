import { apiClient } from './client';

export interface RentProperty {
  id: number;
  name: string;
  expected_rent: string | null;
  prev_expected_rent: string | null;
}

export interface RentCell {
  id: number | null;
  property_id: number;
  c_at?: string | null;
  rcvd_date: string | null;
  rent_amount: string | null;
  expected_rent: string | null;
}

export interface RentMatrix {
  year: number;
  properties: { id: number; name: string }[];
  months: { month: number; month_name: string; rents: RentCell[] }[];
}

export interface RentDashboard {
  year: number;
  recorded_rent: string;
  target_rent: string;
  progress_percent: string;
}

export interface RentGrandSummary {
  years: number[];
  properties: { property_id: number; property_name: string; yearly_totals: Record<string, string>; grand_total: string }[];
  totals_by_year: Record<string, string>;
  grand_total: string;
}

interface ApiResponse<T> {
  success: boolean;
  data: T;
  message?: string;
}

function dataFrom<T>(response: ApiResponse<T>): T {
  if (response?.success !== true || response.data == null) {
    throw new Error(response?.message || 'Invalid rent response');
  }
  return response.data;
}

const isAmount = (value: unknown): value is string =>
  typeof value === 'string' && /^-?\d+(?:\.\d{1,2})?$/.test(value);

function hasYearTotals(value: Record<string, string>, years: number[]): boolean {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    && years.every(year => isAmount(value[String(year)]));
}

export const personalRentApi = {
  async properties(): Promise<RentProperty[]> {
    const data = dataFrom(await apiClient.get<ApiResponse<RentProperty[]>>('/personal-master/property/sel/?is_rent=true'));
    if (!Array.isArray(data)) throw new Error('Invalid rent property response');
    return data;
  },
  async year(year: number): Promise<RentMatrix> {
    const data = dataFrom(await apiClient.get<ApiResponse<RentMatrix>>(`/personal-rent/year/?year=${year}`));
    if (!Array.isArray(data.properties) || data.properties.some(property => !property || typeof property.id !== 'number' || typeof property.name !== 'string')
      || !Array.isArray(data.months)
      || data.months.length !== 12
      || data.months.some(month => !month || !Number.isInteger(month.month) || month.month < 1 || month.month > 12 || typeof month.month_name !== 'string' || !Array.isArray(month.rents))
      || new Set(data.months.map(month => month.month)).size !== 12
      || data.months.some(month => month.rents.some(cell =>
        !cell || (cell.id !== null && (typeof cell.id !== 'number' || !Number.isInteger(cell.id)))
        || typeof cell.property_id !== 'number'
        || (cell.c_at !== undefined && cell.c_at !== null && typeof cell.c_at !== 'string')
        || (cell.rcvd_date !== null && typeof cell.rcvd_date !== 'string')
        || (cell.expected_rent !== null && typeof cell.expected_rent !== 'string')
        || (cell.id === null ? cell.rent_amount !== null || cell.rcvd_date !== null : typeof cell.rent_amount !== 'string')
      ))) {
      throw new Error('Invalid rent matrix response');
    }
    return data;
  },
  async dashboard(year: number): Promise<RentDashboard> {
    const data = dataFrom(await apiClient.get<ApiResponse<RentDashboard>>(`/personal-rent/dashboard/?year=${year}`));
    if (data.year !== year || !isAmount(data.recorded_rent) || !isAmount(data.target_rent)
      || typeof data.progress_percent !== 'string' || !/^-?\d+(?:\.\d+)?$/.test(data.progress_percent)
      || !Number.isFinite(Number(data.progress_percent))) {
      throw new Error('Invalid rent dashboard response');
    }
    return data;
  },
  async grandSummary(): Promise<RentGrandSummary> {
    const data = dataFrom(await apiClient.get<ApiResponse<RentGrandSummary>>('/personal-rent/grand-summary/'));
    if (!Array.isArray(data.years) || data.years.some(year => !Number.isInteger(year))
      || new Set(data.years).size !== data.years.length
      || !Array.isArray(data.properties) || !isAmount(data.grand_total) || !hasYearTotals(data.totals_by_year, data.years)
      || data.properties.some(property => !property || typeof property.property_id !== 'number'
        || typeof property.property_name !== 'string' || !isAmount(property.grand_total)
        || !hasYearTotals(property.yearly_totals, data.years))) {
      throw new Error('Invalid rent grand summary response');
    }
    return data;
  },
  async add(payload: { property_id: number; year: number; month: number; rent_amount: string; rcvd_date?: string }): Promise<void> {
    dataFrom(await apiClient.post<ApiResponse<unknown>>('/personal-rent/add/', payload));
  },
  async update(id: number, rent_amount: string, rcvd_date?: string): Promise<void> {
    dataFrom(await apiClient.patch<ApiResponse<unknown>>('/personal-rent/upd/', { id, rent_amount, ...(rcvd_date ? { rcvd_date } : {}) }));
  },
  async updateExpected(property_id: number, expected_rent: string): Promise<void> {
    dataFrom(await apiClient.patch<ApiResponse<unknown>>('/personal-rent/expected/upd/', { property_id, expected_rent }));
  }
};
