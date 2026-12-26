import { apiClient } from './client';

export interface BillHisaabOrder {
  id: string | number | null;
  order_no: string | null;
  type: string | null;
  is_dummy: boolean | null;
  expiry_date: string | null;
  quantity: string | number | null;
  quantity_unit: string | null;
  quantity_fulfilled: string | number | null;
  rate: string | number | null;
  from_client: string | null;
  to_client: string | null;
  commodity: string | null;
  notes: string | null;
}

export interface BillHisaabSearchResult {
  from_client: string | null;
  to_client: string | null;
  vehicle_no: string | null;
  gross_wt: number | string;
  gross_wt_unit: string;
  rcvd_wt: number | string | null;
  bill_no: string;
  bill_date: string | null;
  billing_firm: string;
  rent: number | string;
  rent_type: string;
  orders: BillHisaabOrder[];
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  Boolean(value && typeof value === 'object' && !Array.isArray(value));

const orderText = (value: unknown): string | null =>
  value == null ? null : String(value);

const orderValue = (value: unknown): string | number | null =>
  typeof value === 'string' || typeof value === 'number' ? value : null;

export const billsApi = {
  async search(billingFirmId: string, billNumber: string): Promise<BillHisaabSearchResult> {
    if (!/^\d+$/.test(billingFirmId)) {
      throw new Error('The selected firm has an invalid ID');
    }

    const response = await apiClient.post<any>('/bills/search/', {
      billing_firm_id: Number(billingFirmId),
      bill_no: billNumber
    });
    const result = response?.data?.data ?? response?.data ?? response;
    if (!result || typeof result !== 'object' || Array.isArray(result)) {
      throw new Error('Invalid bill search response');
    }
    return {
      from_client: result.from_client == null ? null : String(result.from_client),
      to_client: result.to_client == null ? null : String(result.to_client),
      vehicle_no: result.vehicle_no == null ? null : String(result.vehicle_no),
      gross_wt: result.gross_wt ?? 0,
      gross_wt_unit: String(result.gross_wt_unit ?? ''),
      rcvd_wt: orderValue(result.rcvd_wt),
      bill_no: String(result.bill_no ?? ''),
      bill_date: result.bill_date == null ? null : String(result.bill_date),
      billing_firm: String(result.billing_firm ?? ''),
      rent: result.rent ?? 0,
      rent_type: String(result.rent_type ?? ''),
      orders: Array.isArray(result.orders)
        ? result.orders.filter(isRecord).map((order: Record<string, unknown>) => ({
            id: orderValue(order.id),
            order_no: orderText(order.order_no),
            type: orderText(order.type),
            is_dummy: typeof order.is_dummy === 'boolean' ? order.is_dummy : null,
            expiry_date: orderText(order.expiry_date),
            quantity: orderValue(order.quantity),
            quantity_unit: orderText(order.quantity_unit),
            quantity_fulfilled: orderValue(order.quantity_fulfilled),
            rate: orderValue(order.rate),
            from_client: orderText(order.from_client),
            to_client: orderText(order.to_client),
            commodity: orderText(order.commodity),
            notes: orderText(order.notes)
          }))
        : []
    };
  }
};
