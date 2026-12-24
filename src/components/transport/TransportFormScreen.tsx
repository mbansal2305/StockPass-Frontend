import React, { useState, useEffect, useRef } from 'react';
import { useApp } from '../../context/AppContext';
import { QuantityUnit, Transport, TransportDirection, TransportRentType, TransportStatus, TransportType, TransportItem, TransportRouteClient } from '../../types';
import { masterApi, TransportClientOption, transportsApi } from '../../api';
import {
  ArrowLeft,
  Save,
  Plus,
  Trash2,
  Truck,
  Building,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';
import { formatQuantityWithUnit, formatCurrency } from '../../utils/formatters';
import { DateInput } from '../common/DateInput';
import { DecimalInput } from '../common/DecimalInput';
import { handleFormEnterKeyDown } from '../common/formKeyboard';
import { SearchableSelect } from '../common/SearchableSelect';
import { ConfirmationModal } from '../common/ConfirmationModal';

const isFlagEnabled = (value: boolean | string | undefined): boolean => {
  if (typeof value === 'boolean') return value;
  const normalized = String(value ?? '').trim().toLowerCase();
  return Boolean(normalized && !['false', '0', 'no'].includes(normalized));
};

const getTransportTypeStatus = (transportType: TransportType): TransportStatus => {
  if (transportType === 'Normal' || transportType === 'Spot') return 'PAID';
  return transportType === 'Finance' ? 'FINANCE' : 'DELIVERY';
};

const getWeightUnitLabel = (unit: QuantityUnit): string => {
  if (unit === 'quintal') return 'Quintal';
  if (unit === 'kg') return 'Kilogram (KG)';
  return 'Metric Ton (MT)';
};

const getRateUnitLabel = (unit?: QuantityUnit): string => {
  if (unit === 'quintal') return 'Qtl';
  if (unit === 'kg') return 'Kg';
  return 'Mt';
};

const getTodayDate = (): string => {
  const today = new Date();
  const month = String(today.getMonth() + 1).padStart(2, '0');
  const day = String(today.getDate()).padStart(2, '0');
  return `${today.getFullYear()}-${month}-${day}`;
};

const convertQuantityUnit = (quantity: number, fromUnit: QuantityUnit, toUnit: QuantityUnit): number => {
  const metricTons = fromUnit === 'mt' ? quantity : fromUnit === 'quintal' ? quantity / 10 : quantity / 1000;
  if (toUnit === 'mt') return metricTons;
  if (toUnit === 'quintal') return metricTons * 10;
  return metricTons * 1000;
};

const sameId = (left: string, right: string): boolean => {
  const leftId = String(left).trim();
  const rightId = String(right).trim();
  if (leftId === rightId) return true;
  return /^\d+$/.test(leftId) && /^\d+$/.test(rightId) && Number(leftId) === Number(rightId);
};

export const SecondaryLocations: React.FC<{
  kind: 'origin' | 'destination';
  values: TransportRouteClient[];
  options: TransportClientOption[];
  error?: string;
  onChange: (values: TransportRouteClient[]) => void;
}> = ({ kind, values, options, error, onChange }) => {
  let shouldFocusNewLocation = false;

  return <>
    {values.map((client, index) => (
      <div key={index} className="mt-3">
        <label htmlFor={`transport-secondary-${kind}-${index}`} className="block text-xs font-medium text-slate-700 mb-1">
          Secondary {kind === 'origin' ? 'Origin' : 'Destination'} {index + 1}
        </label>
        <div className="flex items-center gap-2">
          <div className="min-w-0 flex-1">
            <SearchableSelect
              id={`transport-secondary-${kind}-${index}`}
              value={client.id}
              onChange={value => onChange(values.map((entry, i) =>
                i === index && !sameId(entry.id, value) ? { id: value, grossWeight: 0 } : entry
              ))}
              placeholder={`Select or search secondary ${kind}`}
              highlightFirstMatch
              selectOnTab
              options={options.map(location => ({
                id: location.id,
                label: `${location.name}${location.city ? ` (${location.city})` : ''}`,
                searchText: `${location.city || ''} ${location.clientType || ''}`
              }))}
            />
          </div>
          <button type="button" aria-label={`Remove secondary ${kind} ${index + 1}`} onClick={() => onChange(values.filter((_, i) => i !== index))} className="p-2 text-red-500 hover:bg-red-50 rounded">
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      </div>
    ))}
    {error && <p className="text-[10px] text-red-600 mt-1">{error}</p>}
    <button
      type="button"
      disabled={values.length >= 4}
      onKeyDown={event => {
        if (event.key === 'Enter' && !event.repeat) shouldFocusNewLocation = true;
      }}
      onClick={() => {
        onChange([...values, { id: '', grossWeight: 0 }]);
        if (shouldFocusNewLocation) {
          window.requestAnimationFrame(() => {
            const newLocationInput = document.getElementById(`transport-secondary-${kind}-${values.length}`);
            if (newLocationInput instanceof HTMLInputElement) newLocationInput.focus();
            else console.error(`New secondary ${kind} input was not found`);
          });
        }
      }}
      className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-blue-700 disabled:opacity-50"
    >
      <Plus className="w-3.5 h-3.5" /> Add secondary {kind}
    </button>
  </>
};

export const isRouteWeightSplitValid = (grossWeight: number, mainWeight: number, clients: TransportRouteClient[]): boolean => {
  const weights = [mainWeight, ...clients.map(client => client.grossWeight ?? 0)];
  return weights.every(weight => Number.isFinite(weight) && weight >= 0)
    && weights.reduce((sum, weight) => sum + Math.round(weight * 100), 0) === Math.round(grossWeight * 100);
};

export const getRouteWeightPayload = (grossWeight: number, mainWeight: number, clients: TransportRouteClient[]) => ({
  mainWeight: clients.length ? mainWeight : grossWeight,
  clients: clients.map(client => ({ id: client.id, grossWeight: client.grossWeight ?? 0 }))
});

export const RouteWeightSplit: React.FC<{
  kind: 'origin' | 'destination';
  mainName: string;
  mainWeight: number;
  clients: TransportRouteClient[];
  options: TransportClientOption[];
  unit: QuantityUnit;
  grossWeight: number;
  error?: string;
  onMainChange: (weight: number) => void;
  onClientsChange: (clients: TransportRouteClient[]) => void;
}> = ({ kind, mainName, mainWeight, clients, options, unit, grossWeight, error, onMainChange, onClientsChange }) => {
  const selectedClients = clients.map((client, index) => ({ client, index })).filter(({ client }) => client.id);
  if (!selectedClients.length) return null;
  const title = kind === 'origin' ? 'Origin' : 'Destination';
  const total = mainWeight + selectedClients.reduce((sum, { client }) => sum + (client.grossWeight ?? 0), 0);
  const reconciled = isRouteWeightSplitValid(grossWeight, mainWeight, clients);
  return (
    <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3">
      <h3 className="text-xs font-bold text-slate-800">{title} Weight Split ({getWeightUnitLabel(unit)})</h3>
      <div>
        <label htmlFor={`transport-${kind}-main-weight`} className="block text-xs text-slate-700 mb-1">Main {kind}: {mainName}</label>
        <DecimalInput id={`transport-${kind}-main-weight`} value={mainWeight} onChange={onMainChange} className="w-full text-xs border border-slate-300 rounded-lg px-3 py-2 tabular-nums" />
      </div>
      {selectedClients.map(({ client, index }) => (
        <div key={index}>
          <label htmlFor={`transport-${kind}-secondary-weight-${index}`} className="block text-xs text-slate-700 mb-1">
            Secondary {kind} {index + 1}: {options.find(option => sameId(option.id, client.id))?.name || client.name || client.id}
          </label>
          <DecimalInput
            id={`transport-${kind}-secondary-weight-${index}`}
            value={client.grossWeight ?? 0}
            onChange={grossWeight => onClientsChange(clients.map((entry, i) => i === index ? { ...entry, grossWeight } : entry))}
            className="w-full text-xs border border-slate-300 rounded-lg px-3 py-2 tabular-nums"
          />
        </div>
      ))}
      <div className="flex flex-wrap justify-between gap-2 border-t border-slate-200 pt-2 text-xs">
        <span className={reconciled ? 'text-emerald-700' : 'text-amber-700'}>
          {title} vs gross: <strong>{formatQuantityWithUnit(total, unit)} / {formatQuantityWithUnit(grossWeight, unit)}</strong>
        </span>
        {reconciled ? (
          <span className="text-emerald-700 font-semibold inline-flex items-center gap-1"><CheckCircle2 className="w-3.5 h-3.5" /> Reconciled</span>
        ) : (
          <span className="text-amber-700 font-semibold">Not reconciled</span>
        )}
      </div>
      {error && <p role="alert" className="text-xs text-red-600">{error}</p>}
    </div>
  );
};

export const TransportFormScreen: React.FC = () => {
  const {
    transports,
    orders,
    commodities,
    clients,
    transporters,
    pageParams,
    navigate,
    goBack,
    refreshData,
    transportGet,
    showToast,
    currentUser,
    setNavigationGuard
  } = useApp();

  const editingTransportId = pageParams.transportId;
  const existingTransport = editingTransportId ? transports.find(t => sameId(t.id, editingTransportId)) : null;
  const returnPage = pageParams.returnTo === 'transport-detail' || pageParams.returnTo === 'transport-payments'
    ? pageParams.returnTo
    : 'transport';
  const detailReturnParams = pageParams.detailReturnTo === 'order-detail'
    ? { returnTo: 'order-detail', orderId: pageParams.detailReturnOrderId }
    : {};

  // Context prefill from order if navigated via "Create Transport" button
  const prefillCommodityId = pageParams.prefillCommodityId;
  const prefillFromClientId = pageParams.prefillFromClientId;
  const prefillToClientId = pageParams.prefillToClientId;

  // Form State
  const [formData, setFormData] = useState({
    billNumber: '',
    direction: 'outward' as TransportDirection,
    loadingDate: getTodayDate(),
    billingFirmId: '',
    commodityId: prefillCommodityId || '',
    fromClientId: prefillFromClientId || '',
    toClientId: prefillToClientId || '',
    secondaryFromClients: [] as TransportRouteClient[],
    secondaryToClients: [] as TransportRouteClient[],
    fromClientGrossWeight: 0,
    toClientGrossWeight: 0,
    vehicleNumber: '',
    transportType: 'Normal' as TransportType,
    transporterId: '',
    grossWeight: 0,
    grossWeightUnit: 'quintal' as QuantityUnit,
    bagNumbers: 0,
    bagWeight: 0,
    anugya: false,
    gatepass: false,
    orderless: false,
    rent: 0,
    rentType: 'per_unit' as TransportRentType,
    advanceByClient: 0,
    advanceByFirm: 0,
    finalPaid: 0,
    extraPaid: 0,
    shortage: 0,
    unloadDate: '',
    receivedWeight: 0,
    sourceWeightReceipt: '',
    destinationWeightReceipt: '',
    status: 'PENDING' as TransportStatus,
    notes: ''
  });

  // Transport Items (Order allocations)
  const [items, setItems] = useState<TransportItem[]>([]);
  const formBaseline = useRef(JSON.stringify([formData, items]));
  const [pendingNavigation, setPendingNavigation] = useState<(() => void | Promise<void>) | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [useDummyBillNumber, setUseDummyBillNumber] = useState(false);
  const [isLoadingBillNumber, setIsLoadingBillNumber] = useState(false);
  const [billNumberError, setBillNumberError] = useState('');
  const billNumberRequest = useRef(0);
  const [sourceReceiptFile, setSourceReceiptFile] = useState<File | null>(null);
  const [destinationReceiptFile, setDestinationReceiptFile] = useState<File | null>(null);
  const [billingFirms, setBillingFirms] = useState<TransportClientOption[]>([]);
  const [locations, setLocations] = useState<TransportClientOption[]>([]);
  const [selectionCommodities, setSelectionCommodities] = useState(commodities);
  const [agencyOptions, setAgencyOptions] = useState(transporters);
  const [salesOrders, setSalesOrders] = useState(orders.filter(order => order.type === 'SALES ORDER'));
  const [purchaseOrders, setPurchaseOrders] = useState(orders.filter(order => order.type === 'PURCHASE ORDER'));
  const [transportLoadState, setTransportLoadState] = useState<'loading' | 'loaded' | 'failed'>(
    editingTransportId ? 'loading' : 'loaded'
  );
  const [loadedTransportStatus, setLoadedTransportStatus] = useState<TransportStatus | null>(null);
  const [loadedTransportGatepass, setLoadedTransportGatepass] = useState<boolean | null>(null);
  const hasUnsavedChanges = formBaseline.current !== JSON.stringify([formData, items])
    || sourceReceiptFile !== null
    || destinationReceiptFile !== null;
  const isOwner = currentUser?.role === 'OWNER';
  const isRestrictedTransport = ['PAID', 'DELIVERY', 'FINANCE'].includes(loadedTransportStatus || '');
  const isFormReadOnly = Boolean(editingTransportId) && (
    transportLoadState !== 'loaded' || (isRestrictedTransport && !isOwner)
  );
  const existingItemOrders = existingTransport?.items.flatMap(item => item.orderDetails ? [item.orderDetails] : []) || [];
  const salesOrdersWithExisting = [
    ...salesOrders,
    ...existingItemOrders.filter(order =>
      order.type === 'SALES ORDER' && !salesOrders.some(option => sameId(option.id, order.id))
    )
  ];
  const purchaseOrdersWithExisting = [
    ...purchaseOrders,
    ...existingItemOrders.filter(order =>
      order.type === 'PURCHASE ORDER' && !purchaseOrders.some(option => sameId(option.id, order.id))
    )
  ];
  const contractOrders = [...salesOrdersWithExisting, ...purchaseOrdersWithExisting];
  const getFallbackOption = (id: string, name?: string, city?: string): TransportClientOption[] =>
    id && !locations.some(location => sameId(location.id, id)) && name
      ? [{ id, name, city }]
      : [];
  const billingFirmOptions = [
    ...billingFirms,
    ...(existingTransport?.billingFirmId && existingTransport.billingFirmName
      && !billingFirms.some(firm => sameId(firm.id, existingTransport.billingFirmId))
      ? [{ id: existingTransport.billingFirmId, name: existingTransport.billingFirmName }]
      : [])
  ];
  const commodityOptions = [
    ...selectionCommodities,
    ...(existingTransport?.commodityId && existingTransport.commodityName
      && !selectionCommodities.some(commodity => sameId(commodity.id, existingTransport.commodityId))
      ? [{
        id: existingTransport.commodityId,
        name: existingTransport.commodityName,
        type: existingTransport.commodityType || ''
      }]
      : [])
  ];
  const locationOptions = [...locations];
  [
    ...getFallbackOption(existingTransport?.fromClientId || '', existingTransport?.fromClientName),
    ...getFallbackOption(existingTransport?.toClientId || '', existingTransport?.toClientName),
    ...(existingTransport?.secondaryFromClients || []),
    ...(existingTransport?.secondaryToClients || [])
  ].forEach(location => {
    if (location.name && !locationOptions.some(option => sameId(option.id, location.id))) {
      locationOptions.push({ id: location.id, name: location.name });
    }
  });
  const agencyOptionsWithFallback = [
    ...agencyOptions,
    ...(existingTransport?.transporterId && existingTransport.transporterName
      && !agencyOptions.some(agency => sameId(agency.id, existingTransport.transporterId))
      ? [{
        id: existingTransport.transporterId,
        name: existingTransport.transporterName,
        agency: existingTransport.transporterName,
        phone_number: '',
        phone: ''
      }]
      : [])
  ];

  const sourceClientName = locations.find(location => location.id === formData.fromClientId)?.name || 'Selected origin';
  const destinationClientName = locations.find(location => location.id === formData.toClientId)?.name || 'Selected destination';
  const salesOrdersForCommodity = salesOrdersWithExisting.filter(order => sameId(order.commodityId, formData.commodityId));
  const purchaseOrdersForCommodity = purchaseOrdersWithExisting.filter(order => sameId(order.commodityId, formData.commodityId));
  const contractOrdersForCommodity = [...salesOrdersForCommodity, ...purchaseOrdersForCommodity];

  useEffect(() => {
    if (!editingTransportId) {
      setTransportLoadState('loaded');
      setLoadedTransportStatus(null);
      setLoadedTransportGatepass(null);
      return;
    }

    let cancelled = false;
    setTransportLoadState('loading');
    setLoadedTransportStatus(null);
    setLoadedTransportGatepass(null);
    transportGet(editingTransportId).then(transport => {
      if (cancelled) return;
      setLoadedTransportStatus(transport.status);
      setLoadedTransportGatepass(isFlagEnabled(transport.gatepass));
      setTransportLoadState('loaded');
    }).catch((error: unknown) => {
      if (cancelled) return;
      setTransportLoadState('failed');
      showToast(error instanceof Error ? error.message : 'Failed to load transport details', 'error');
    });

    return () => {
      cancelled = true;
    };
  }, [editingTransportId]);

  useEffect(() => {
    let cancelled = false;
    const fallbackFirms = clients
      .filter(client => String(client.type).toLowerCase() === 'my_firm')
      .map(client => ({ id: client.id, name: client.name, city: client.city }));
    const fallbackLocations = clients.map(client => ({ id: client.id, name: client.name, city: client.city }));

    Promise.allSettled([
      transportsApi.selectBillingFirms(),
      transportsApi.selectLocations(),
      transportsApi.selectAgencyOptions(),
      transportsApi.selectSalesOrders({ clients, commodities }),
      transportsApi.selectPurchaseOrders({ clients, commodities }),
      masterApi.selectCommodities()
    ]).then(([firmsResult, locationsResult, agenciesResult, salesResult, purchasesResult, commoditiesResult]) => {
      if (cancelled) return;
      const nextFirms = firmsResult.status === 'fulfilled' ? firmsResult.value : fallbackFirms;
      const nextLocations = locationsResult.status === 'fulfilled' ? locationsResult.value : fallbackLocations;
      const nextAgencies = agenciesResult.status === 'fulfilled' ? agenciesResult.value : transporters;
      const nextSalesOrders = salesResult.status === 'fulfilled'
        ? salesResult.value
        : orders.filter(order => order.type === 'SALES ORDER');
      const nextPurchaseOrders = purchasesResult.status === 'fulfilled'
        ? purchasesResult.value
        : orders.filter(order => order.type === 'PURCHASE ORDER');
      const nextCommodities = commoditiesResult.status === 'fulfilled' ? commoditiesResult.value : commodities;
      setBillingFirms(nextFirms);
      setLocations(nextLocations);
      setAgencyOptions(nextAgencies);
      setSalesOrders(nextSalesOrders);
      setPurchaseOrders(nextPurchaseOrders);
      setSelectionCommodities(nextCommodities);
    });

    return () => {
      cancelled = true;
    };
  }, [clients, commodities, orders, transporters]);

  useEffect(() => {
    if (existingTransport) {
      const transportType = existingTransport.transportType || 'Normal';
      const terminalStatus = getTransportTypeStatus(transportType);
      const status = existingTransport.status === 'DRAFT'
        || existingTransport.status === 'PENDING'
        || existingTransport.status === 'REJECTED'
        || existingTransport.status === terminalStatus
        ? existingTransport.status
        : 'PENDING';

      const nextFormData = {
        billNumber: existingTransport.billNumber,
        direction: existingTransport.direction || 'outward',
        loadingDate: existingTransport.loadingDate || getTodayDate(),
        billingFirmId: existingTransport.billingFirmId,
        commodityId: existingTransport.commodityId,
        fromClientId: existingTransport.fromClientId,
        toClientId: existingTransport.toClientId,
        secondaryFromClients: existingTransport.secondaryFromClients || [],
        secondaryToClients: existingTransport.secondaryToClients || [],
        fromClientGrossWeight: existingTransport.fromClientGrossWeight ?? 0,
        toClientGrossWeight: existingTransport.toClientGrossWeight ?? 0,
        vehicleNumber: existingTransport.vehicleNumber,
        transportType,
        transporterId: existingTransport.transporterId || '',
        grossWeight: existingTransport.grossWeight,
        grossWeightUnit: existingTransport.grossWeightUnit || 'quintal',
        bagNumbers: existingTransport.bagNumbers || 0,
        bagWeight: existingTransport.bagWeight ?? 500,
        anugya: isFlagEnabled(existingTransport.anugya),
        gatepass: isFlagEnabled(existingTransport.gatepass),
        orderless: isFlagEnabled(existingTransport.orderless),
        rent: existingTransport.rent,
        rentType: existingTransport.rentType || 'per_unit',
        advanceByClient: existingTransport.advanceByClient || 0,
        advanceByFirm: existingTransport.advanceByFirm || 0,
        finalPaid: existingTransport.finalPaid || 0,
        extraPaid: existingTransport.extraPaid || 0,
        shortage: existingTransport.shortage || 0,
        unloadDate: existingTransport.unloadDate || '',
        receivedWeight: existingTransport.receivedWeight || 0,
        sourceWeightReceipt: existingTransport.sourceWeightReceipt || '',
        destinationWeightReceipt: existingTransport.destinationWeightReceipt || '',
        status,
        notes: existingTransport.notes || ''
      };
      setFormData(nextFormData);
      setItems(existingTransport.items);
      formBaseline.current = JSON.stringify([nextFormData, existingTransport.items]);
    } else {
      setFormData(prev => ({
        ...prev,
        anugya: false,
        gatepass: false
      }));

      setItems([]);
      if (!editingTransportId) formBaseline.current = JSON.stringify([formData, items]);
    }
  }, [existingTransport]);

  useEffect(() => {
    if (!hasUnsavedChanges) return;
    setNavigationGuard(proceed => {
      setPendingNavigation(() => proceed);
      return false;
    });
    const beforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', beforeUnload);
    return () => {
      setNavigationGuard(null);
      window.removeEventListener('beforeunload', beforeUnload);
    };
  }, [hasUnsavedChanges, setNavigationGuard]);

  useEffect(() => () => {
    billNumberRequest.current += 1;
  }, []);

  const handleDirectionChange = (direction: TransportDirection) => {
    if (direction === formData.direction) return;
    billNumberRequest.current += 1;
    setIsLoadingBillNumber(false);
    setBillNumberError('');
    setFormData(prev => ({
      ...prev,
      direction,
      billNumber: useDummyBillNumber ? '' : prev.billNumber
    }));
    setUseDummyBillNumber(false);
  };

  const handleDummyBillNumberChange = async (checked: boolean) => {
    const requestId = ++billNumberRequest.current;
    setUseDummyBillNumber(checked);
    setBillNumberError('');
    setFormData(prev => ({ ...prev, billNumber: '' }));
    if (!checked) {
      setIsLoadingBillNumber(false);
      return;
    }

    setIsLoadingBillNumber(true);
    try {
      const billNumber = await transportsApi.getInwardBillNumber();
      if (billNumberRequest.current === requestId) {
        setFormData(prev => ({ ...prev, billNumber }));
      }
    } catch (error) {
      if (billNumberRequest.current === requestId) {
        setUseDummyBillNumber(false);
        setBillNumberError(error instanceof Error ? error.message : 'Could not generate inward bill number');
      }
    } finally {
      if (billNumberRequest.current === requestId) setIsLoadingBillNumber(false);
    }
  };

  // When gross weight changes in normal 1-item mode, sync the single allocated quantity
  const handleGrossWeightChange = (newGross: number) => {
    setFormData(prev => ({ ...prev, grossWeight: newGross }));
    if (items.length === 1) {
      setItems([{ ...items[0], allocatedQuantity: newGross }]);
    }
  };

  const handleGrossWeightUnitChange = (unit: QuantityUnit) => {
    setFormData(prev => ({ ...prev, grossWeightUnit: unit }));
  };

  const handleAddItem = (orderType: 'SALES ORDER' | 'PURCHASE ORDER') => {
    if (formData.orderless) return;
    const orderOptions = orderType === 'SALES ORDER' ? salesOrdersForCommodity : purchaseOrdersForCommodity;
    const availableOrder = orderOptions.find(o =>
      o.status === 'PENDING' && !items.some(item => sameId(item.orderId, o.id))
    ) || orderOptions.find(o => !items.some(item => sameId(item.orderId, o.id)));
    if (availableOrder) {
      const initialQuantity = items.some(item => getOrderType(item) === orderType)
        ? 0
        : formData.grossWeight;
      setItems([...items, {
        orderId: '',
        orderType,
        allocatedQuantity: initialQuantity,
        orderEntryQuantity: initialQuantity
      }]);
      setErrors(previous => {
        const { items: _itemsError, ...remainingErrors } = previous;
        return remainingErrors;
      });
    } else {
      showToast(`No ${orderType.toLowerCase()} options available`, 'error');
    }
  };

  const handleRemoveItem = (index: number) => {
    setItems(items.filter((_, idx) => idx !== index));
    setErrors(previous => {
      const { items: _itemsError, ...remainingErrors } = previous;
      return remainingErrors;
    });
  };

  const handleItemQuantityChange = (index: number, qty: number) => {
    const next = [...items];
    next[index] = { ...next[index], allocatedQuantity: qty };
    setItems(next);
    setErrors(previous => {
      const { items: _itemsError, ...remainingErrors } = previous;
      return remainingErrors;
    });
  };

  const handleItemOrderChange = (index: number, orderId: string) => {
    if (orderId && items.some((item, itemIndex) =>
      itemIndex !== index && item.orderId && sameId(item.orderId, orderId)
    )) {
      showToast('This order is already attached to this transport', 'error');
      return;
    }
    const next = [...items];
    next[index] = {
      ...next[index],
      orderId,
      orderEntryQuantity: index === 0 ? next[index].orderEntryQuantity : 0
    };
    setItems(next);
    setErrors(previous => {
      const { items: _itemsError, ...remainingErrors } = previous;
      delete remainingErrors[`orderEntry-${index}`];
      delete remainingErrors.items;
      return remainingErrors;
    });
  };

  const handleCommodityChange = (commodityId: string) => {
    setFormData(previous => ({ ...previous, commodityId }));
    const matchingOrderIds = contractOrders
      .filter(order => sameId(order.commodityId, commodityId))
      .map(order => order.id);
    setItems(previous => previous.filter(item => matchingOrderIds.some(id => sameId(id, item.orderId))));
    setErrors({});
  };

  const handleOrderEntryChange = (index: number, orderEntryQuantity: number) => {
    const next = [...items];
    next[index] = { ...next[index], orderEntryQuantity };
    setItems(next);
    setErrors(previous => {
      const remainingErrors = { ...previous };
      delete remainingErrors[`orderEntry-${index}`];
      delete remainingErrors.items;
      return remainingErrors;
    });
  };

  const getItemOrderType = (item: TransportItem): 'SALES ORDER' | 'PURCHASE ORDER' | undefined => {
    const apiType = item.orderType?.toLowerCase();
    if (apiType?.includes('sales')) return 'SALES ORDER';
    if (apiType?.includes('purchase')) return 'PURCHASE ORDER';
    return undefined;
  };
  const orderTypeById = new Map(contractOrdersForCommodity.map(order => [order.id.trim(), order.type]));
  const findOrderForItem = (orderId: string) => contractOrdersForCommodity.find(order => sameId(order.id, orderId));
  const getRemaining = (item: TransportItem, order?: typeof contractOrdersForCommodity[number]) => {
    const originalItem = existingTransport?.items.find(original => sameId(original.orderId, item.orderId));
    const itemWasChanged = item.id !== undefined && existingTransport?.items.some(original =>
      original.id === item.id && !sameId(original.orderId, item.orderId)
    );
    const remaining = order?.remQuantity !== undefined
      ? convertQuantityUnit(order.remQuantity, order.remQuantityUnit || 'mt', formData.grossWeightUnit)
      : item.orderSizeRemaining === undefined || itemWasChanged
      ? undefined
      : convertQuantityUnit(
        item.orderSizeRemaining,
        item.orderSizeUnit || 'mt',
        formData.grossWeightUnit
      );
    if (remaining === undefined) return undefined;

    const originalEntry = originalItem
      ? convertQuantityUnit(
        Number(originalItem.orderEntryQuantity) || 0,
        existingTransport?.grossWeightUnit || 'quintal',
        formData.grossWeightUnit
      )
      : 0;
    return remaining + (originalEntry - (Number(item.orderEntryQuantity) || 0));
  };
  const getOrderType = (item: TransportItem): 'SALES ORDER' | 'PURCHASE ORDER' | undefined => {
    const normalizedId = String(item.orderId).trim();
    const directMatch = orderTypeById.get(normalizedId);
    if (directMatch) return directMatch;
    const lookedUpType = findOrderForItem(item.orderId)?.type;
    return lookedUpType === 'SALES ORDER' || lookedUpType === 'PURCHASE ORDER'
      ? lookedUpType
      : getItemOrderType(item);
  };
  const salesAllocated = items.reduce((sum, item) => {
    return getOrderType(item) === 'SALES ORDER' ? sum + (Number(item.allocatedQuantity) || 0) : sum;
  }, 0);
  const purchaseAllocated = items.reduce((sum, item) => {
    return getOrderType(item) === 'PURCHASE ORDER' ? sum + (Number(item.allocatedQuantity) || 0) : sum;
  }, 0);
  const hasSalesItems = items.some(item => getOrderType(item) === 'SALES ORDER');
  const hasPurchaseItems = items.some(item => getOrderType(item) === 'PURCHASE ORDER');
  const renderAllocationGroup = (orderType: 'SALES ORDER' | 'PURCHASE ORDER') => {
    const orderOptions = orderType === 'SALES ORDER' ? salesOrdersForCommodity : purchaseOrdersForCommodity;
    const groupItems = items
      .map((item, index) => ({ item, index }))
      .filter(({ item }) => getOrderType(item) === orderType);

    return (
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-bold text-slate-800">{orderType === 'SALES ORDER' ? 'Sales Orders' : 'Purchase Orders'}</h3>
          <button
            type="button"
            disabled={formData.orderless}
            onClick={() => handleAddItem(orderType)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 rounded-lg text-xs font-semibold cursor-pointer disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Plus className="w-3 h-3" /> Add Order
          </button>
        </div>
        {groupItems.length === 0 ? (
          <p className="text-xs text-slate-500">No {orderType.toLowerCase()} allocated.</p>
        ) : (
          <div className="overflow-x-auto border border-slate-200 rounded-lg">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                <tr>
                  <th className="min-w-[360px] px-3 py-2">Order</th>
                  <th className="px-3 py-2 text-right">Remaining ({getWeightUnitLabel(formData.grossWeightUnit)})</th>
                  <th className="px-3 py-2 text-right">Allocated</th>
                  <th className="px-3 py-2 text-right min-w-[130px]">Order Entry ({getWeightUnitLabel(formData.grossWeightUnit)})</th>
                  <th className="px-3 py-2 text-right">Remove</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {groupItems.map(({ item, index }) => {
                  const order = findOrderForItem(item.orderId);
                  const remaining = getRemaining(item, order);
                  const getFullOrderLabel = (selectedOrder: typeof order) => selectedOrder
                    ? `${selectedOrder.orderNumber}${selectedOrder.selectorClientName ? ` (${selectedOrder.selectorClientName})` : ''} · ${formatQuantityWithUnit(selectedOrder.quantity, selectedOrder.remQuantityUnit || selectedOrder.unit)} · ${formatCurrency(selectedOrder.rate)} / ${getRateUnitLabel(selectedOrder.remQuantityUnit || selectedOrder.unit)} · ${selectedOrder.brokerName || 'Direct'}`
                    : item.orderNumber || item.orderId;
                  return (
                  <tr key={item.id ?? `${orderType}-${index}`}>
                    <td className="min-w-[360px] px-3 py-2">
                      {formData.orderless ? (
                        <span className="text-xs text-slate-700">{getFullOrderLabel(order)}</span>
                      ) : (
                        <SearchableSelect
                        id={`transport-${orderType === 'SALES ORDER' ? 'sales' : 'purchase'}-order-${index}`}
                        value={item.orderId}
                        onChange={(orderId) => handleItemOrderChange(index, orderId)}
                        placeholder="Select order"
                        selectOnTab
                        wrapOptions
                        portalOptions
                        options={[
                          ...(item.orderId && !orderOptions.some(option => sameId(option.id, item.orderId))
                            ? [{
                              id: item.orderId,
                              label: item.orderNumber || item.orderId,
                              highlightText: item.orderNumber || item.orderId
                            }]
                            : []),
                          ...orderOptions.map(option => ({
                            id: option.id,
                            label: getFullOrderLabel(option),
                            highlightText: option.orderNumber,
                            searchText: `${option.orderNumber} ${option.selectorClientName || ''} ${option.brokerName || 'Direct'}`
                          })).filter(option =>
                            sameId(option.id, item.orderId)
                            || !items.some((otherItem, otherIndex) =>
                              otherIndex !== index && sameId(otherItem.orderId, option.id)
                            )
                          )
                        ]}
                        />
                      )}
                    </td>
                    <td className={`whitespace-nowrap px-3 py-2 text-right tabular-nums ${remaining === undefined ? 'text-slate-600' : remaining <= 0 ? 'text-green-600' : 'text-orange-600'}`}>
                      {remaining === undefined ? '-' : formatQuantityWithUnit(remaining, formData.grossWeightUnit)}
                    </td>
                    <td className="px-3 py-2">
                      <DecimalInput
                        value={item.allocatedQuantity}
                        onChange={(quantity) => handleItemQuantityChange(index, quantity)}
                        className="w-[76px] text-xs border border-slate-300 rounded px-2 py-1.5 font-bold tabular-nums text-blue-700 text-right"
                      />
                    </td>
                    <td className="px-3 py-2 text-right">
                      <DecimalInput
                        value={item.orderEntryQuantity || 0}
                        onChange={(quantity) => handleOrderEntryChange(index, quantity)}
                        className="w-[110px] text-xs border border-slate-300 rounded px-2 py-1.5 tabular-nums text-slate-900 text-right"
                      />
                      {errors[`orderEntry-${index}`] && <p className="mt-1 text-left text-[10px] text-red-600">{errors[`orderEntry-${index}`]}</p>}
                    </td>
                    <td className="px-3 py-2 text-right">
                      <button
                        type="button"
                        onClick={() => handleRemoveItem(index)}
                        aria-label={`Remove ${orderType.toLowerCase()} allocation`}
                        className="p-1 text-red-500 hover:bg-red-50 rounded cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    );
  };

  const validate = (): boolean => {
    const newErrors: Record<string, string> = {};

    if (!formData.billNumber.trim()) newErrors.billNumber = 'Bill number is required';
    if (!formData.vehicleNumber.trim()) newErrors.vehicleNumber = 'Vehicle number is required';
    if (!formData.loadingDate) newErrors.loadingDate = 'Loading date is required';
    if (!formData.billingFirmId) newErrors.billingFirmId = 'Billing firm is required';
    if (!formData.commodityId) newErrors.commodityId = 'Commodity is required';
    if (!formData.fromClientId) newErrors.fromClientId = 'Dispatch origin is required';
    if (!formData.toClientId) newErrors.toClientId = 'Consignee destination is required';
    if (formData.fromClientId === formData.toClientId) {
      newErrors.toClientId = 'Origin and destination cannot be the same';
    }
    if (formData.secondaryFromClients.length > 4) newErrors.secondaryFromClients = 'At most 4 secondary origins are allowed';
    else if (formData.secondaryFromClients.some(client => !client.id)) newErrors.secondaryFromClients = 'Select or remove each secondary origin';
    if (formData.secondaryToClients.length > 4) newErrors.secondaryToClients = 'At most 4 secondary destinations are allowed';
    else if (formData.secondaryToClients.some(client => !client.id)) newErrors.secondaryToClients = 'Select or remove each secondary destination';
    if (formData.grossWeight <= 0) newErrors.grossWeight = 'Gross weight must be greater than zero';
    if (formData.secondaryFromClients.some(client => client.id) && !isRouteWeightSplitValid(formData.grossWeight, formData.fromClientGrossWeight, formData.secondaryFromClients)) {
      newErrors.fromWeightSplit = 'Origin weights must total the gross loading weight';
    }
    if (formData.secondaryToClients.some(client => client.id) && !isRouteWeightSplitValid(formData.grossWeight, formData.toClientGrossWeight, formData.secondaryToClients)) {
      newErrors.toWeightSplit = 'Destination weights must total the gross loading weight';
    }
    if (formData.rent < 0) newErrors.rent = 'Freight rent cannot be negative';

    if (items.length === 0 && !formData.orderless) {
      newErrors.items = 'Please allocate at least one order to this transport';
    } else if (items.length > 0 && hasSalesItems && hasPurchaseItems && (
      Math.abs(Number(formData.grossWeight) - salesAllocated) > 0.01 || Math.abs(Number(formData.grossWeight) - purchaseAllocated) > 0.01
    )) {
      newErrors.items = 'Sales and purchase allocation totals must each equal the gross loading weight';
    } else if (items.length > 0 && hasSalesItems && !hasPurchaseItems && Math.abs(Number(formData.grossWeight) - salesAllocated) > 0.01) {
      newErrors.items = 'Sales allocation total must equal the gross loading weight';
    } else if (items.length > 0 && hasPurchaseItems && !hasSalesItems && Math.abs(Number(formData.grossWeight) - purchaseAllocated) > 0.01) {
      newErrors.items = 'Purchase allocation total must equal the gross loading weight';
    }

    const duplicateOrder = items.find((item, index) =>
      item.orderId && items.some((otherItem, otherIndex) =>
        otherItem.orderId &&
        otherIndex !== index && sameId(otherItem.orderId, item.orderId)
      )
    );
    if (items.some(item => !String(item.orderId || '').trim())) {
      newErrors.items = 'Please select an order for each allocation';
    }
    if (duplicateOrder) {
      newErrors.items = 'Each order can only be attached once to a transport.';
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isFormReadOnly) {
      showToast(
        transportLoadState === 'failed'
          ? 'Could not verify transport status. Please reload before saving.'
          : transportLoadState === 'loading'
            ? 'Please wait while transport edit permissions are verified.'
            : 'Only an owner can edit a transport with Paid, Delivery, or Finance status.',
        'error'
      );
      return;
    }
    if (!validate()) {
      showToast('Please fix the errors in the form before saving', 'error');
      return;
    }

    // Ensure items are properly normalized
    const sanitizedItems = items.map(i => ({
      id: i.id,
      orderId: i.orderId,
      allocatedQuantity: Number(i.allocatedQuantity),
      orderEntryQuantity: Number(i.orderEntryQuantity) || 0
    }));

    let saveCompleted = false;
    try {
      const originWeights = getRouteWeightPayload(formData.grossWeight, formData.fromClientGrossWeight, formData.secondaryFromClients);
      const destinationWeights = getRouteWeightPayload(formData.grossWeight, formData.toClientGrossWeight, formData.secondaryToClients);
      const transportData = {
        id: existingTransport?.id,
        billNumber: formData.billNumber.trim(),
        direction: formData.direction,
        loadingDate: formData.loadingDate,
        billingFirmId: formData.billingFirmId,
        commodityId: formData.commodityId,
        fromClientId: formData.fromClientId,
        toClientId: formData.toClientId,
        fromClientGrossWeight: originWeights.mainWeight,
        toClientGrossWeight: destinationWeights.mainWeight,
        secondaryFromClients: originWeights.clients,
        secondaryToClients: destinationWeights.clients,
        vehicleNumber: formData.vehicleNumber.trim().toUpperCase(),
        transportType: formData.transportType,
        transporterId: formData.transporterId || null,
        grossWeight: Number(formData.grossWeight),
        grossWeightUnit: formData.grossWeightUnit,
        bagNumbers: Number(formData.bagNumbers),
        bagWeight: Number(formData.bagWeight),
        anugya: formData.anugya,
        gatepass: formData.gatepass,
        orderless: formData.orderless,
        rent: Number(formData.rent),
        rentType: formData.rentType,
        advanceByClient: Number(formData.advanceByClient),
        advanceByFirm: Number(formData.advanceByFirm),
        finalPaid: Number(formData.finalPaid),
        extraPaid: Number(formData.extraPaid),
        shortage: Number(formData.shortage),
        unloadDate: formData.unloadDate || undefined,
        receivedWeight: Number(formData.receivedWeight),
        sourceWeightReceipt: formData.sourceWeightReceipt.trim(),
        destinationWeightReceipt: formData.destinationWeightReceipt.trim(),
        status: formData.status,
        items: sanitizedItems,
        notes: formData.notes.trim(),
        createdBy: currentUser?.name || ''
      };

      const lookups = { clients, commodities, orders: contractOrders, transporters };
      const files = { source: sourceReceiptFile, destination: destinationReceiptFile };
      const saved = existingTransport
        ? await transportsApi.update({ ...transportData, id: existingTransport.id }, files, lookups)
        : await transportsApi.add(transportData, files, lookups);

      saveCompleted = true;
      await refreshData();
      const savedTransport = await transportGet(saved.id);
      showToast(existingTransport ? 'Consignment updated' : 'Transport created successfully', 'success');
      formBaseline.current = JSON.stringify([formData, items]);
      setNavigationGuard(null);
      navigate('transport-detail', {
        transportId: savedTransport.id,
        ...detailReturnParams
      }, { replace: true });
    } catch (err: any) {
      showToast(
        saveCompleted
          ? `Transport saved, but failed to open its details: ${err.message || 'Please try again'}`
          : err.message || 'Failed to save transport',
        'error'
      );
    }
  };

  const confirmDiscardChanges = () => {
    const proceed = pendingNavigation;
    setPendingNavigation(null);
    if (proceed) void proceed();
  };

  const bagCount = Number(formData.bagNumbers) || 0;
  const grossWeightKg = convertQuantityUnit(
    Number(formData.grossWeight) || 0,
    formData.grossWeightUnit,
    'kg'
  );
  const netWeightKg = grossWeightKg - (bagCount * (Number(formData.bagWeight) || 0)) / 1000;
  const netWeight = convertQuantityUnit(netWeightKg, 'kg', formData.grossWeightUnit);
  const bhartiKg = bagCount !== 0 ? netWeightKg / bagCount : null;

  return (
    <div className="max-w-4xl mx-auto space-y-4">
      {/* Header */}
      <div className="flex items-center gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => goBack(returnPage, {
              transportId: editingTransportId,
              ...(returnPage === 'transport-detail' ? detailReturnParams : {})
            })}
            className="p-1.5 bg-white border border-slate-200 text-slate-600 hover:text-slate-900 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div>
            <h1 className="text-xl font-bold text-slate-900 tracking-tight">
              {existingTransport ? `Edit Transport: ${existingTransport.vehicleNumber}` : 'Record New Transport Consignment'}
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Truck loading weight, bill details, waybill, and freight payments.
            </p>
          </div>
        </div>
      </div>

      {isFormReadOnly && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <p>
            {transportLoadState === 'loading'
              ? 'Loading transport details and verifying edit permissions...'
              : transportLoadState === 'failed'
                ? 'Could not verify this transport status. Editing is disabled; cancel and try again.'
                : 'Only an owner can edit a transport with Paid, Delivery, or Finance status.'}
          </p>
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        onKeyDown={handleFormEnterKeyDown}
        className="space-y-4"
      >
        <fieldset disabled={isFormReadOnly} className="min-w-0 space-y-4 border-0 p-0">
        {/* SECTION 1: BASIC & VEHICLE INFORMATION */}
        <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-2xs space-y-4">
          <h2 className="text-xs font-bold text-slate-900 uppercase tracking-wider border-b border-slate-100 pb-2">
            1. Consignment & Vehicle Details
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label htmlFor="transport-direction" className="block text-xs font-medium text-slate-700 mb-1">Direction</label>
              <select
                id="transport-direction"
                autoFocus={!editingTransportId}
                value={formData.direction}
                onChange={event => handleDirectionChange(event.target.value as TransportDirection)}
                className="w-full text-xs border border-slate-300 rounded-lg px-3 py-2 bg-white text-slate-900 focus:ring-2 focus:ring-blue-600 focus:outline-none"
              >
                <option value="outward">Outward</option>
                <option value="inward">Inward</option>
              </select>
            </div>

            <div>
              <label htmlFor="transport-type" className="block text-xs font-medium text-slate-700 mb-1">Transport Type</label>
              <select
                id="transport-type"
                value={formData.transportType}
                onChange={event => {
                  const transportType = event.target.value as TransportType;
                  setFormData({
                    ...formData,
                    transportType,
                    status: transportType === 'Spot' ? 'PAID' : 'PENDING'
                  });
                }}
                className="w-full text-xs border border-slate-300 rounded-lg px-3 py-2 bg-white text-slate-900 focus:ring-2 focus:ring-blue-600 focus:outline-none"
              >
                <option value="Normal">Normal</option>
                <option value="Delivery">Delivery</option>
                <option value="Finance">Finance</option>
                <option value="Spot">Spot</option>
              </select>
            </div>

            <div>
              <label htmlFor="transport-loading-date" className="block text-xs font-medium text-slate-700 mb-1">Loading Date *</label>
              <DateInput
                id="transport-loading-date"
                value={formData.loadingDate}
                onChange={loadingDate => setFormData({ ...formData, loadingDate })}
                required
              />
              {errors.loadingDate && (
                <p className="text-[10px] text-red-600 mt-1">{errors.loadingDate}</p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Vehicle Number *</label>
              <input
                type="text"
                required
                value={formData.vehicleNumber}
                onChange={(e) => setFormData({ ...formData, vehicleNumber: e.target.value })}
                placeholder="Enter vehicle number"
                className={`w-full text-xs border rounded-lg px-3 py-2 font-mono font-bold uppercase placeholder:normal-case text-slate-900 focus:ring-2 focus:ring-blue-600 focus:outline-none ${
                  errors.vehicleNumber ? 'border-red-400 bg-red-50/30' : 'border-slate-300'
                }`}
              />
              {errors.vehicleNumber && (
                <p className="text-[10px] text-red-600 mt-1">{errors.vehicleNumber}</p>
              )}
            </div>

            <div>
              <div className="flex flex-wrap items-center justify-between gap-1 mb-1">
                <label htmlFor="transport-bill-number" className="block text-xs font-medium text-slate-700">Bill Number *</label>
                {formData.direction === 'inward' && (
                  <label className="inline-flex items-center gap-1.5 text-[10px] font-semibold text-slate-600 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={useDummyBillNumber}
                      disabled={isLoadingBillNumber}
                      onChange={event => void handleDummyBillNumberChange(event.target.checked)}
                      className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600 focus:ring-blue-600 cursor-pointer disabled:cursor-not-allowed"
                    />
                    Generate Dummy Number
                  </label>
                )}
              </div>
              <input
                id="transport-bill-number"
                type="text"
                required
                readOnly={useDummyBillNumber}
                value={formData.billNumber}
                onChange={(e) => {
                  setBillNumberError('');
                  setFormData({ ...formData, billNumber: e.target.value });
                }}
                placeholder={isLoadingBillNumber ? 'Generating bill number...' : 'Enter bill number'}
                className={`w-full text-xs border rounded-lg px-3 py-2 font-mono text-slate-900 focus:ring-2 focus:ring-blue-600 focus:outline-none ${
                  errors.billNumber || billNumberError ? 'border-red-400 bg-red-50/30'
                    : useDummyBillNumber ? 'border-slate-300 bg-slate-50 text-slate-600' : 'border-slate-300'
                }`}
              />
              {(billNumberError || errors.billNumber) && (
                <p className="text-[10px] text-red-600 mt-1" role="alert">{billNumberError || errors.billNumber}</p>
              )}
            </div>

            <div>
              <label htmlFor="transport-agency" className="block text-xs font-medium text-slate-700 mb-1">Transporter Agency</label>
              <SearchableSelect
                id="transport-agency"
                value={formData.transporterId}
                onChange={transporterId => setFormData({ ...formData, transporterId })}
                placeholder="Select or search transporter agency"
                highlightFirstMatch
                selectOnTab
                options={[
                  { id: '', label: 'Direct Transport' },
                  ...agencyOptionsWithFallback.map(agency => ({
                    id: agency.id,
                    label: `${agency.name}${agency.agency && agency.agency !== agency.name ? ` (${agency.agency})` : ''}`,
                    searchText: `${agency.agency || ''} ${agency.city || ''} ${agency.phone || agency.phone_number || ''}`
                  }))
                ]}
              />
            </div>

          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
            <div>
              <label htmlFor="transport-billing-firm" className="block text-xs font-medium text-slate-700 mb-1">Billing Entity (My Firm) *</label>
              <SearchableSelect
                id="transport-billing-firm"
                value={formData.billingFirmId}
                onChange={(billingFirmId) => setFormData({ ...formData, billingFirmId })}
                placeholder="Select or search billing firm"
                highlightFirstMatch
                selectOnTab
                options={billingFirmOptions.map(firm => ({
                  id: firm.id,
                  label: `${firm.name}${firm.city ? ` (${firm.city})` : ''}`,
                  searchText: firm.city
                }))}
              />
            </div>

            <div>
              <label htmlFor="transport-commodity" className="block text-xs font-medium text-slate-700 mb-1">Commodity *</label>
              <SearchableSelect
                id="transport-commodity"
                value={formData.commodityId}
                onChange={handleCommodityChange}
                placeholder="Select or search commodity"
                highlightFirstMatch
                selectOnTab
                options={commodityOptions.map(commodity => ({
                  id: commodity.id,
                  label: `${commodity.name} (${commodity.type})`,
                  searchText: commodity.type
                }))}
              />
            </div>
          </div>
        </div>

        {/* SECTION 2: ROUTE */}
        <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-2xs space-y-4">
          <h2 className="text-xs font-bold text-slate-900 uppercase tracking-wider border-b border-slate-100 pb-2">
            2. Origin & Destination Route
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="transport-loading-origin" className="block text-xs font-medium text-slate-700 mb-1">Loading Origin (From Client / Godown) *</label>
              <SearchableSelect
                id="transport-loading-origin"
                value={formData.fromClientId}
                onChange={(fromClientId) => setFormData(previous => ({
                  ...previous, fromClientId,
                  fromClientGrossWeight: sameId(previous.fromClientId, fromClientId) ? previous.fromClientGrossWeight : 0
                }))}
                placeholder="Select or search loading origin"
                highlightFirstMatch
                selectOnTab
                options={locationOptions.map(location => ({
                  id: location.id,
                  label: `${location.name}${location.city ? ` (${location.city})` : ''}`,
                  searchText: `${location.city || ''} ${location.clientType || ''}`
                }))}
              />
              <SecondaryLocations
                kind="origin"
                values={formData.secondaryFromClients}
                options={locationOptions}
                error={errors.secondaryFromClients}
                onChange={secondaryFromClients => setFormData(previous => ({ ...previous, secondaryFromClients }))}
              />
            </div>

            <div>
              <label htmlFor="transport-unloading-destination" className="block text-xs font-medium text-slate-700 mb-1">Unloading Destination (To Consignee) *</label>
              <SearchableSelect
                id="transport-unloading-destination"
                value={formData.toClientId}
                onChange={(toClientId) => setFormData(previous => ({
                  ...previous, toClientId,
                  toClientGrossWeight: sameId(previous.toClientId, toClientId) ? previous.toClientGrossWeight : 0
                }))}
                placeholder="Select or search unloading destination"
                highlightFirstMatch
                selectOnTab
                options={locationOptions.map(location => ({
                  id: location.id,
                  label: `${location.name}${location.city ? ` (${location.city})` : ''}`,
                  searchText: `${location.city || ''} ${location.clientType || ''}`
                }))}
              />
              {errors.toClientId && (
                <p className="text-[10px] text-red-600 mt-1">{errors.toClientId}</p>
              )}
              <SecondaryLocations
                kind="destination"
                values={formData.secondaryToClients}
                options={locationOptions}
                error={errors.secondaryToClients}
                onChange={secondaryToClients => setFormData(previous => ({ ...previous, secondaryToClients }))}
              />
            </div>
          </div>
        </div>

        {/* SECTION 3: WEIGHT & MANDI PASSES */}
        <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-2xs space-y-4">
          <h2 className="text-xs font-bold text-slate-900 uppercase tracking-wider border-b border-slate-100 pb-2">
            3. Weight, Bags & Mandi Documentation
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Gross Loading Weight *</label>
              <DecimalInput
                required
                value={formData.grossWeight}
                onChange={handleGrossWeightChange}
                className="w-full text-xs border border-slate-300 rounded-lg px-3 py-2 font-bold tabular-nums text-slate-900 focus:ring-2 focus:ring-blue-600 focus:outline-none"
              />
              {errors.grossWeight && (
                <p className="text-[10px] text-red-600 mt-1">{errors.grossWeight}</p>
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Bag Count</label>
              <DecimalInput
                value={formData.bagNumbers}
                onChange={(bagNumbers) => setFormData({ ...formData, bagNumbers })}
                placeholder="500 bags"
                className="w-full text-xs border border-slate-300 rounded-lg px-3 py-2 tabular-nums text-slate-900 focus:ring-2 focus:ring-blue-600 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Weight of Each Bag (grams)</label>
              <DecimalInput
                value={formData.bagWeight}
                onChange={(bagWeight) => setFormData({ ...formData, bagWeight })}
                placeholder="50000 grams"
                className="w-full text-xs border border-slate-300 rounded-lg px-3 py-2 tabular-nums text-slate-900 focus:ring-2 focus:ring-blue-600 focus:outline-none"
              />
            </div>

            <div>
              <select
                aria-label="Gross loading weight unit"
                value={formData.grossWeightUnit}
                onChange={(e) => handleGrossWeightUnitChange(e.target.value as QuantityUnit)}
                className="w-full text-xs border border-slate-300 rounded-lg px-3 py-2 text-slate-900 focus:ring-2 focus:ring-blue-600 focus:outline-none bg-white"
              >
                <option value="mt">Metric Ton (MT)</option>
                <option value="quintal">Quintal</option>
                <option value="kg">Kilogram (KG)</option>
              </select>
            </div>

            <div>
              <input
                type="text"
                readOnly
                aria-label="Net Weight"
                value={`Net Weight: ${formatQuantityWithUnit(netWeight, formData.grossWeightUnit)}`}
                className={`w-full text-xs border border-slate-300 rounded-lg px-3 py-2 tabular-nums bg-slate-50 ${
                  netWeight < 0 ? 'text-red-600' : 'text-slate-700'
                }`}
              />
            </div>

            <div>
              <input
                type="text"
                readOnly
                aria-label="Bharti"
                value={`Bharti: ${bhartiKg !== null && Number.isFinite(bhartiKg)
                  ? `${bhartiKg.toLocaleString('en-IN', { maximumFractionDigits: 2 })} Kg`
                  : '-'}`}
                className={`w-full text-xs border border-slate-300 rounded-lg px-3 py-2 tabular-nums bg-slate-50 ${
                  bhartiKg !== null && bhartiKg < 0 ? 'text-red-600' : 'text-slate-700'
                }`}
              />
            </div>
          </div>

          {(formData.secondaryFromClients.some(client => client.id) || formData.secondaryToClients.some(client => client.id)) && <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <RouteWeightSplit
              kind="origin"
              mainName={locationOptions.find(location => sameId(location.id, formData.fromClientId))?.name || 'Selected origin'}
              mainWeight={formData.fromClientGrossWeight}
              clients={formData.secondaryFromClients}
              options={locationOptions}
              unit={formData.grossWeightUnit}
              grossWeight={formData.grossWeight}
              error={!isRouteWeightSplitValid(formData.grossWeight, formData.fromClientGrossWeight, formData.secondaryFromClients) ? errors.fromWeightSplit : undefined}
              onMainChange={fromClientGrossWeight => setFormData(previous => ({ ...previous, fromClientGrossWeight }))}
              onClientsChange={secondaryFromClients => setFormData(previous => ({ ...previous, secondaryFromClients }))}
            />
            <RouteWeightSplit
              kind="destination"
              mainName={locationOptions.find(location => sameId(location.id, formData.toClientId))?.name || 'Selected destination'}
              mainWeight={formData.toClientGrossWeight}
              clients={formData.secondaryToClients}
              options={locationOptions}
              unit={formData.grossWeightUnit}
              grossWeight={formData.grossWeight}
              error={!isRouteWeightSplitValid(formData.grossWeight, formData.toClientGrossWeight, formData.secondaryToClients) ? errors.toWeightSplit : undefined}
              onMainChange={toClientGrossWeight => setFormData(previous => ({ ...previous, toClientGrossWeight }))}
              onClientsChange={secondaryToClients => setFormData(previous => ({ ...previous, secondaryToClients }))}
            />
          </div>}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
            <div>
              <label htmlFor="transport-anugya" className="flex items-center gap-2 text-xs font-medium text-slate-700">
                <input
                  id="transport-anugya"
                  type="checkbox"
                  checked={formData.anugya}
                  onChange={(e) => setFormData({ ...formData, anugya: e.target.checked })}
                  className="h-4 w-4 rounded border-slate-300 text-blue-600 accent-blue-600 focus:ring-blue-600 disabled:opacity-100"
                />
                Mandi Anugya / Permit Available
              </label>
            </div>

            <div>
              <label htmlFor="transport-gatepass" className="flex items-center gap-2 text-xs font-medium text-slate-700">
                <input
                  id="transport-gatepass"
                  type="checkbox"
                  checked={formData.gatepass}
                  disabled={Boolean(editingTransportId) && loadedTransportGatepass === true && !isOwner}
                  onChange={(e) => setFormData({ ...formData, gatepass: e.target.checked })}
                  className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
                />
                Gate Pass Paid
              </label>
            </div>
          </div>
        </div>

        {/* SECTION 4: SALES AND PURCHASE ORDER ALLOCATION */}
        <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-2xs space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-2">
            <div>
              <h2 className="text-xs font-bold text-slate-900 uppercase tracking-wider">4. Order Allocation</h2>
              <p className="text-[11px] text-slate-500 mt-1">
                {formData.orderless
                  ? 'Adding or changing orders is disabled. Existing allocations can still be removed.'
                  : "When both order types are attached, each type's allocation total must equal gross weight."}
              </p>
            </div>
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
              <span>Orderless Transport</span>
              <input
                type="checkbox"
                role="switch"
                checked={formData.orderless}
                onChange={event => {
                  setFormData(previous => ({ ...previous, orderless: event.target.checked }));
                  setErrors(previous => {
                    const { items: _itemsError, ...remainingErrors } = previous;
                    return remainingErrors;
                  });
                }}
                className="peer sr-only"
              />
              <span aria-hidden="true" className="relative h-6 w-11 rounded-full bg-slate-300 transition-colors peer-checked:bg-blue-600 peer-focus-visible:ring-2 peer-focus-visible:ring-blue-600 peer-focus-visible:ring-offset-2">
                <span className={`absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow-sm transition-transform ${formData.orderless ? 'translate-x-5' : ''}`} />
              </span>
            </label>
          </div>

          <div className={`space-y-5 ${formData.orderless ? 'rounded-lg border border-slate-200 bg-slate-100 p-3' : ''}`}>
            {renderAllocationGroup('SALES ORDER')}
            <div className="border-t border-slate-200" />
            {renderAllocationGroup('PURCHASE ORDER')}

            <div className="p-3 bg-slate-50 rounded-lg border border-slate-200 space-y-2 text-xs">
              <div className="flex flex-wrap justify-between gap-2">
                <span className="text-slate-600">Sales allocation: <strong>{formatQuantityWithUnit(salesAllocated, formData.grossWeightUnit)}</strong></span>
                <span className="text-slate-600">Purchase allocation: <strong>{formatQuantityWithUnit(purchaseAllocated, formData.grossWeightUnit)}</strong></span>
              </div>
              <div className="flex flex-wrap justify-between gap-2 border-t border-slate-200 pt-2">
                <span className="text-slate-600">Gross weight: <strong>{formatQuantityWithUnit(Number(formData.grossWeight), formData.grossWeightUnit)}</strong></span>
                {hasSalesItems && <span className={Math.abs(Number(formData.grossWeight) - salesAllocated) <= 0.01 ? 'text-emerald-700' : 'text-amber-700'}>Sales vs gross: <strong>{formatQuantityWithUnit(salesAllocated, formData.grossWeightUnit)} / {formatQuantityWithUnit(Number(formData.grossWeight), formData.grossWeightUnit)}</strong></span>}
                {hasPurchaseItems && <span className={Math.abs(Number(formData.grossWeight) - purchaseAllocated) <= 0.01 ? 'text-emerald-700' : 'text-amber-700'}>Purchase vs gross: <strong>{formatQuantityWithUnit(purchaseAllocated, formData.grossWeightUnit)} / {formatQuantityWithUnit(Number(formData.grossWeight), formData.grossWeightUnit)}</strong></span>}
                {((hasSalesItems && Math.abs(Number(formData.grossWeight) - salesAllocated) <= 0.01) || !hasSalesItems) &&
                  ((hasPurchaseItems && Math.abs(Number(formData.grossWeight) - purchaseAllocated) <= 0.01) || !hasPurchaseItems) && (
                    <span className="text-emerald-700 font-semibold inline-flex items-center gap-1"><CheckCircle2 className="w-3.5 h-3.5" /> Reconciled</span>
                  )}
              </div>
              {errors.items && <p className="text-red-600">{errors.items}</p>}
            </div>
          </div>
        </div>

        {/* SECTION 5: FREIGHT & ACCOUNTING */}
        <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-2xs space-y-4">
          <h2 className="text-xs font-bold text-slate-900 uppercase tracking-wider border-b border-slate-100 pb-2">
            5. Freight Rent & Payment Settlement
          </h2>

          <div className="space-y-4">
            <div className="inline-flex p-1 bg-slate-100 rounded-lg border border-slate-200">
              <button
                type="button"
                aria-pressed={formData.rentType === 'per_unit'}
                onClick={() => setFormData({ ...formData, rentType: 'per_unit' })}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer ${formData.rentType === 'per_unit' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'}`}
              >
                Per Unit
              </button>
              <button
                type="button"
                aria-pressed={formData.rentType === 'fix'}
                onClick={() => setFormData({ ...formData, rentType: 'fix' })}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer ${formData.rentType === 'fix' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'}`}
              >
                Fixed Rent
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label className="block min-h-8 text-xs font-medium text-slate-700 mb-1">
                {formData.rentType === 'per_unit'
                  ? `Rent per ${getWeightUnitLabel(formData.grossWeightUnit)} (₹) *`
                  : 'Fixed Rent (₹) *'}
              </label>
              <DecimalInput
                required
                value={formData.rent}
                onChange={(rent) => setFormData({ ...formData, rent })}
                className="w-full text-xs border border-slate-300 rounded-lg px-3 py-2 font-mono tabular-nums text-slate-900 focus:ring-2 focus:ring-blue-600 focus:outline-none"
              />
            </div>

            <div>
              <label className="block min-h-8 text-xs font-medium text-slate-700 mb-1">Advance Paid by Firm (₹)</label>
              <DecimalInput
                value={formData.advanceByFirm}
                onChange={(advanceByFirm) => setFormData({ ...formData, advanceByFirm })}
                className="w-full text-xs border border-slate-300 rounded-lg px-3 py-2 font-mono tabular-nums text-slate-900 focus:ring-2 focus:ring-blue-600 focus:outline-none"
              />
            </div>

            <div>
              <label className="block min-h-8 text-xs font-medium text-slate-700 mb-1">Advance Paid by Party / Hammali (₹)</label>
              <DecimalInput
                value={formData.advanceByClient}
                onChange={(advanceByClient) => setFormData({ ...formData, advanceByClient })}
                className="w-full text-xs border border-slate-300 rounded-lg px-3 py-2 font-mono tabular-nums text-slate-900 focus:ring-2 focus:ring-blue-600 focus:outline-none"
              />
            </div>

            <div>
              <label className="block min-h-8 text-xs font-medium text-slate-700 mb-1">Extra (₹)</label>
              <DecimalInput
                value={formData.extraPaid}
                onChange={(extraPaid) => setFormData({ ...formData, extraPaid })}
                className="w-full text-xs border border-slate-300 rounded-lg px-3 py-2 font-mono tabular-nums text-slate-900 focus:ring-2 focus:ring-blue-600 focus:outline-none"
              />
            </div>

            <div>
              <label className="block min-h-8 text-xs font-medium text-slate-700 mb-1">Shortage (₹)</label>
              <DecimalInput
                value={formData.shortage}
                onChange={(shortage) => setFormData({ ...formData, shortage })}
                className="w-full text-xs border border-slate-300 rounded-lg px-3 py-2 font-mono tabular-nums text-slate-900 focus:ring-2 focus:ring-blue-600 focus:outline-none"
              />
            </div>

            <div>
              <label className="block min-h-8 text-xs font-medium text-slate-700 mb-1">Final Settled Paid (₹)</label>
              <DecimalInput
                value={formData.finalPaid}
                onChange={(finalPaid) => setFormData({ ...formData, finalPaid })}
                className="w-full text-xs border border-slate-300 rounded-lg px-3 py-2 font-mono tabular-nums text-slate-900 focus:ring-2 focus:ring-blue-600 focus:outline-none"
              />
            </div>
          </div>
          </div>
        </div>

        {/* SECTION 6: WORKFLOW STAGE & DELIVERY */}
        <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-2xs space-y-4">
          <h2 className="text-xs font-bold text-slate-900 uppercase tracking-wider border-b border-slate-100 pb-2">
            6. Consignment Status & Destination Unloading
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Workflow Status</label>
              <select
                value={formData.status}
                onChange={(e) => setFormData({ ...formData, status: e.target.value as TransportStatus })}
                className="w-full text-xs border border-slate-300 rounded-lg px-3 py-2 text-slate-900 focus:ring-2 focus:ring-blue-600 focus:outline-none bg-white font-medium"
              >
                <option value="DRAFT">Draft</option>
                <option value="PENDING">Pending</option>
                <option value={getTransportTypeStatus(formData.transportType)}>
                  {formData.transportType === 'Normal'
                    ? 'Paid'
                    : formData.transportType === 'Spot'
                      ? 'Paid'
                    : formData.transportType === 'Finance'
                      ? 'Finance'
                      : 'Delivery'}
                </option>
                <option value="REJECTED">Rejected</option>
              </select>
            </div>

            <div>
              <label htmlFor="transport-unload-date" className="block text-xs font-medium text-slate-700 mb-1">Unload Date</label>
              <DateInput
                id="transport-unload-date"
                value={formData.unloadDate}
                onChange={unloadDate => setFormData({ ...formData, unloadDate })}
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Received Weight (MT at Gate)</label>
              <DecimalInput
                value={formData.receivedWeight}
                onChange={(receivedWeight) => setFormData({ ...formData, receivedWeight })}
                placeholder="Optional until unloaded"
                className="w-full text-xs border border-slate-300 rounded-lg px-3 py-2 tabular-nums text-slate-900 focus:ring-2 focus:ring-blue-600 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Notes / Driver Details</label>
            <textarea
              rows={2}
              value={formData.notes}
              onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
              placeholder="e.g. Driver name, mobile number, tare weighbridge details..."
              className="w-full text-xs border border-slate-300 rounded-lg px-3 py-2 text-slate-900 focus:ring-2 focus:ring-blue-600 focus:outline-none"
            />
          </div>
        </div>

        {/* SECTION 7: WEIGHT RECEIPTS */}
        <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-2xs space-y-4">
          <h2 className="text-xs font-bold text-slate-900 uppercase tracking-wider border-b border-slate-100 pb-2">
            7. Weight Receipts
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="source-weight-receipt" className="block text-xs font-medium text-slate-700 mb-1">
                Source Weight Receipt · {sourceClientName}
              </label>
              <input
                id="source-weight-receipt"
                type="file"
                accept=".pdf,image/*"
                onChange={(event) => setSourceReceiptFile(event.target.files?.[0] || null)}
                className="block w-full text-xs text-slate-600 file:mr-3 file:rounded-md file:border-0 file:bg-slate-100 file:px-3 file:py-2 file:text-xs file:font-semibold file:text-slate-700 hover:file:bg-slate-200"
              />
              {formData.sourceWeightReceipt && (
                <a
                  href={formData.sourceWeightReceipt}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-1 block truncate text-[11px] text-blue-700 hover:underline"
                >
                  View current source receipt
                </a>
              )}
            </div>

            <div>
              <label htmlFor="destination-weight-receipt" className="block text-xs font-medium text-slate-700 mb-1">
                Destination Weight Receipt · {destinationClientName}
              </label>
              <input
                id="destination-weight-receipt"
                type="file"
                accept=".pdf,image/*"
                onChange={(event) => setDestinationReceiptFile(event.target.files?.[0] || null)}
                className="block w-full text-xs text-slate-600 file:mr-3 file:rounded-md file:border-0 file:bg-slate-100 file:px-3 file:py-2 file:text-xs file:font-semibold file:text-slate-700 hover:file:bg-slate-200"
              />
              {formData.destinationWeightReceipt && (
                <a
                  href={formData.destinationWeightReceipt}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-1 block truncate text-[11px] text-blue-700 hover:underline"
                >
                  View current destination receipt
                </a>
              )}
            </div>
          </div>
        </div>

        </fieldset>

        {/* Action Buttons */}
        <div className="flex items-center justify-end gap-3 pt-2">
          <button
            type="button"
            onClick={() => goBack(returnPage, {
              transportId: editingTransportId,
              ...(returnPage === 'transport-detail' ? detailReturnParams : {})
            })}
            className="px-4 py-2 text-xs font-semibold text-slate-600 hover:text-slate-800 hover:bg-slate-200/50 rounded-lg transition-colors cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={isFormReadOnly || isLoadingBillNumber}
            className="inline-flex items-center gap-2 px-5 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-semibold shadow-xs cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Save className="w-3.5 h-3.5" />
            {existingTransport ? 'Save Changes' : 'Save Transport Consignment'}
          </button>
        </div>
      </form>
      {pendingNavigation && (
        <ConfirmationModal
          isOpen
          title="Discard unsaved changes?"
          message="Your transport changes have not been saved. Are you sure you want to leave?"
          confirmLabel="Discard changes"
          variant="warning"
          onConfirm={confirmDiscardChanges}
          onCancel={() => setPendingNavigation(null)}
        />
      )}
    </div>
  );
};
