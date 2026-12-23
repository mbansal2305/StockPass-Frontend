import React, { useState, useMemo } from 'react';
import { useApp } from '../../context/AppContext';
import { QuantityUnit, Transport, TransportRouteClient, TransportStatus } from '../../types';
import { transportsApi } from '../../api';
import {
  ArrowLeft,
  ArrowUpRight,
  ArrowDownLeft,
  Truck,
  Building2,
  Calendar,
  FileText,
  Printer,
  Edit2,
  Trash2,
  AlertTriangle,
  ArrowRight,
  CheckCircle2
} from 'lucide-react';
import { ConfirmationModal } from '../common/ConfirmationModal';
import { TransportPaymentBill } from './TransportPaymentBill';
import {
  formatCurrency,
  formatQuantityWithUnit,
  formatDate,
  formatTime,
  getTransportStatusBadge
} from '../../utils/formatters';

const convertWeightUnit = (quantity: number, fromUnit: string, toUnit: string): number => {
  const metricTons = fromUnit === 'kg' ? quantity / 1000 : fromUnit === 'quintal' ? quantity / 10 : quantity;
  if (toUnit === 'kg') return metricTons * 1000;
  if (toUnit === 'quintal') return metricTons * 10;
  return metricTons;
};

const getShortUnitLabel = (unit?: string): string =>
  unit === 'quintal' ? 'Qtl' : unit === 'kg' ? 'Kg' : 'Mt';

const getRateUnitLabel = (unit?: string): string =>
  unit === 'quintal' ? 'Qtl' : unit === 'kg' ? 'Kg' : 'Mt';

const formatShortUnitQuantity = (quantity: number, unit?: string): string =>
  `${Number(quantity).toLocaleString('en-IN', { maximumFractionDigits: 2 })} ${getShortUnitLabel(unit)}`;

const displayFlag = (value: boolean | string | undefined): string => {
  if (typeof value === 'boolean') return value ? 'Available' : 'No';
  return value || 'No';
};

