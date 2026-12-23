import { apiClient } from './client';
import type { RentGrandSummary } from './personalRent';

export interface ElectricityProperty {
  id: number;
  name: string;
  ivrs: string | null;
}

export interface ElectricityBill {
  id: number | null;
  property_id: number;
  c_at: string | null;
  rcvd_date: string | null;
  electricity_amount: string | null;
}

export interface ElectricityMatrix {
  year: number;
  properties: ElectricityProperty[];
  months: { month: number; month_name: string; electricity_bills: ElectricityBill[] }[];
}

export interface ElectricityDashboard {
  year: number;
  recorded_electricity: string;
}

interface ApiResponse<T> {
  success: boolean;
  data: T;
  message?: string;
}

function dataFrom<T>(response: ApiResponse<T>): T {
  if (response?.success !== true || response.data == null) {
    throw new Error(response?.message || 'Invalid electricity response');
  }
  return response.data;
}

const isAmount = (value: unknown): value is string =>
  typeof value === 'string' && /^-?\d+(?:\.\d{1,2})?$/.test(value);

function hasYearTotals(value: Record<string, string>, years: number[]): boolean {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    && years.every(year => isAmount(value[String(year)]));
}

export const personalElectricityApi = {
  async year(year: number): Promise<ElectricityMatrix> {
    const data = dataFrom(await apiClient.get<ApiResponse<ElectricityMatrix>>(`/personal-electricity/year/?year=${year}`));
    if (data.year !== year || !Array.isArray(data.properties)
      || data.properties.some(property => !property || !Number.isInteger(property.id) || typeof property.name !== 'string'
        || (property.ivrs !== null && typeof property.ivrs !== 'string'))
      || new Set(data.properties.map(property => property.id)).size !== data.properties.length
      || !Array.isArray(data.months) || data.months.length !== 12
      || data.months.some(month => !month || !Number.isInteger(month.month) || month.month < 1 || month.month > 12
        || typeof month.month_name !== 'string' || !Array.isArray(month.electricity_bills))
      || new Set(data.months.map(month => month.month)).size !== 12
      || data.months.some(month => month.electricity_bills.length !== data.properties.length
        || new Set(month.electricity_bills.map(cell => cell?.property_id)).size !== data.properties.length
        || month.electricity_bills.some(cell => !cell || !data.properties.some(property => property.id === cell.property_id)
          || (cell.id !== null && !Number.isInteger(cell.id))
          || (cell.c_at !== null && typeof cell.c_at !== 'string')
          || (cell.rcvd_date !== null && typeof cell.rcvd_date !== 'string')
          || (cell.id === null
            ? cell.electricity_amount !== null || cell.rcvd_date !== null || cell.c_at !== null
            : !isAmount(cell.electricity_amount))))) {
      throw new Error('Invalid electricity matrix response');
    }
    return data;
  },
  async dashboard(year: number): Promise<ElectricityDashboard> {
    const data = dataFrom(await apiClient.get<ApiResponse<ElectricityDashboard>>(`/personal-electricity/dashboard/?year=${year}`));
    if (data.year !== year || !isAmount(data.recorded_electricity)) throw new Error('Invalid electricity dashboard response');
    return data;
  },
  async grandSummary(): Promise<RentGrandSummary> {
    const data = dataFrom(await apiClient.get<ApiResponse<RentGrandSummary>>('/personal-electricity/grand-summary/'));
    if (!Array.isArray(data.years) || data.years.some(year => !Number.isInteger(year))
      || new Set(data.years).size !== data.years.length
      || !Array.isArray(data.properties) || !isAmount(data.grand_total) || !hasYearTotals(data.totals_by_year, data.years)
      || data.properties.some(property => !property || typeof property.property_id !== 'number'
        || typeof property.property_name !== 'string' || !isAmount(property.grand_total)
        || !hasYearTotals(property.yearly_totals, data.years))) {
      throw new Error('Invalid electricity grand summary response');
    }
    return data;
  },
  async add(payload: { property_id: number; year: number; month: number; electricity_amount: string; rcvd_date: string }): Promise<void> {
    dataFrom(await apiClient.post<ApiResponse<unknown>>('/personal-electricity/add/', payload));
  },
  async update(id: number, electricity_amount: string, rcvd_date: string): Promise<void> {
    dataFrom(await apiClient.patch<ApiResponse<unknown>>('/personal-electricity/upd/', { id, electricity_amount, rcvd_date }));
  }
};