export const RouteLocationDetails: React.FC<{
  kind: 'origin' | 'destination';
  mainName: string;
  city?: string;
  mainWeight?: number;
  secondaryClients?: TransportRouteClient[];
  unit?: QuantityUnit;
  getClientName: (id: string) => string | undefined;
}> = ({ kind, mainName, city, mainWeight, secondaryClients = [], unit, getClientName }) => {
  const isOrigin = kind === 'origin';
  const formatWeight = (weight: number | undefined) =>
    weight !== undefined && Number.isFinite(weight) ? formatQuantityWithUnit(weight, unit) : 'Not available';

  return (
    <div className={isOrigin ? 'pt-1' : undefined}>
      <span className="text-emerald-700 block text-[10px] uppercase font-bold">{isOrigin ? 'Origin (From)' : 'Destination (To)'}</span>
      <div className="font-bold text-slate-900 text-sm">
        {mainName}{secondaryClients.length > 0 && <> <span className="text-xs text-slate-600 font-semibold tabular-nums">({formatWeight(mainWeight)})</span></>}
      </div>
      <div className="text-slate-500 text-[11px]">{city}</div>
      {secondaryClients.length > 0 && (
        <>
          <div className="mt-2">
            <span className="text-slate-400 block text-[10px] uppercase font-semibold">Secondary {isOrigin ? 'Origins' : 'Destinations'}</span>
            {secondaryClients.map((client, index) => (
              <div key={`${client.id}-${index}`} className="text-xs text-slate-500">
                {index + 1}. {getClientName(client.id) || client.name || `Client #${client.id}`} <span className="font-semibold tabular-nums">({formatWeight(client.grossWeight)})</span>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
};

export const TransportDetailScreen: React.FC = () => {
  const {
    transports,
    orders,
    commodities,
    clients,
    brokers,
    transporters,
    pageParams,
    navigate,
    goBack,
    currentUser,
    refreshData,
    showToast,
    transportGet
  } = useApp();

  const isOwner = currentUser?.role === 'OWNER';
  const isLabour = currentUser?.role === 'LABOUR';
  const isAccountant = currentUser?.role === 'ACCOUNTANT';

  const transportId = pageParams.transportId;
  const transport = transports.find(t => t.id === transportId);

  // Status Change Confirmation
  const [pendingStatusTarget, setPendingStatusTarget] = useState<TransportStatus | null>(null);
  const [deleteConfirmationOpen, setDeleteConfirmationOpen] = useState(false);
  const [paymentBillOpen, setPaymentBillOpen] = useState(false);

  // Lookups
  const commodityMap = useMemo(() => new Map(commodities.map(c => [c.id, c])), [commodities]);
  const clientMap = useMemo(() => new Map(clients.map(c => [c.id, c])), [clients]);
  const transporterMap = useMemo(() => new Map(transporters.map(t => [t.id, t.name])), [transporters]);
  const brokerMap = useMemo(() => new Map(brokers.map(b => [b.id, b.name])), [brokers]);
  const orderMap = useMemo(() => new Map(orders.map(o => [o.id, o])), [orders]);

  if (!transport) {
    return (
      <div className="bg-white rounded-xl p-8 text-center border border-slate-200">
        <p className="text-slate-600 font-medium">Transport consignment not found.</p>
        <button
          onClick={() => goBack(
            pageParams.returnTo === 'order-detail' ? 'order-detail' : 'transport',
            pageParams.returnTo === 'order-detail' ? { orderId: pageParams.orderId } : {}
          )}
          className="mt-3 px-3 py-1.5 bg-slate-900 text-white rounded-lg text-xs font-semibold cursor-pointer"
        >
          {pageParams.returnTo === 'order-detail' ? 'Return to Order' : 'Return to Transport List'}
        </button>
      </div>
    );
  }

  const isOwnerOnlyStatus = ['PAID', 'DELIVERY', 'FINANCE'].includes(transport.status);
  const canChangeStatus = (!isOwnerOnlyStatus || isOwner)
    && (!isLabour || transport.status === 'PENDING' || transport.status === 'DELIVERY');
  const comm = commodityMap.get(transport.commodityId);
  const commodityName = comm?.name || transport.commodityName || '-';
  const commodityType = comm?.type || transport.commodityType;
  const transpName = transport.transporterId
    ? transport.transporterName || transporterMap.get(transport.transporterId) || '-'
    : 'Direct Transport';
  const fromClient = clientMap.get(transport.fromClientId);
  const toClient = clientMap.get(transport.toClientId);
  const fromClientName = fromClient?.name || transport.fromClientName || '-';
  const toClientName = toClient?.name || transport.toClientName || '-';
  const billingFirm = clientMap.get(transport.billingFirmId);
  const billingFirmName = billingFirm?.name || transport.billingFirmName || '-';
  const badge = getTransportStatusBadge(transport.status);

  // Calculations
  const grossWeight = transport.grossWeight || 0;
  const bagNumbers = transport.bagNumbers || 0;
  const grossWeightKg = convertWeightUnit(
    grossWeight,
    transport.grossWeightUnit || 'mt',
    'kg'
  );
  const netWeightKg = grossWeightKg - (bagNumbers * (transport.bagWeight || 0)) / 1000;
  const netWeight = convertWeightUnit(
    netWeightKg,
    'kg',
    transport.grossWeightUnit || 'mt'
  );
  const receivedWeight = transport.receivedWeight || 0;
  const weightDifference = receivedWeight - grossWeight;
  const weightDifferenceQtl = convertWeightUnit(
    weightDifference,
    transport.grossWeightUnit || 'mt',
    'quintal'
  );
  const bhartiKg = transport.bagNumbers
    ? (
      convertWeightUnit(grossWeight, transport.grossWeightUnit || 'mt', 'kg')
      - transport.bagNumbers * ((transport.bagWeight || 0) / 1000)
    ) / transport.bagNumbers
    : null;
  const rentableWeight = receivedWeight > 0 ? Math.min(grossWeight, receivedWeight) : grossWeight;
  const calculatedRent = Math.trunc(transport.rentType === 'fix'
    ? transport.rent
    : Math.floor(rentableWeight) * transport.rent);
  const dues = calculatedRent
    - (transport.advanceByFirm || 0)
    - (transport.advanceByClient || 0)
    - (transport.shortage || 0)
    + (transport.extraPaid || 0)
    - (transport.finalPaid || 0);

  const handleConfirmStatusChange = async () => {
    if (!pendingStatusTarget) return;
    if (isOwnerOnlyStatus && !isOwner) {
      setPendingStatusTarget(null);
      return;
    }
    try {
      await transportsApi.updateStatus(transport.id, pendingStatusTarget);
      await transportGet(transport.id);
      showToast(`Status updated to ${pendingStatusTarget}`, 'success');
      setPendingStatusTarget(null);
    } catch (error: any) {
      showToast(error.message || 'Failed to update transport status', 'error');
    }
  };

  const handleEdit = async () => {
    if (isOwnerOnlyStatus && !isOwner) return;
    try {
      await transportGet(transport.id);
      navigate('transport-form', {
        transportId: transport.id,
        returnTo: 'transport-detail',
        detailReturnTo: pageParams.returnTo,
        detailReturnOrderId: pageParams.orderId
      });
    } catch (error: unknown) {
      showToast(error instanceof Error ? error.message : 'Failed to load transport details', 'error');
    }
  };

  const handleDeleteConfirm = async () => {
    if (!isOwner) return;
    try {
      await transportsApi.delete(transport.id);
      await refreshData();
      setDeleteConfirmationOpen(false);
      showToast(`Transport consignment ${transport.billNumber} removed`, 'info');
      goBack('transport');
    } catch (error: any) {
      showToast(error.message || 'Failed to delete transport', 'error');
    }
  };

  return (
    <div className="space-y-5">
      {/* Header and Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <button
            type="button"
            onClick={() => goBack(
              pageParams.returnTo === 'order-detail' ? 'order-detail' : 'transport',
              pageParams.returnTo === 'order-detail' ? { orderId: pageParams.orderId } : {}
            )}
            className="p-1.5 bg-white border border-slate-200 text-slate-600 hover:text-slate-900 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              {transport.transportType && transport.transportType !== 'Normal' && (
                <span className={`inline-flex shrink-0 items-center rounded-full border px-1.5 py-0.5 font-sans text-[12px] font-bold tracking-wide ${
                  transport.transportType === 'Spot'
                    ? 'border-teal-200 bg-teal-50 text-teal-800'
                    : transport.transportType === 'Finance'
                    ? 'border-purple-200 bg-purple-50 text-purple-800'
                    : 'border-blue-200 bg-blue-50 text-blue-800'
                }`}>
                  {transport.transportType === 'Spot' ? 'SPOT' : transport.transportType === 'Finance' ? 'FIN' : 'DEL'}
                </span>
              )}
              <span className="font-mono text-xl font-bold text-slate-900">{transport.billNumber}</span>
              <span className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-semibold ${
                transport.direction === 'inward'
                  ? 'bg-emerald-100 text-emerald-800'
                  : 'bg-blue-100 text-blue-800'
              }`}>
                {transport.direction === 'inward'
                  ? <ArrowDownLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  : <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />}
                {transport.direction === 'inward' ? 'Inward' : 'Outward'}
              </span>
              <span
                className="inline-flex min-w-0 max-w-full items-center gap-1 truncate text-xs font-sans font-semibold text-violet-700"
                title={`Billing firm: ${billingFirmName}`}
              >
                <Building2 className="h-3 w-3 shrink-0" />
                <span className="truncate">{billingFirmName}</span>
              </span>
              <span className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold border ${badge.bg} ${badge.text} ${badge.border}`}>
                {badge.label}
              </span>
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className="inline-flex items-center rounded border border-sky-200 bg-sky-50 px-1.5 py-0.5 font-mono font-bold text-sky-800">
                {transport.vehicleNumber}
              </span>
              <div className="text-xs text-slate-500">
                <p>
                  Created by <span className="font-medium text-slate-700">{transport.createdBy || '-'}</span>
                  {' '}on {formatDate(transport.createdAt.slice(0, 10))} at {formatTime(transport.createdAt)}
                </p>
                {transport.updatedBy && (
                  <p>
                    Updated by <span className="font-medium text-slate-700">{transport.updatedBy}</span>
                    {' '}on {formatDate(transport.updatedAt?.slice(0, 10))} at {formatTime(transport.updatedAt)}
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setPaymentBillOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 rounded-lg text-xs font-semibold shadow-2xs cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5 text-blue-600" />
            Print Bill
          </button>

          <button
            type="button"
            onClick={() => void handleEdit()}
            disabled={isOwnerOnlyStatus && !isOwner}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 rounded-lg text-xs font-semibold shadow-2xs cursor-pointer disabled:cursor-not-allowed disabled:opacity-50"
            title={isOwnerOnlyStatus && !isOwner ? 'Only an owner can edit this transport' : undefined}
          >
            <Edit2 className="w-3.5 h-3.5" />
            Edit
          </button>

          {isOwner && (
            <button
              type="button"
              onClick={() => setDeleteConfirmationOpen(true)}
              className="p-1.5 bg-white border border-slate-200 text-red-500 hover:text-red-700 hover:bg-red-50 rounded-lg text-xs transition-colors cursor-pointer"
              title="Delete Consignment"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* STATUS CARD */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-xs font-bold text-slate-900 uppercase tracking-wider">Consignment Status</h2>
            <p className="mt-1 text-xs text-slate-500">Statuses are independent and can be changed directly.</p>
          </div>
          <div className="flex items-center gap-3">
            <span className={`inline-flex items-center rounded-full border px-2.5 py-1 text-xs font-semibold ${badge.bg} ${badge.text} ${badge.border}`}>
              {badge.label}
            </span>
            <select
              aria-label="Consignment status"
              value={transport.status}
              disabled={!canChangeStatus}
              onChange={event => {
                const nextStatus = event.target.value as TransportStatus;
                if (nextStatus !== transport.status) setPendingStatusTarget(nextStatus);
              }}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-500"
            >
              <option value="DRAFT">Draft</option>
              <option value="PENDING">Pending</option>
              {(transport.transportType === 'Normal' || transport.transportType === 'Spot') && <option value="REJECTED">Rejected</option>}
              <option
                value={
                  transport.transportType === 'Finance'
                    ? 'FINANCE'
                    : transport.transportType === 'Delivery'
                      ? 'DELIVERY'
                      : 'PAID'
                }
              >
                {transport.transportType === 'Finance'
                  ? 'Finance'
                  : transport.transportType === 'Delivery'
                    ? 'Delivery'
                    : 'Paid'}
              </option>
            </select>
          </div>
        </div>
      </div>

      {/* Main Details Grid */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* Card 1: Logistics & Route */}
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-2xs space-y-3.5">
          <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider flex items-center gap-1.5 border-b border-slate-100 pb-2">
            <Truck className="w-4 h-4 text-blue-600" />
            Route & Dispatch Details
          </h3>

          <div className="text-xs space-y-2.5">
            <RouteLocationDetails
              kind="destination" mainName={toClientName} city={toClient?.city}
              mainWeight={transport.toClientGrossWeight} secondaryClients={transport.secondaryToClients}
              unit={transport.grossWeightUnit} getClientName={id => clientMap.get(id)?.name}
            />
            <RouteLocationDetails
              kind="origin" mainName={fromClientName} city={fromClient?.city}
              mainWeight={transport.fromClientGrossWeight} secondaryClients={transport.secondaryFromClients}
              unit={transport.grossWeightUnit} getClientName={id => clientMap.get(id)?.name}
            />

            <div className="pt-2 border-t border-slate-100">
              <span className="text-slate-400 block text-[10px] uppercase font-semibold">Transporter</span>
              <span className="mt-0.5 inline-flex items-center gap-1 text-xs font-sans font-semibold text-blue-700">
                <Truck className="h-3 w-3 shrink-0" />
                <span>{transpName}</span>
              </span>
            </div>

            <div className="pt-2 border-t border-slate-100">
              <span className="text-slate-400 block text-[10px] uppercase font-semibold">Billing Firm</span>
              <span
                className="mt-0.5 inline-flex min-w-0 max-w-full items-center gap-1 truncate text-xs font-sans font-semibold text-violet-700"
                title={`Billing firm: ${billingFirmName}`}
              >
                <Building2 className="h-3 w-3 shrink-0" />
                <span className="truncate">{billingFirmName}</span>
              </span>
            </div>

            <div>
              <span className="text-slate-400 block text-[10px] uppercase font-semibold">Commodity Spec</span>
              <div className="font-medium text-slate-800">
                {commodityName}{commodityType ? ` (${commodityType})` : ''}
              </div>
            </div>

            <div className="pt-2 border-t border-slate-100">
              <span className="text-slate-400 block text-[10px] uppercase font-semibold">Loading Date</span>
              <div className="font-medium text-slate-800">{formatDate(transport.loadingDate)}</div>
            </div>
          </div>
        </div>

        {/* Card 2: Weights & Quantities */}
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-2xs space-y-3.5">
          <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider border-b border-slate-100 pb-2">
            Weights & Bag Count
          </h3>

          <div className="text-xs space-y-2.5">
            <div className="flex justify-between items-center py-1 border-b border-slate-50">
              <span className="text-slate-500">Gross Loading Weight:</span>
              <span className="font-bold text-slate-900 tabular-nums text-sm">
                {formatQuantityWithUnit(transport.grossWeight, transport.grossWeightUnit)}
              </span>
            </div>

            <div className="flex justify-between items-center py-1 border-b border-slate-50">
              <span className="text-slate-500">Bags / Packing:</span>
              <span className="font-medium text-slate-800 tabular-nums">
                {transport.bagNumbers ? `${transport.bagNumbers} bags` : '-'}
                {transport.bagWeight ? ` (@${transport.bagWeight} grams per bag)` : ''}
              </span>
            </div>

            <div className="flex justify-between items-center py-1 border-b border-slate-50">
              <span className="text-slate-500">Net Weight:</span>
              <span className={`font-bold tabular-nums text-sm ${netWeight < 0 ? 'text-red-600' : 'text-slate-900'}`}>
                {formatQuantityWithUnit(netWeight, transport.grossWeightUnit)}
              </span>
            </div>

            <div className="flex justify-between items-center py-1 border-b border-slate-50">
              <span className="text-slate-500">Bharti (kg):</span>
              <span className="font-medium text-slate-800 tabular-nums">
                {bhartiKg === null ? '-' : `${bhartiKg.toFixed(2)} kg`}
              </span>
            </div>

            <div className="flex justify-between items-center py-1 border-b border-slate-50">
              <span className="text-slate-500">Received Weight (Unloading):</span>
              <span className="font-bold text-slate-900 tabular-nums text-sm">
                {receivedWeight ? formatQuantityWithUnit(receivedWeight, transport.grossWeightUnit) : 'Pending unload'}
              </span>
            </div>

            <div className="flex justify-between items-center py-1">
              <span className="text-slate-500">Difference (Received - Gross):</span>
              <span
                className={`font-semibold tabular-nums ${
                  receivedWeight > 0
                    ? weightDifference >= 0
                      ? 'text-emerald-700'
                      : 'text-rose-700'
                    : 'text-slate-500'
                }`}
              >
                {receivedWeight > 0 ? formatQuantityWithUnit(weightDifferenceQtl, 'quintal') : '-'}
              </span>
            </div>

            <div className="pt-2 border-t border-slate-100 text-[11px] text-slate-500 flex justify-between">
              <span>Unload Date:</span>
              <span className="font-medium text-slate-800">
                {transport.unloadDate ? formatDate(transport.unloadDate) : 'Yet to unload'}
              </span>
            </div>
          </div>
        </div>

        {/* Card 3: Freight & Finance Settlements */}
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-2xs space-y-3.5">
          <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider border-b border-slate-100 pb-2">
            Freight & Account Settlement
          </h3>

          <div className="text-xs space-y-2.5">
            <div className="flex justify-between items-center py-1 border-b border-slate-50">
              <span className="text-slate-500">Agreed Rent:</span>
              <span className="font-bold font-mono text-slate-900 tabular-nums text-sm">
                {formatCurrency(transport.rent)}
                {transport.rentType === 'fix' ? ' (fixed)' : ` / ${getShortUnitLabel(transport.grossWeightUnit)}`}
              </span>
            </div>

            <div className="flex justify-between items-center py-1 border-b border-slate-50">
              <span className="text-slate-500">Total Rent:</span>
              <span className="font-bold font-mono text-slate-900 tabular-nums">
                {formatCurrency(calculatedRent)}
              </span>
            </div>

            <div className="flex justify-between items-center py-1 border-b border-slate-50">
              <span className="text-slate-500">Advance Paid by Firm:</span>
              <span className="font-mono text-slate-700 tabular-nums">
                {formatCurrency(transport.advanceByFirm)}
              </span>
            </div>

            <div className="flex justify-between items-center py-1 border-b border-slate-50">
              <span className="text-slate-500">Advance Paid by Party / Hammali:</span>
              <span className="font-mono text-slate-700 tabular-nums">
                {formatCurrency(transport.advanceByClient)}
              </span>
            </div>

            <div className="flex justify-between items-center py-1 border-b border-slate-50">
              <span className="text-slate-500">Shortage:</span>
              <span className="font-mono text-slate-700 tabular-nums">
                {formatCurrency(transport.shortage)}
              </span>
            </div>

            <div className="flex justify-between items-center py-1 border-b border-slate-50">
              <span className="text-slate-500">Extra:</span>
              <span className="font-mono text-slate-700 tabular-nums">
                {formatCurrency(transport.extraPaid)}
              </span>
            </div>

            <div className="flex justify-between items-center py-1 border-b border-slate-50">
              <span className="text-slate-500">Final Freight Paid:</span>
              <span className="font-mono font-semibold text-emerald-700 tabular-nums">
                {formatCurrency(transport.finalPaid)}
              </span>
            </div>

            <div className="flex justify-between items-center py-1.5 bg-slate-50 px-2 rounded-lg">
              <span className="text-slate-600 font-semibold">Dues:</span>
              <span className={`font-mono font-bold tabular-nums ${dues <= 100 ? 'text-emerald-700' : 'text-rose-700'}`}>
                {formatCurrency(dues)}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Mandi Documents & Receipt Numbers */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-2xs">
        <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider mb-3">
          Permits, Weighbridge Slips & Mandi Challans
        </h3>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
          <div className="p-3 bg-slate-50 rounded-lg border border-slate-100">
            <span className="text-slate-400 text-[10px] uppercase font-semibold block">Mandi Anugya / Permit</span>
            <div className="font-mono font-semibold text-slate-800 text-sm mt-0.5">
              {displayFlag(transport.anugya)}
            </div>
          </div>

          <div className="p-3 bg-slate-50 rounded-lg border border-slate-100">
            <span className="text-slate-400 text-[10px] uppercase font-semibold block">Gate Pass No</span>
            <div className="font-mono font-semibold text-slate-800 text-sm mt-0.5">
              {displayFlag(transport.gatepass)}
            </div>
          </div>

          <div className="p-3 bg-slate-50 rounded-lg border border-slate-100">
            <span className="text-slate-400 text-[10px] uppercase font-semibold block">Source Weighbridge Slip</span>
            {transport.sourceWeightReceipt ? (
              <a
                href={transport.sourceWeightReceipt}
                target="_blank"
                rel="noreferrer"
                className="mt-0.5 inline-block text-xs font-semibold text-blue-700 hover:underline"
              >
                View source receipt
              </a>
            ) : (
              <div className="mt-0.5 text-xs text-slate-500">Not attached</div>
            )}
          </div>

          <div className="p-3 bg-slate-50 rounded-lg border border-slate-100">
            <span className="text-slate-400 text-[10px] uppercase font-semibold block">Destination Unload Slip</span>
            {transport.destinationWeightReceipt ? (
              <a
                href={transport.destinationWeightReceipt}
                target="_blank"
                rel="noreferrer"
                className="mt-0.5 inline-block text-xs font-semibold text-blue-700 hover:underline"
              >
                View destination receipt
              </a>
            ) : (
              <div className="mt-0.5 text-xs text-slate-500">Not attached</div>
            )}
          </div>
        </div>

        {transport.notes && (
          <div className="mt-4 pt-3 border-t border-slate-100 text-xs text-slate-600">
            <strong>Consignment Notes:</strong> {transport.notes}
          </div>
        )}
      </div>

      {/* TRANSPORT ITEMS: ALLOCATED ORDERS TABLE */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-bold text-slate-900 tracking-tight">
              Order Allocations In This Transport ({transport.items.length})
            </h2>
            <p className="text-[11px] text-slate-500">
              Orders fulfilled by this vehicle consignment. Quantities are shown in {getShortUnitLabel(transport.grossWeightUnit)}.
            </p>
            <span className={`mt-1 inline-flex items-center rounded border px-1.5 py-0.5 text-[10px] font-semibold ${
              transport.orderless
                ? 'border-amber-200 bg-amber-50 text-amber-800'
                : 'border-slate-200 bg-slate-50 text-slate-600'
            }`}>
              {transport.orderless ? 'Orderless Transport' : 'Order-linked Transport'}
            </span>
          </div>

        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold uppercase tracking-wider">
              <tr>
                <th aria-hidden="true" className="sticky left-0 top-0 z-20 w-[4px] min-w-[4px] max-w-[4px] bg-slate-50 p-0" />
                <th className="sticky top-0 z-10 bg-slate-50 px-4 py-3">ORDER NO</th>
                <th className="sticky top-0 z-10 bg-slate-50 px-4 py-3">COMMODITY</th>
                <th className="sticky top-0 z-10 bg-slate-50 px-4 py-3">ROUTE / PARTY</th>
                <th className="sticky top-0 z-10 bg-slate-50 px-4 py-3">BROKER</th>
                <th className="sticky top-0 z-10 bg-slate-50 px-4 py-3 text-right">RATE</th>
                <th className="sticky top-0 z-10 bg-slate-50 px-4 py-3 text-right">ORDER QTY</th>
                <th className="sticky top-0 z-10 bg-slate-50 px-4 py-3 text-right">REM QTY</th>
                <th className="sticky top-0 z-10 bg-slate-50 px-4 py-3 text-right">ALLOC IN THIS TRUCK</th>
                <th className="sticky top-0 z-10 bg-slate-50 px-4 py-3 text-right">ORDER ENTRY</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {transport.items.map((item, idx) => {
                const ord = item.orderDetails || orderMap.get(item.orderId);
                const orderType = item.orderType || ord?.type;
                const isSalesOrder = orderType?.toLowerCase().includes('sales');
                const fromClientName = ord?.fromClientName
                  || clientMap.get(ord?.fromClientId || '')?.name
                  || '-';
                const toClientName = ord?.toClientName
                  || clientMap.get(ord?.toClientId || '')?.name
                  || '-';
                const partyName = isSalesOrder ? toClientName : fromClientName;
                const billingFirmName = isSalesOrder ? fromClientName : toClientName;
                const rowBgClass = ord?.status === 'COMPLETED'
                  ? 'bg-emerald-50/40 hover:bg-emerald-100/60'
                  : ord?.status === 'DRAFT'
                  ? 'bg-slate-100/60 hover:bg-slate-200/60 text-slate-700'
                  : 'bg-amber-50/40 hover:bg-amber-100/60';
                const rowStatusStripeClass = ord?.status === 'COMPLETED'
                  ? 'bg-emerald-500'
                  : ord?.status === 'DRAFT'
                  ? 'bg-slate-400'
                  : 'bg-amber-500';
                const itemCommodityName = item.orderCommodity || (ord ? commodityMap.get(ord.commodityId)?.name : commodityName);
                const itemCommodityType = item.orderCommodityType || (ord ? commodityMap.get(ord.commodityId)?.type : commodityType);
                const orderUnit = item.orderSizeUnit || ord?.remQuantityUnit || ord?.unit || 'mt';
                const orderSize = item.orderSize ?? ord?.quantity;
                const orderSizeRemaining = item.orderSizeRemaining ?? ord?.remQuantity;
                const orderQuantity = orderSize === undefined
                  ? undefined
                  : convertWeightUnit(orderSize, orderUnit, transport.grossWeightUnit || 'mt');
                const remainingQuantity = orderSizeRemaining === undefined
                  ? undefined
                  : convertWeightUnit(orderSizeRemaining, orderUnit, transport.grossWeightUnit || 'mt');
                const orderNumber = item.orderNumber || ord?.orderNumber || item.orderId;
                return (
                  <tr
                    key={item.id ?? idx}
                    tabIndex={item.orderId ? 0 : undefined}
                    onClick={event => {
                      if (!item.orderId || (event.target as HTMLElement).closest('button, a, input, select')) return;
                      navigate('order-detail', {
                        orderId: item.orderId,
                        returnTo: 'transport-detail',
                        transportId: transport.id
                      });
                    }}
                    onKeyDown={event => {
                      if (!item.orderId || event.target !== event.currentTarget) return;
                      if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault();
                        navigate('order-detail', {
                          orderId: item.orderId,
                          returnTo: 'transport-detail',
                          transportId: transport.id
                        });
                      }
                    }}
                    aria-label={item.orderId ? `View order ${orderNumber}` : undefined}
                    className={`${rowBgClass} transition-colors ${item.orderId ? 'cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-600' : ''}`}
                  >
                    <td
                      aria-hidden="true"
                      className={`sticky left-0 z-20 w-[4px] min-w-[4px] max-w-[4px] p-0 ${rowStatusStripeClass}`}
                    />
                    <td className="px-4 py-3 font-mono font-bold text-slate-900">
                      {item.orderId ? (
                        <button
                          type="button"
                          onClick={() => navigate('order-detail', {
                            orderId: item.orderId,
                            returnTo: 'transport-detail',
                            transportId: transport.id
                          })}
                          className="hover:text-blue-600 cursor-pointer"
                        >
                          <span className={isSalesOrder && ord?.isDummy
                            ? 'text-xs font-mono font-bold text-slate-400'
                            : `inline-flex items-center rounded px-2 py-1 text-xs font-mono font-bold ${
                              isSalesOrder ? 'bg-blue-100 text-blue-800' : 'bg-emerald-100 text-emerald-800'
                            }`
                          }>
                            {orderNumber}
                          </span>
                        </button>
                      ) : (
                        orderNumber
                      )}
                    </td>
                    <td className="px-4 py-3 text-slate-800">
                      <div>{itemCommodityName || '-'}</div>
                      {itemCommodityType && <div className="text-[10px] text-slate-500">{itemCommodityType}</div>}
                    </td>
                    <td className="max-w-[200px] px-4 py-3">
                      <div className="truncate" title={`${isSalesOrder ? 'To' : 'From'}: ${partyName}`}>
                        <span className="font-semibold text-slate-800">{partyName}</span>
                      </div>
                      <div className="mt-1 flex items-center gap-1 truncate text-[10px] font-semibold text-violet-700" title={`Billing firm: ${billingFirmName}`}>
                        <Building2 className="w-3 h-3 shrink-0" />
                        <span className="truncate">{billingFirmName}</span>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-slate-700">
                      {ord?.brokerName || brokerMap.get(ord?.brokerId || '') || 'Direct'}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700">
                      {ord ? (
                        <>
                          {formatCurrency(ord.rate)}
                          <span className="block text-[10px] text-slate-400">/{getRateUnitLabel(ord.unit)}</span>
                        </>
                      ) : '-'}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-slate-600">
                      {orderQuantity === undefined ? '-' : formatShortUnitQuantity(orderQuantity, transport.grossWeightUnit)}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      {remainingQuantity === undefined ? (
                        '-'
                      ) : (
                        <span className={`font-bold ${
                          orderSizeRemaining !== undefined && orderSizeRemaining <= 0
                            ? 'text-emerald-600'
                            : orderSizeRemaining !== undefined && orderSizeRemaining > 50
                            ? 'text-amber-700'
                            : 'text-slate-800'
                        }`}>
                          {formatShortUnitQuantity(remainingQuantity, transport.grossWeightUnit)}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right font-bold text-blue-700 tabular-nums">
                      {formatShortUnitQuantity(item.allocatedQuantity, transport.grossWeightUnit)}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-slate-600">
                      {formatShortUnitQuantity(item.orderEntryQuantity || 0, transport.grossWeightUnit)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {transport.items.length === 0 && (
            <p className="p-4 text-center text-xs text-slate-500">
              {transport.orderless ? 'This transport has no order allocations.' : 'No order allocations.'}
            </p>
          )}
        </div>
      </div>

      {paymentBillOpen && (
        <TransportPaymentBill
          transport={transport}
          draft={{
            receivedWeight: transport.receivedWeight || 0,
            unloadDate: transport.unloadDate || '',
            rent: transport.rent || 0,
            rentType: transport.rentType || 'per_unit',
            advanceByClient: transport.advanceByClient || 0,
            advanceByFirm: transport.advanceByFirm || 0,
            shortageAmount: transport.shortage || 0,
            extraAmount: transport.extraPaid || 0,
            finalPaid: transport.finalPaid || 0,
            notes: transport.notes || ''
          }}
          clients={clients}
          transporters={transporters}
          currentUser={currentUser}
          onClose={() => setPaymentBillOpen(false)}
        />
      )}

      {/* Advance Stage Modal */}
      <ConfirmationModal
        isOpen={!!pendingStatusTarget}
        title="Update Consignment Status"
        message={`Are you sure you want to change vehicle ${transport.vehicleNumber}'s status from "${transport.status}" to "${pendingStatusTarget}"?`}
        confirmLabel="Confirm Status"
        variant="primary"
        onConfirm={handleConfirmStatusChange}
        onCancel={() => setPendingStatusTarget(null)}
      />

      {/* Delete Confirmation */}
      <ConfirmationModal
        isOpen={deleteConfirmationOpen}
        title="Delete Consignment"
        message={`Are you sure you want to delete transport ${transport.billNumber}? Allocated order quantities will be updated accordingly.`}
        confirmLabel="Yes, Delete"
        variant="danger"
        onConfirm={handleDeleteConfirm}
        onCancel={() => setDeleteConfirmationOpen(false)}
      />
    </div>
  );
};
