import React, { useState, useEffect, useMemo, useLayoutEffect, useRef, useCallback } from 'react';
import { TransportListFilterState, useApp } from '../../context/AppContext';
import { Broker, Transport, TransportDirection, TransportStatus, Transporter } from '../../types';
import { PaginatedTransportsResult, transportsApi } from '../../api';
import { masterApi } from '../../api/master';
import {
  Search,
  Plus,
  Truck,
  Layers,
  XCircle,
  Eye,
  Edit2,
  Trash2,
  CheckCircle,
  ArrowUpRight,
  ArrowDownLeft,
  FilterX,
  Calendar,
  Building2,
  FileSpreadsheet,
  MoreVertical,
  SlidersHorizontal,
  ChevronDown,
  ArrowUpDown,
  Printer
} from 'lucide-react';
import { ConfirmationModal } from '../common/ConfirmationModal';
import { shouldIgnoreShortcut } from '../common/keyboardShortcuts';
import { MultiSearchableSelect } from '../common/SearchableSelect';
import { formatDate, formatQuantityWithUnit, getTransportStatusBadge } from '../../utils/formatters';
import { sortOptionalStrings } from '../../utils/sortOptionalStrings';
import { TransportGatePassPreview } from './TransportGatePassPreview';
import { RouteClientButton, RouteClientDetails } from './RouteClientDetails';

const toNumericIds = (ids: string[]): number[] | undefined => {
  const numericIds = ids
    .map(id => Number(id))
    .filter(id => Number.isSafeInteger(id) && id > 0);
  return numericIds.length ? numericIds : undefined;
};

const DIRECT_TRANSPORT_FILTER_ID = 'direct-transport';

const toTransporterIds = (ids: string[]): (number | null)[] | undefined => {
  const transporterIds = ids.flatMap(id => {
    if (id === DIRECT_TRANSPORT_FILTER_ID) return [null];
    const numericId = Number(id);
    return Number.isSafeInteger(numericId) && numericId > 0 ? [numericId] : [];
  });
  return transporterIds.length ? transporterIds : undefined;
};

const DIRECT_DEAL_FILTER_ID = 'direct-deal';

const toBrokerIds = (ids: string[]): (number | null)[] | undefined => {
  const brokerIds = ids.flatMap(id => {
    if (id === DIRECT_DEAL_FILTER_ID) return [null];
    const numericId = Number(id);
    return Number.isSafeInteger(numericId) && numericId > 0 ? [numericId] : [];
  });
  return brokerIds.length ? brokerIds : undefined;
};

type DatePreset = 'all' | 'month' | 'three-months' | 'six-months' | 'range';
type SortField = 'loadingDate' | 'billNumber' | 'unloadDate';

const toDateInputValue = (date: Date): string => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const shiftDateByMonths = (date: Date, months: number): Date => {
  const shifted = new Date(date.getFullYear(), date.getMonth() + months, 1);
  const lastDay = new Date(shifted.getFullYear(), shifted.getMonth() + 1, 0).getDate();
  shifted.setDate(Math.min(date.getDate(), lastDay));
  return shifted;
};

const formatTransportListDate = (date: string | null | undefined): string =>
  formatDate(date).replace(/ (\d{4})$/, (_, year: string) => `'${year.slice(-2)}`);

const quantityToQuintals = (quantity: number, unit: Transport['grossWeightUnit']): number => {
  if (unit === 'mt') return quantity * 10;
  if (unit === 'kg') return quantity / 100;
  return quantity;
};

export const GatePassStatusBadge: React.FC<Pick<Transport, 'anugya' | 'gatepass'>> = ({ anugya, gatepass }) => {
  return (
    <span className={`inline-flex items-center rounded-full border px-2 py-1 text-[10px] font-semibold ${
      anugya === true
        ? 'border-blue-200 bg-blue-50 text-blue-700'
        : gatepass === true
          ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
          : 'border-slate-200 bg-slate-50 text-slate-500'
    }`}>
      {anugya === true ? 'T Paid' : gatepass === true ? 'Paid' : 'Unpaid'}
    </span>
  );
};

export const TransportRoute: React.FC<{
  transport: Transport;
  fromClient: string;
  toClient: string;
  onSelect: (id: string, name: string) => void;
}> = ({ transport, fromClient, toClient, onSelect }) => {
  const isInward = transport.direction === 'inward';
  const fromCount = transport.bulkTransport ? 0 : transport.secondaryFromClients?.length || 0;
  const toCount = transport.secondaryToClients?.length || 0;
  const primaryCount = isInward ? fromCount : toCount;
  const otherCount = isInward ? toCount : fromCount;

  return (
    <>
      <div className="flex items-center gap-1.5 min-w-0" title={isInward ? fromClient : toClient}>
        {isInward ? (
          <ArrowDownLeft className="h-3.5 w-3.5 shrink-0 text-emerald-700" aria-hidden="true" />
        ) : (
          <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-blue-700" aria-hidden="true" />
        )}
        <div className="flex min-w-0 items-center">
          <RouteClientButton
            clientId={isInward ? transport.fromClientId : transport.toClientId}
            name={isInward ? fromClient : toClient}
            onSelect={onSelect}
            disabled={isInward && Boolean(transport.bulkTransport)}
          />
          {primaryCount > 0 && <span className="shrink-0 text-xs font-semibold text-slate-600">(+{primaryCount})</span>}
        </div>
      </div>
      <div className="mt-0.5 flex items-center gap-1.5 min-w-0" title={isInward ? toClient : fromClient}>
        <span className="shrink-0 text-[10px] font-bold uppercase tracking-wide text-slate-600">
          {isInward ? 'To' : 'From'}
        </span>
        <div className="flex min-w-0 items-center">
          <span className={`truncate text-[11px] font-medium text-slate-600 ${transport.bulkTransport ? 'font-semibold' : ''}`}>
            {isInward ? toClient : fromClient}
          </span>
          {otherCount > 0 && <span className="shrink-0 text-[11px] font-medium text-slate-600">(+{otherCount})</span>}
        </div>
      </div>
    </>
  );
};

export const TransportListScreen: React.FC = () => {
  const {
    currentUser,
    refreshData,
    showToast,
    transportGet,
    navigate,
    mobileMenuOpen,
    pageParams,
    transportListFilterState,
    setTransportListFilterState,
    clients,
    commodities,
    orders,
    transporters
  } = useApp();

  const isOwner = currentUser?.role === 'OWNER';
  const isLabour = currentUser?.role === 'LABOUR';
  const isAccountant = currentUser?.role === 'ACCOUNTANT';

  // Filters & Tabs
  const validStatuses: TransportStatus[] = ['DRAFT', 'PENDING', 'DELIVERY', 'FINANCE', 'PAID', 'REJECTED'];
  const initialStatus = String(pageParams.statusFilter || 'PENDING').toUpperCase() as TransportStatus;
  const [activeTab, setActiveTab] = useState<TransportStatus | 'ALL'>(
    () => transportListFilterState?.activeTab ?? (validStatuses.includes(initialStatus) ? initialStatus : 'PENDING')
  );
  const [directionFilter, setDirectionFilter] = useState<TransportDirection>(
    () => transportListFilterState?.directionFilter ?? 'outward'
  );
  const [searchTerm, setSearchTerm] = useState(() => transportListFilterState?.searchTerm ?? '');
  const [filtersCollapsed, setFiltersCollapsed] = useState(true);
  const [debouncedSearchTerm, setDebouncedSearchTerm] = useState('');
  const [commodityFilter, setCommodityFilter] = useState<string[]>(() => transportListFilterState?.commodityFilter ?? []);
  const [transporterFilter, setTransporterFilter] = useState<string[]>(() => transportListFilterState?.transporterFilter ?? []);
  const [billingFirmFilter, setBillingFirmFilter] = useState<string[]>(() => transportListFilterState?.billingFirmFilter ?? []);
  const [fromPartyFilter, setFromPartyFilter] = useState<string[]>(() => transportListFilterState?.fromPartyFilter ?? []);
  const [toPartyFilter, setToPartyFilter] = useState<string[]>(() => transportListFilterState?.toPartyFilter ?? []);
  const [transportTypeFilter, setTransportTypeFilter] = useState<'' | 'normal' | 'delivery' | 'finance'>(
    () => transportListFilterState?.transportTypeFilter ?? ''
  );
  const [brokerFilter, setBrokerFilter] = useState<string[]>(() => transportListFilterState?.brokerFilter ?? []);
  const [datePreset, setDatePreset] = useState<DatePreset>(() => transportListFilterState?.datePreset ?? 'all');
  const [loadingDateFrom, setLoadingDateFrom] = useState(() => transportListFilterState?.loadingDateFrom ?? '');
  const [loadingDateTo, setLoadingDateTo] = useState(() => transportListFilterState?.loadingDateTo ?? '');
  const [transporterOptions, setTransporterOptions] = useState<Transporter[]>([]);
  const [brokerOptions, setBrokerOptions] = useState<Broker[]>([]);
  const [partyOptions, setPartyOptions] = useState<{ id: string; label: string; searchText: string }[]>([]);
  const [commodityOptions, setCommodityOptions] = useState<{ id: string; label: string; searchText?: string }[]>([]);
  const [billingFirmOptions, setBillingFirmOptions] = useState<{ id: string; label: string; searchText: string }[]>([]);
  const [sort, setSort] = useState<{ field: SortField; ascending: boolean } | null>(null);

  // Pagination
  const [currentPageNum, setCurrentPageNum] = useState(1);
  const pageSize = 100;
  const [selectedTransportIds, setSelectedTransportIds] = useState<string[]>([]);
  const selectAllCheckboxRef = useRef<HTMLInputElement | null>(null);
  const [reloadSequence, setReloadSequence] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [serverPage, setServerPage] = useState<PaginatedTransportsResult>({
    results: [],
    total: 0,
    page: 1,
    pageSize,
    totalPages: 1
  });

  // Confirm delete, status change & Action menu
  const [deleteTarget, setDeleteTarget] = useState<Transport | null>(null);
  const [statusChangeTarget, setStatusChangeTarget] = useState<{
    transport: Transport;
    status: TransportStatus;
  } | null>(null);
  const [openActionMenuId, setOpenActionMenuId] = useState<string | null>(null);
  const [gatePassTransport, setGatePassTransport] = useState<Transport | null>(null);
  const [routeClient, setRouteClient] = useState<{ id: string; name: string } | null>(null);
  const [actionMenuOpensUp, setActionMenuOpensUp] = useState(false);
  const [actionMenuMaxHeight, setActionMenuMaxHeight] = useState<number>();
  const actionMenuTriggerRef = useRef<HTMLButtonElement | null>(null);
  const actionMenuRef = useRef<HTMLDivElement | null>(null);
  const actionMenuScrollRef = useRef<HTMLDivElement | null>(null);
  const focusSearchAfterExpand = useRef(false);
  const isPaidTab = activeTab === 'PAID';
  const canFilterTransportType = activeTab === 'DRAFT' || activeTab === 'PENDING' || activeTab === 'ALL' || activeTab === 'REJECTED';

  useEffect(() => {
    const filters: TransportListFilterState = {
      activeTab,
      directionFilter,
      searchTerm,
      commodityFilter,
      transporterFilter,
      billingFirmFilter,
      fromPartyFilter,
      toPartyFilter,
      transportTypeFilter,
      brokerFilter,
      datePreset,
      loadingDateFrom,
      loadingDateTo
    };
    setTransportListFilterState(filters);
  }, [
    activeTab,
    directionFilter,
    searchTerm,
    commodityFilter,
    transporterFilter,
    billingFirmFilter,
    fromPartyFilter,
    toPartyFilter,
    transportTypeFilter,
    brokerFilter,
    datePreset,
    loadingDateFrom,
    loadingDateTo,
    setTransportListFilterState
  ]);

  const handleResetFilters = useCallback(() => {
    setActiveTab('PENDING');
    setDirectionFilter('outward');
    setSearchTerm('');
    setCommodityFilter([]);
    setTransporterFilter([]);
    setBillingFirmFilter([]);
    setFromPartyFilter([]);
    setToPartyFilter([]);
    setTransportTypeFilter('');
    setBrokerFilter([]);
    setDatePreset('all');
    setLoadingDateFrom('');
    setLoadingDateTo('');
    setCurrentPageNum(1);
  }, []);

  useEffect(() => {
    const handleShortcut = (event: KeyboardEvent) => {
      if (shouldIgnoreShortcut(event) || deleteTarget || statusChangeTarget || openActionMenuId || mobileMenuOpen || routeClient) return;
      const key = event.key.toLowerCase();
      if (key === 'x') {
        event.preventDefault();
        handleResetFilters();
      } else if (key === 'i' || key === 'o') {
        event.preventDefault();
        setDirectionFilter(key === 'i' ? 'inward' : 'outward');
        setCurrentPageNum(1);
      } else if (key === 'n') {
        event.preventDefault();
        navigate('transport-form', { returnTo: 'transport' });
      } else if (key === '/') {
        event.preventDefault();
        if (filtersCollapsed) {
          focusSearchAfterExpand.current = true;
          setFiltersCollapsed(false);
        } else {
          document.getElementById('transport-search')?.focus();
        }
      }
    };

    window.addEventListener('keydown', handleShortcut);
    return () => window.removeEventListener('keydown', handleShortcut);
  }, [deleteTarget, statusChangeTarget, openActionMenuId, mobileMenuOpen, routeClient, navigate, filtersCollapsed, handleResetFilters]);

  useLayoutEffect(() => {
    if (filtersCollapsed || !focusSearchAfterExpand.current) return;
    focusSearchAfterExpand.current = false;
    document.getElementById('transport-search')?.focus();
  }, [filtersCollapsed]);

  useLayoutEffect(() => {
    if (!openActionMenuId || !actionMenuTriggerRef.current || !actionMenuRef.current || !actionMenuScrollRef.current) return;

    const triggerRect = actionMenuTriggerRef.current.getBoundingClientRect();
    const scrollRect = actionMenuScrollRef.current.getBoundingClientRect();
    const menuHeight = actionMenuRef.current.scrollHeight;
    const spaceAbove = triggerRect.top - scrollRect.top;
    const spaceBelow = scrollRect.bottom - triggerRect.bottom;
    const opensUp = spaceBelow < menuHeight && spaceAbove > spaceBelow;

    setActionMenuOpensUp(opensUp);
    setActionMenuMaxHeight(Math.max(0, (opensUp ? spaceAbove : spaceBelow) - 8));
  }, [openActionMenuId]);

  // Lookups
  useEffect(() => {
    let isCurrent = true;
    Promise.allSettled([
      masterApi.selectAllClients(),
      masterApi.selectFirms(),
      masterApi.selectCommodities(),
      masterApi.selectBrokers(),
      transportsApi.selectAgencyOptions()
    ]).then(([clientsResult, firmsResult, commoditiesResult, brokersResult, transportersResult]) => {
      if (!isCurrent) return;
      if (clientsResult.status === 'fulfilled') {
        setPartyOptions(clientsResult.value.map(client => ({
          id: client.id,
          label: client.city ? `${client.name} (${client.city})` : client.name,
          searchText: `${client.type} ${client.city}`
        })));
      }
      if (firmsResult.status === 'fulfilled') {
        setBillingFirmOptions(firmsResult.value.map(firm => ({
          id: firm.id,
          label: firm.city ? `${firm.name} (${firm.city})` : firm.name,
          searchText: `${firm.city} ${firm.address}`
        })));
      }
      if (commoditiesResult.status === 'fulfilled') {
        setCommodityOptions(commoditiesResult.value.map(commodity => ({
          id: commodity.id,
          label: commodity.type ? `${commodity.name} (${commodity.type})` : commodity.name,
          searchText: commodity.type
        })));
      }
      if (brokersResult.status === 'fulfilled') setBrokerOptions(brokersResult.value);
      if (transportersResult.status === 'fulfilled') {
        setTransporterOptions(transportersResult.value);
      }
    });

    return () => {
      isCurrent = false;
    };
  }, []);

  useEffect(() => {
    const timeout = window.setTimeout(() => setDebouncedSearchTerm(searchTerm.trim()), 300);
    return () => window.clearTimeout(timeout);
  }, [searchTerm]);

  useEffect(() => {
    let isCurrent = true;
    setSelectedTransportIds([]);
    setIsLoading(true);
    setLoadError('');
    transportsApi.listPaginated({
      direction: directionFilter,
      status: activeTab === 'ALL' ? undefined : activeTab.toLowerCase() as Lowercase<TransportStatus>,
      commodity: toNumericIds(commodityFilter),
      transporter: toTransporterIds(transporterFilter),
      billing_firm: toNumericIds(billingFirmFilter),
      from_party: toNumericIds(fromPartyFilter),
      to_party: toNumericIds(toPartyFilter),
      transport_type: canFilterTransportType && transportTypeFilter ? transportTypeFilter : null,
      broker: toBrokerIds(brokerFilter),
      loading_start_date: loadingDateFrom || undefined,
      loading_end_date: loadingDateTo || undefined,
      search: debouncedSearchTerm || undefined,
      page: currentPageNum,
      page_size: pageSize
    })
      .then(result => {
        if (isCurrent) setServerPage(result);
      })
      .catch((error: unknown) => {
        if (isCurrent) setLoadError(error instanceof Error ? error.message : 'Failed to load transports');
      })
      .finally(() => {
        if (isCurrent) setIsLoading(false);
      });

    return () => {
      isCurrent = false;
    };
  }, [
    activeTab,
    directionFilter,
    commodityFilter,
    transporterFilter,
    billingFirmFilter,
    fromPartyFilter,
    toPartyFilter,
    transportTypeFilter,
    canFilterTransportType,
    brokerFilter,
    loadingDateFrom,
    loadingDateTo,
    debouncedSearchTerm,
    currentPageNum,
    pageSize,
    reloadSequence
  ]);

  const openTransport = async (transportId: string, destination: 'transport-detail' | 'transport-form') => {
    try {
      await transportGet(transportId);
      navigate(destination, {
        transportId,
        ...(destination === 'transport-form' ? { returnTo: 'transport' } : {})
      });
    } catch (error: any) {
      showToast(error.message || 'Failed to load transport details', 'error');
    }
  };

  const openBulkTransport = async (bulkTransportId: string, destination: 'bulk-transport-detail' | 'bulk-transport') => {
    try {
      await transportsApi.getBulk(bulkTransportId, { clients, commodities, orders, transporters });
      navigate(destination, {
        bulkTransportId,
        returnTo: 'transport'
      });
    } catch (error: unknown) {
      showToast(error instanceof Error ? error.message : 'Failed to load bulk transport details', 'error');
    }
  };

  const totalPages = serverPage.totalPages || 1;
  const paginatedTransports = useMemo(() => {
    if (!sort) return serverPage.results;

    return sortOptionalStrings(serverPage.results, item => item[sort.field], sort.ascending);
  }, [serverPage.results, sort]);
  const selectedTransports = useMemo(
    () => paginatedTransports.filter(transport => selectedTransportIds.includes(transport.id)),
    [paginatedTransports, selectedTransportIds]
  );
  const selectedCommodityTotals = useMemo(() => {
    const totals = new Map<string, {
      key: string;
      commodityName: string;
      commodityType?: string;
      grossWeightQtl: number;
      bags: number;
    }>();

    selectedTransports.forEach(transport => {
      const commodityName = transport.commodityName || '-';
      const commodityType = transport.commodityType || undefined;
      const key = `${transport.commodityId || commodityName}\u0000${commodityType || ''}`;
      const total = totals.get(key) || {
        key,
        commodityName,
        commodityType,
        grossWeightQtl: 0,
        bags: 0
      };
      const grossWeight = Number(transport.grossWeight);
      const bags = Number(transport.bagNumbers);

      total.grossWeightQtl += quantityToQuintals(
        Number.isFinite(grossWeight) ? grossWeight : 0,
        transport.grossWeightUnit || 'quintal'
      );
      total.bags += Number.isFinite(bags) ? bags : 0;
      totals.set(key, total);
    });

    return Array.from(totals.values());
  }, [selectedTransports]);
  const allPageSelected = paginatedTransports.length > 0
    && paginatedTransports.every(transport => selectedTransportIds.includes(transport.id));

  useEffect(() => {
    if (selectAllCheckboxRef.current) {
      selectAllCheckboxRef.current.indeterminate = selectedTransports.length > 0 && !allPageSelected;
    }
  }, [allPageSelected, selectedTransports.length]);

  const toggleSort = (field: SortField) => {
    setSort(current => ({
      field,
      ascending: current?.field === field ? !current.ascending : true
    }));
  };

  const handleStatusChangeConfirm = async () => {
    if (!statusChangeTarget) return;
    const { transport, status } = statusChangeTarget;
    try {
      await transportsApi.updateStatus(transport.id, status);
      await refreshData();
      setReloadSequence(sequence => sequence + 1);
      setStatusChangeTarget(null);
      showToast(`Vehicle ${transport.vehicleNumber} status updated to ${status}`, 'success');
    } catch (error: any) {
      showToast(error.message || 'Failed to update transport status', 'error');
    }
  };

  const handleDeleteConfirm = async () => {
    if (!deleteTarget) return;
    try {
      await transportsApi.delete(deleteTarget.id);
      await refreshData();
      setReloadSequence(sequence => sequence + 1);
      setDeleteTarget(null);
      showToast(`Transport consignment ${deleteTarget.billNumber} deleted`, 'info');
    } catch (error: any) {
      showToast(error.message || 'Failed to delete transport', 'error');
    }
  };

  const handleDatePresetChange = (preset: DatePreset) => {
    setDatePreset(preset);
    setCurrentPageNum(1);

    if (preset === 'all' || preset === 'range') {
      setLoadingDateFrom('');
      setLoadingDateTo('');
      return;
    }

    const today = new Date();
    const fromDate = preset === 'month'
      ? new Date(today.getFullYear(), today.getMonth(), 1)
      : shiftDateByMonths(today, preset === 'three-months' ? -3 : -6);
    setLoadingDateFrom(toDateInputValue(fromDate));
    setLoadingDateTo(toDateInputValue(today));
  };

  return (
    <div className="flex h-full min-h-0 flex-col gap-4">
      {/* Top Header & Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-bold text-slate-900 tracking-tight"><Truck className="h-5 w-5 text-blue-600" />Transport Logistics</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Monitor truck consignments.
          </p>
          {/* <p className="text-xs text-slate-500 mt-0.5">Shortcut: N new transport</p> */}
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          <div className="inline-flex items-center gap-1 bg-slate-100 p-1 rounded-lg shrink-0" role="tablist" aria-label="Transport direction">
            {(['inward', 'outward'] as TransportDirection[]).map(direction => (
              <button
                key={direction}
                type="button"
                role="tab"
                aria-selected={directionFilter === direction}
                aria-keyshortcuts={direction === 'inward' ? 'I' : 'O'}
                onClick={() => { setDirectionFilter(direction); setCurrentPageNum(1); }}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                  directionFilter === direction
                    ? direction === 'inward'
                      ? 'bg-emerald-100 text-emerald-800 shadow-xs'
                      : 'bg-blue-100 text-blue-800 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {direction === 'inward' ? 'Inward' : 'Outward'}
              </button>
            ))}
          </div>
          <button
            type="button"
            aria-expanded={!filtersCollapsed}
            aria-controls="transport-filter-panel"
            aria-keyshortcuts="/"
            aria-label={filtersCollapsed ? 'Show transport filters' : 'Hide transport filters'}
            onClick={() => setFiltersCollapsed(collapsed => !collapsed)}
            className="inline-flex items-center gap-1.5 px-3 py-2 border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 rounded-lg text-xs font-semibold cursor-pointer"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            Filters
            <ChevronDown className={`w-3.5 h-3.5 transition-transform ${filtersCollapsed ? '' : 'rotate-180'}`} />
          </button>
          {/* {!isLabour && (
            <button
              type="button"
              onClick={() => navigate('bulk-transport-list')}
              className="inline-flex items-center gap-1.5 px-3 py-2 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 rounded-lg text-xs font-semibold shadow-2xs cursor-pointer"
            >
              <Layers className="w-3.5 h-3.5 text-blue-600" />
              Bulk Transport
            </button>
          )} */}
          <button
            type="button"
            aria-keyshortcuts="N"
            aria-label="New transport"
            onClick={() => navigate('transport-form', { returnTo: 'transport' })}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-semibold shadow-xs cursor-pointer"
          >
            <span className="hidden items-center gap-1.5 sm:inline-flex">
              <Plus className="w-3.5 h-3.5" />
              New Transport
            </span>
            <span className="inline-flex items-center gap-1.5 sm:hidden">
              <Plus className="w-3.5 h-3.5" />
              New
              <Truck className="w-3.5 h-3.5" />
            </span>
          </button>
        </div>
      </div>

      <div id="transport-filter-panel" className={`space-y-4 ${filtersCollapsed ? 'hidden' : ''}`}>
      {/* Filter and Search Bar */}
      <div className="bg-white p-3 rounded-xl border border-slate-200 shadow-2xs space-y-2.5">
        <p className="text-xs text-slate-500">Filters: Up/Down to navigate, Tab to toggle, Enter for next filter, Shift+Tab to go back.</p>
        <div className="grid grid-cols-1 gap-2.5">
          <div className="relative col-span-full row-start-1 min-w-0">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              id="transport-search"
              type="text"
              value={searchTerm}
              onChange={(e) => { setSearchTerm(e.target.value); setCurrentPageNum(1); }}
              placeholder="Search transports by vehicle #, bill # or order #"
              className="w-full pl-9 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 text-slate-900"
            />
          </div>

          <div className="flex min-w-0 flex-wrap items-center gap-2 col-span-full row-start-2">
            <MultiSearchableSelect
              id="transport-to-party-filter"
              selectedIds={toPartyFilter}
              options={partyOptions}
              placeholder="All To Parties"
              keyboardNavigation
              nextFocusId="transport-from-party-filter"
              onChange={values => { setToPartyFilter(values); setCurrentPageNum(1); }}
            />
            <MultiSearchableSelect
              id="transport-from-party-filter"
              selectedIds={fromPartyFilter}
              options={partyOptions}
              placeholder="All From Parties"
              keyboardNavigation
              nextFocusId={canFilterTransportType ? 'transport-type-filter' : 'transport-commodity-filter'}
              onChange={values => { setFromPartyFilter(values); setCurrentPageNum(1); }}
            />
            {canFilterTransportType && (
              <select
                id="transport-type-filter"
                aria-label="Transport Type"
                value={transportTypeFilter}
                onChange={event => {
                  const value = event.currentTarget.value;
                  setTransportTypeFilter(
                    value === 'normal' || value === 'delivery' || value === 'finance' ? value : ''
                  );
                  setCurrentPageNum(1);
                }}
                onKeyDown={event => {
                  if (event.key === 'Enter') {
                    document.getElementById('transport-commodity-filter')?.focus();
                  }
                }}
                className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                <option value="">All Transport Types</option>
                <option value="normal">Normal</option>
                <option value="delivery">Delivery</option>
                <option value="finance">Finance</option>
              </select>
            )}
            <MultiSearchableSelect
              id="transport-commodity-filter"
              selectedIds={commodityFilter}
              options={commodityOptions}
              placeholder="All Commodities"
              keyboardNavigation
              nextFocusId="transport-transporter-filter"
              onChange={values => { setCommodityFilter(values); setCurrentPageNum(1); }}
            />
            <MultiSearchableSelect
              id="transport-transporter-filter"
              selectedIds={transporterFilter}
              options={[
                { id: DIRECT_TRANSPORT_FILTER_ID, label: 'Direct Transport' },
                ...transporterOptions.map(transporter => ({
                  id: transporter.id,
                  label: transporter.city ? `${transporter.name} (${transporter.city})` : transporter.name,
                  searchText: transporter.city
                }))
              ]}
              placeholder="All Transporters"
              keyboardNavigation
              nextFocusId="transport-billing-firm-filter"
              onChange={values => { setTransporterFilter(values); setCurrentPageNum(1); }}
            />
            <MultiSearchableSelect
              id="transport-billing-firm-filter"
              selectedIds={billingFirmFilter}
              options={billingFirmOptions}
              placeholder="All Billing Firms"
              keyboardNavigation
              nextFocusId="transport-broker-filter"
              onChange={values => { setBillingFirmFilter(values); setCurrentPageNum(1); }}
            />
            <MultiSearchableSelect
              id="transport-broker-filter"
              selectedIds={brokerFilter}
              options={[
                { id: DIRECT_DEAL_FILTER_ID, label: 'Direct Deal' },
                ...brokerOptions.map(broker => ({
                  id: broker.id,
                  label: broker.city ? `${broker.name} (${broker.city})` : broker.name,
                  searchText: broker.city
                }))
              ]}
              placeholder="All Brokers"
              keyboardNavigation
              nextFocusId="transport-loading-date-all"
              onChange={values => { setBrokerFilter(values); setCurrentPageNum(1); }}
            />
            {(activeTab !== 'PENDING' || directionFilter !== 'outward' || searchTerm || commodityFilter.length > 0 || transporterFilter.length > 0 || billingFirmFilter.length > 0 || fromPartyFilter.length > 0 || toPartyFilter.length > 0 || transportTypeFilter || brokerFilter.length > 0 || datePreset !== 'all' || loadingDateFrom || loadingDateTo) && (
              <button
                type="button"
                onClick={handleResetFilters}
                aria-keyshortcuts="X"
                title="Clear all filters (X)"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-lg"
              >
                <FilterX className="w-3.5 h-3.5" />
                Clear filters
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 border-y border-slate-100 py-2 col-span-full row-start-3" aria-label="Loading date filter">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600">
              <Calendar className="h-3.5 w-3.5" />
              Loading date
            </span>
            <div className="inline-flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1" role="tablist" aria-label="Loading date range">
              {([
                ['all', 'All time'],
                ['month', 'This month'],
                ['three-months', '3 months'],
                ['six-months', '6 months'],
                ['range', 'Date range']
              ] as [DatePreset, string][]).map(([preset, label]) => (
                <button
                  key={preset}
                  id={preset === 'all' ? 'transport-loading-date-all' : undefined}
                  type="button"
                  role="tab"
                  aria-selected={datePreset === preset}
                  onClick={() => handleDatePresetChange(preset)}
                  className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors ${
                    datePreset === preset ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            {datePreset === 'range' && (
              <>
                <input
                  type="date"
                  aria-label="Loading date from"
                  value={loadingDateFrom}
                  onChange={event => { setLoadingDateFrom(event.target.value); setCurrentPageNum(1); }}
                  className="w-36 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
                <span className="text-xs text-slate-400">to</span>
                <input
                  type="date"
                  aria-label="Loading date to"
                  value={loadingDateTo}
                  onChange={event => { setLoadingDateTo(event.target.value); setCurrentPageNum(1); }}
                  className="w-36 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </>
            )}
          </div>
        </div>
      </div>
      </div>

      {/* Status Color Legend */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs">
        <div className="flex flex-wrap items-center gap-2">
          {/* <span className="font-semibold text-slate-700">Status Color Legend:</span> */}
          <span className="text-[11px] text-slate-400">Rows are color-coded by shipment lifecycle</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => { setActiveTab('ALL'); setCurrentPageNum(1); }}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-semibold transition-all cursor-pointer ${
              activeTab === 'ALL'
                ? 'bg-white text-slate-900 border-slate-400 ring-2 ring-slate-400/30'
                : 'bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200/60'
            }`}
            aria-pressed={activeTab === 'ALL'}
          >
            All
          </button>
          <button
            type="button"
            onClick={() => { setActiveTab('DRAFT'); setCurrentPageNum(1); }}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-semibold transition-all cursor-pointer ${
              activeTab === 'DRAFT'
                ? 'bg-slate-200 text-slate-900 border-slate-400 ring-2 ring-slate-400/30'
                : 'bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200/60'
            }`}
            title="Filter by Draft"
          >
            <span className="w-2.5 h-2.5 rounded-full bg-slate-400 border border-slate-500"></span>
            <span>Draft</span>
          </button>

          <button
            type="button"
            onClick={() => { setActiveTab('PENDING'); setCurrentPageNum(1); }}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-semibold transition-all cursor-pointer ${
              activeTab === 'PENDING'
                ? 'bg-amber-100 text-amber-900 border-amber-300 ring-2 ring-amber-400/30'
                : 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100/60'
            }`}
            title="Filter by Pending"
          >
            <span className="w-2.5 h-2.5 rounded-full bg-amber-500 border border-amber-600"></span>
            <span>Pending</span>
          </button>

          <button
            type="button"
            onClick={() => { setActiveTab('DELIVERY'); setCurrentPageNum(1); }}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-semibold transition-all cursor-pointer ${
              activeTab === 'DELIVERY'
                ? 'bg-blue-100 text-blue-900 border-blue-300 ring-2 ring-blue-400/30'
                : 'bg-blue-50 text-blue-800 border-blue-200 hover:bg-blue-100/60'
            }`}
            title="Filter by Delivery"
          >
            <span className="w-2.5 h-2.5 rounded-full bg-blue-500 border border-blue-600"></span>
            <span>Delivery</span>
          </button>

          <button
            type="button"
            onClick={() => { setActiveTab('FINANCE'); setCurrentPageNum(1); }}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-semibold transition-all cursor-pointer ${
              activeTab === 'FINANCE'
                ? 'bg-purple-100 text-purple-900 border-purple-300 ring-2 ring-purple-400/30'
                : 'bg-purple-50 text-purple-800 border-purple-200 hover:bg-purple-100/60'
            }`}
            title="Filter by Finance"
          >
            <span className="w-2.5 h-2.5 rounded-full bg-purple-500 border border-purple-600"></span>
            <span>Finance</span>
          </button>

          <button
            type="button"
            onClick={() => { setActiveTab('PAID'); setCurrentPageNum(1); }}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-semibold transition-all cursor-pointer ${
              activeTab === 'PAID'
                ? 'bg-emerald-100 text-emerald-900 border-emerald-300 ring-2 ring-emerald-400/30'
                : 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100/60'
            }`}
            title="Filter by Paid"
          >
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 border border-emerald-600"></span>
            <span>Paid</span>
          </button>
          <button
            type="button"
            onClick={() => { setActiveTab('REJECTED'); setCurrentPageNum(1); }}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-semibold transition-all cursor-pointer ${
              activeTab === 'REJECTED'
                ? 'bg-red-100 text-red-900 border-red-300 ring-2 ring-red-400/30'
                : 'bg-red-50 text-red-800 border-red-200 hover:bg-red-100/60'
            }`}
            title="Filter by Rejected"
          >
            <span className="w-2.5 h-2.5 rounded-full bg-red-500 border border-red-600"></span>
            <span>Rejected</span>
          </button>
        </div>
      </div>

      {/* Transport Table */}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col bg-white rounded-xl border border-slate-200 shadow-2xs overflow-visible">
        {selectedTransports.length > 0 && (
          <div className="shrink-0 border-b border-blue-100 bg-blue-50/70 px-2 py-1.5 sm:px-3 sm:py-2">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0 truncate text-[11px] font-semibold text-slate-800">
                Selected totals <span className="font-normal text-slate-500">· {selectedTransports.length} {selectedTransports.length === 1 ? 'row' : 'rows'}</span>
              </div>
              <button
                type="button"
                onClick={() => setSelectedTransportIds([])}
                className="shrink-0 text-[11px] font-semibold text-blue-700 hover:text-blue-900"
              >
                Clear selection
              </button>
            </div>
            <div className="mt-1 flex min-w-0 gap-1.5 overflow-x-auto whitespace-nowrap pb-0.5">
              {selectedCommodityTotals.map(total => (
                <div
                  key={total.key}
                  className="shrink-0 rounded border border-blue-100 bg-white px-2 py-1 text-[11px] leading-4"
                >
                  <span className="font-semibold text-slate-800">
                    {total.commodityName}{total.commodityType ? ` (${total.commodityType})` : ''}
                  </span>
                  <span className="ml-1.5 tabular-nums text-slate-600">
                    {total.grossWeightQtl.toLocaleString('en-IN', { maximumFractionDigits: 2 })} Qtl
                    <span className="mx-1 text-slate-300">·</span>
                    {total.bags.toLocaleString('en-IN', { maximumFractionDigits: 2 })} bags
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
        <div ref={actionMenuScrollRef} className="min-h-0 min-w-0 flex-1 overflow-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold uppercase tracking-wider">
              <tr>
                <th aria-hidden="true" className="sticky left-0 top-0 z-30 w-[4px] min-w-[4px] max-w-[4px] bg-slate-50 p-0" />
                <th className="sticky top-0 z-10 bg-slate-50 px-3 py-3">
                  <input
                    ref={selectAllCheckboxRef}
                    type="checkbox"
                    checked={allPageSelected}
                    disabled={isLoading || paginatedTransports.length === 0}
                    onChange={event => {
                      setSelectedTransportIds(event.target.checked ? paginatedTransports.map(transport => transport.id) : []);
                    }}
                    aria-label="Select all transports on this page"
                    title="Select all transports on this page"
                    className="h-4 w-4 cursor-pointer rounded border-slate-300 accent-blue-600 disabled:cursor-not-allowed"
                  />
                </th>
                <th
                  aria-sort={sort?.field === 'loadingDate' ? (sort.ascending ? 'ascending' : 'descending') : undefined}
                  className="sticky top-0 z-10 bg-slate-50 px-4 py-3"
                >
                  <button type="button" onClick={() => toggleSort('loadingDate')} className="flex items-center gap-1 cursor-pointer hover:text-slate-900">
                    LOAD DATE <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th
                  aria-sort={sort?.field === 'billNumber' ? (sort.ascending ? 'ascending' : 'descending') : undefined}
                  className="sticky top-0 z-10 bg-slate-50 px-4 py-3"
                >
                  <button type="button" onClick={() => toggleSort('billNumber')} className="flex items-center gap-1 cursor-pointer hover:text-slate-900">
                    BILL<ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="sticky top-0 z-10 bg-slate-50 w-[140px] max-w-[140px] px-4 py-3">VEHICLE</th>
                <th className="sticky top-0 z-10 bg-slate-50 px-4 py-3">COMMODITY</th>
                <th className="sticky top-0 z-10 min-w-[220px] bg-slate-50 px-4 py-3">ROUTE (TO / FROM)</th>
                <th className="sticky top-0 z-10 bg-slate-50 px-4 py-3 text-right">GROSS WEIGHT</th>
                <th className="sticky top-0 z-10 bg-slate-50 px-4 py-3 text-right">BHARTI (KG)</th>
                <th className="sticky top-0 z-10 bg-slate-50 px-4 py-3 text-right">RECEIVED WEIGHT</th>
                <th
                  aria-sort={sort?.field === 'unloadDate' ? (sort.ascending ? 'ascending' : 'descending') : undefined}
                  className="sticky top-0 z-10 bg-slate-50 px-4 py-3"
                >
                  <button type="button" onClick={() => toggleSort('unloadDate')} className="flex items-center gap-1 cursor-pointer hover:text-slate-900">
                    UNLOAD DATE <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="sticky top-0 z-10 bg-slate-50 px-4 py-3">GATE PASS</th>
                {/* <th className="sticky top-0 z-10 bg-slate-50 px-4 py-3">Status</th> */}
                <th className="sticky top-0 z-10 bg-slate-50 px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {isLoading ? (
                <tr>
                  <td colSpan={13} className="py-12 text-center text-slate-500">Loading transports...</td>
                </tr>
              ) : loadError ? (
                <tr>
                  <td colSpan={13} className="py-12 text-center">
                    <p className="text-red-600 font-medium">{loadError}</p>
                    <button
                      type="button"
                      onClick={() => setReloadSequence(sequence => sequence + 1)}
                      className="mt-3 px-3 py-1.5 border border-slate-200 rounded-lg text-xs font-semibold hover:bg-slate-50"
                    >
                      Retry
                    </button>
                  </td>
                </tr>
              ) : paginatedTransports.length === 0 ? (
                <tr>
                  <td colSpan={13} className="py-12 text-center">
                    <p className="text-slate-500 font-medium">No transport entries found matching criteria</p>
                    <button
                      type="button"
                      onClick={() => navigate('transport-form', { returnTo: 'transport' })}
                      className="mt-3 inline-flex items-center gap-1 px-3 py-1.5 bg-slate-900 text-white text-xs font-semibold rounded-lg cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Create New Transport
                    </button>
                  </td>
                </tr>
              ) : (
                paginatedTransports.map((t) => {
                  const commodityName = t.commodityName || '-';
                  const transp = t.transporterId
                    ? t.transporterName || '-'
                    : 'Direct Transport';
                  const billingFirm = t.billingFirmName || '-';
                  const fromClient = t.bulkTransport
                    ? `${t.fromClientCount ?? 0} Locations`
                    : t.fromClientName || '-';
                  const toClient = t.toClientName || '-';
                  const statusBadge = getTransportStatusBadge(t.status);
                  const canChangeStatus = (t.status !== 'PAID' || isOwner)
                    && (!isLabour || t.status === 'PENDING' || t.status === 'DELIVERY');
                  const statusActionStatus: TransportStatus = t.status === 'PENDING'
                    ? t.transportType === 'Delivery'
                      ? 'DELIVERY'
                      : t.transportType === 'Finance'
                      ? 'FINANCE'
                      : 'PAID'
                    : 'PENDING';
                  const statusActionLabel = t.status !== 'PENDING'
                    ? 'Move to PENDING'
                    : statusActionStatus === 'DELIVERY'
                    ? 'Mark as DELIVERY'
                    : statusActionStatus === 'FINANCE'
                    ? 'Mark as FINANCE'
                    : 'Mark as PAID';
                  const grossWeightKg = t.grossWeightUnit === 'mt'
                    ? t.grossWeight * 1000
                    : t.grossWeightUnit === 'quintal'
                    ? t.grossWeight * 100
                    : t.grossWeight;
                  const bagTareKg = ((t.bagNumbers || 0) * (t.bagWeight || 0)) / 1000;
                  const bhartiKg = t.bagNumbers
                    ? (grossWeightKg - bagTareKg) / t.bagNumbers
                    : null;
                  const receivedWeight = Number(t.receivedWeight) || 0;
                  const hasReceivedWeight = receivedWeight > 0;
                  const receivedWeightDiffQtl = quantityToQuintals(
                    receivedWeight - (Number(t.grossWeight) || 0),
                    t.grossWeightUnit
                  );
                  const roundedReceivedWeightDiffQtl = Number(receivedWeightDiffQtl.toFixed(2));

                  // Color row background and pinned status stripe.
                  const rowBgClass =
                    t.status === 'DRAFT'
                      ? 'bg-slate-50/70 hover:bg-slate-100/70'
                      : t.status === 'PENDING'
                      ? 'bg-amber-50/50 hover:bg-amber-100/60'
                      : t.status === 'DELIVERY'
                      ? 'bg-blue-50/50 hover:bg-blue-100/60'
                      : t.status === 'FINANCE'
                      ? 'bg-purple-50/50 hover:bg-purple-100/60'
                      : t.status === 'REJECTED'
                      ? 'bg-red-50/50 hover:bg-red-100/60'
                      : 'bg-emerald-50/50 hover:bg-emerald-100/60';
                  const rowStatusStripeClass =
                    t.status === 'DRAFT'
                      ? 'bg-slate-400'
                      : t.status === 'PENDING'
                      ? 'bg-amber-500'
                      : t.status === 'DELIVERY'
                      ? 'bg-blue-500'
                      : t.status === 'FINANCE'
                      ? 'bg-purple-500'
                      : t.status === 'REJECTED'
                      ? 'bg-red-500'
                      : 'bg-emerald-500';

                  return (
                    <tr
                      key={t.id}
                      onClick={(event) => {
                        if ((event.target as HTMLElement).closest('button, a, input, select')) return;
                        void (t.bulkTransport
                          ? openBulkTransport(t.id, 'bulk-transport')
                          : openTransport(t.id, 'transport-form'));
                      }}
                      className={`${rowBgClass} transition-colors cursor-pointer`}
                    >
                      <td
                        aria-hidden="true"
                        className={`sticky left-0 z-20 w-[4px] min-w-[4px] max-w-[4px] p-0 ${rowStatusStripeClass}`}
                      />
                      <td className="px-3 py-3">
                        <input
                          type="checkbox"
                          checked={selectedTransportIds.includes(t.id)}
                          onChange={event => {
                            setSelectedTransportIds(current => event.target.checked
                              ? [...current, t.id]
                              : current.filter(id => id !== t.id));
                          }}
                          aria-label={`Select transport ${t.billNumber}`}
                          className="h-4 w-4 cursor-pointer rounded border-slate-300 accent-blue-600"
                        />
                      </td>
                      {/* Loading Date */}
                      <td className="px-4 py-3 text-slate-600 tabular-nums whitespace-nowrap">
                        {formatTransportListDate(t.loadingDate)}
                      </td>

                      {/* Bill Number */}
                      <td className="px-4 py-3 font-mono font-medium text-slate-900">
                        <div className="flex items-center gap-2">
                          {t.transportType && t.transportType !== 'Normal' && (
                            <span className={`inline-flex shrink-0 items-center rounded-full border px-1.5 py-0.5 font-sans text-[9px] font-bold tracking-wide ${
                              t.transportType === 'Finance'
                                ? 'border-purple-200 bg-purple-50 text-purple-800'
                                : 'border-blue-200 bg-blue-50 text-blue-800'
                            }`}>
                              {t.transportType === 'Finance' ? 'FIN' : 'DEL'}
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() => void (t.bulkTransport
                              ? openBulkTransport(t.id, 'bulk-transport-detail')
                              : openTransport(t.id, 'transport-detail'))}
                            className="text-left font-bold text-slate-900 cursor-pointer hover:text-blue-600 focus-visible:text-blue-600 focus-visible:outline-none"
                          >
                            <span
                              title={`${t.direction ? `${t.direction[0].toUpperCase()}${t.direction.slice(1)}` : 'Unknown'} transport bill`}
                              className="text-xs font-bold"
                            >
                              {t.billNumber}
                            </span>
                          </button>
                          {t.bulkTransport && (
                            <span className="inline-flex items-center gap-1 rounded-full border border-teal-200 bg-teal-50 px-1.5 py-0.5 font-sans text-[9px] font-semibold tracking-wide text-teal-800">
                              <Layers className="h-2.5 w-2.5" aria-hidden="true" />
                              Bulk
                            </span>
                          )}
                          {t.orderless && (
                            <span className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-1.5 py-0.5 font-sans text-[9px] font-semibold tracking-wide text-amber-800">
                              Orderless
                            </span>
                          )}
                        </div>
                        <div className="mt-1 flex items-center gap-1 truncate text-[10px] font-sans font-semibold text-violet-700" title={`Billing firm: ${billingFirm}`}>
                          <Building2 className="h-3 w-3 shrink-0" />
                          <span className="truncate">{billingFirm}</span>
                        </div>
                      </td>

                      {/* Vehicle Number */}
                      <td className="w-[140px] max-w-[140px] px-4 py-3 font-mono font-bold text-slate-900">
                        {t.bulkTransport ? `${t.vehicleCount ?? 0} Vehicles` : t.vehicleNumber}
                        <div className="text-[10px] font-sans font-normal text-slate-500 whitespace-normal break-words" title={transp}>
                          {transp}
                        </div>
                        {/* <div className={`text-[10px] font-sans font-semibold ${statusBadge.text}`}>
                          {statusBadge.label}
                        </div> */}
                      </td>

                      {/* Commodity */}
                      <td className="px-4 py-3 text-slate-800 font-medium">
                        {commodityName}
                        {t.commodityType && <span className="text-slate-500 font-normal"> ({t.commodityType})</span>}
                      </td>

                      {/* Route */}
                      <td className="px-4 py-3 max-w-[220px]">
                        <TransportRoute
                          transport={t}
                          fromClient={fromClient}
                          toClient={toClient}
                          onSelect={(id, name) => setRouteClient({ id, name })}
                        />
                      </td>

                      {/* Gross Weight */}
                      <td className="px-4 py-3 text-right font-semibold text-slate-900 tabular-nums">
                        {formatQuantityWithUnit(t.grossWeight, t.grossWeightUnit)}
                        {t.bagNumbers && (
                          <span className="block text-[10px] font-normal text-slate-400">
                            {t.bagNumbers} bags
                          </span>
                        )}
                      </td>

                      {/* Bharti */}
                      <td className="px-4 py-3 text-right tabular-nums text-slate-700">
                        {bhartiKg !== null && Number.isFinite(bhartiKg)
                          ? bhartiKg.toLocaleString('en-IN', { maximumFractionDigits: 2 })
                          : '-'}
                      </td>

                      {/* Received Weight */}
                      <td className="px-4 py-3 text-right tabular-nums text-slate-700">
                        {hasReceivedWeight ? formatQuantityWithUnit(receivedWeight, t.grossWeightUnit) : '-'}
                        {hasReceivedWeight && (
                          <div className={`mt-1 whitespace-nowrap text-[10px] ${receivedWeightDiffQtl >= 0 ? 'text-emerald-700' : 'text-red-600'}`}>
                            Diff: {roundedReceivedWeightDiffQtl > 0 ? '+' : ''}{roundedReceivedWeightDiffQtl === 0 ? '0' : roundedReceivedWeightDiffQtl.toFixed(2)} Qtl
                          </div>
                        )}
                      </td>

                      {/* Unload Date */}
                      <td className="px-4 py-3 text-slate-600 tabular-nums whitespace-nowrap">
                        {formatTransportListDate(t.unloadDate)}
                      </td>

                      {/* Gate Pass */}
                      <td className="px-4 py-3 whitespace-nowrap">
                        {t.bulkTransport ? (
                          <span className="text-slate-400">—</span>
                        ) : (
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              title="Print gate pass"
                              aria-label={`Print gate pass for ${t.billNumber}`}
                              onClick={() => setGatePassTransport(t)}
                              className="rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                            >
                              <Printer className="h-4 w-4" aria-hidden="true" />
                            </button>
                            <GatePassStatusBadge anugya={t.anugya} gatepass={t.gatepass} />
                          </div>
                        )}
                      </td>

                      {/* Status TODO */}
                      {/* <td className="px-4 py-3 whitespace-nowrap">
                        <span className={`inline-flex rounded-full border px-2 py-1 text-[10px] font-semibold ${statusBadge.bg} ${statusBadge.text} ${statusBadge.border}`}>
                          {statusBadge.label}
                        </span>
                      </td> */}

                      {/* Actions: Vertical Three Dots with Dropdown */}
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="relative inline-block text-left">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              if (openActionMenuId === t.id) {
                                setOpenActionMenuId(null);
                              } else {
                                actionMenuTriggerRef.current = e.currentTarget;
                                setActionMenuOpensUp(false);
                                setActionMenuMaxHeight(undefined);
                                setOpenActionMenuId(t.id);
                              }
                            }}
                            className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-white/80 rounded-lg border border-slate-200/60 shadow-2xs transition-colors cursor-pointer"
                            title="Transport Options"
                            aria-label="Transport Options"
                          >
                            <MoreVertical className="w-4 h-4" />
                          </button>

                          {openActionMenuId === t.id && (
                            <>
                              <div
                                className="fixed inset-0 z-20 cursor-default"
                                onClick={(event) => {
                                  event.stopPropagation();
                                  setOpenActionMenuId(null);
                                }}
                              />
                              <div
                                ref={actionMenuRef}
                                style={actionMenuMaxHeight === undefined ? undefined : { maxHeight: actionMenuMaxHeight }}
                                className={`absolute right-0 ${actionMenuOpensUp ? 'bottom-full mb-1' : 'top-full mt-1'} w-52 overflow-y-auto bg-white rounded-xl shadow-xl border border-slate-200 py-1.5 z-30 animate-in fade-in zoom-in-95 duration-100 text-left`}
                              >
                                <button
                                  type="button"
                                  onClick={() => {
                                    setOpenActionMenuId(null);
                                    void (t.bulkTransport
                                      ? openBulkTransport(t.id, 'bulk-transport-detail')
                                      : openTransport(t.id, 'transport-detail'));
                                  }}
                                  className="w-full flex items-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 hover:text-blue-600 cursor-pointer"
                                >
                                  <Eye className="w-3.5 h-3.5 text-slate-400" />
                                  <span>View Consignment</span>
                                </button>

                                {!t.bulkTransport && canChangeStatus && statusActionStatus !== t.status && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setOpenActionMenuId(null);
                                      setStatusChangeTarget({ transport: t, status: statusActionStatus });
                                    }}
                                    className={`w-full flex items-center gap-2 px-3 py-2 text-xs font-medium cursor-pointer ${
                                      statusActionStatus === 'PENDING'
                                        ? 'text-amber-700 hover:bg-amber-50'
                                        : 'text-emerald-700 hover:bg-emerald-50'
                                    }`}
                                  >
                                    <CheckCircle className={`w-3.5 h-3.5 ${
                                      statusActionStatus === 'PENDING' ? 'text-amber-600' : 'text-emerald-600'
                                    }`} />
                                    <span>{statusActionLabel}</span>
                                  </button>
                                )}

                                {!t.bulkTransport && canChangeStatus && t.status !== 'REJECTED' && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setOpenActionMenuId(null);
                                      setStatusChangeTarget({ transport: t, status: 'REJECTED' });
                                    }}
                                    className="w-full flex items-center gap-2 px-3 py-2 text-xs font-medium text-red-700 hover:bg-red-50 cursor-pointer"
                                  >
                                    <XCircle className="w-3.5 h-3.5 text-red-600" />
                                    <span>Mark as REJECTED</span>
                                  </button>
                                )}

                                {(!isPaidTab || isOwner) && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setOpenActionMenuId(null);
                                      void (t.bulkTransport
                                        ? openBulkTransport(t.id, 'bulk-transport')
                                        : openTransport(t.id, 'transport-form'));
                                    }}
                                    className="w-full flex items-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 hover:text-slate-900 cursor-pointer"
                                  >
                                    <Edit2 className="w-3.5 h-3.5 text-slate-400" />
                                    <span>Edit Consignment</span>
                                  </button>
                                )}

                                {isOwner && !t.bulkTransport && (
                                  <>
                                    <div className="my-1 border-t border-slate-100" />
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setOpenActionMenuId(null);
                                        setDeleteTarget(t);
                                      }}
                                      className="w-full flex items-center gap-2 px-3 py-2 text-xs font-medium text-red-600 hover:bg-red-50 cursor-pointer"
                                    >
                                      <Trash2 className="w-3.5 h-3.5 text-red-500" />
                                      <span>Delete Transport</span>
                                    </button>
                                  </>
                                )}
                              </div>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Footer */}
        {(serverPage.total > 0 || totalPages > 1) && (
          <div className="shrink-0 px-4 py-2.5 bg-slate-50 border-t border-slate-200 flex items-center justify-between text-xs text-slate-600">
            <span>
              {serverPage.total === 0 ? 0 : (currentPageNum - 1) * pageSize + 1} to {Math.min(currentPageNum * pageSize, serverPage.total)} of {serverPage.total} transports
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={currentPageNum === 1}
                onClick={() => setCurrentPageNum(p => p - 1)}
                className="px-2.5 py-1 border border-slate-200 rounded bg-white disabled:opacity-40"
              >
                Prev
              </button>
              <span className="px-2 font-medium">{currentPageNum} / {totalPages}</span>
              <button
                type="button"
                disabled={currentPageNum === totalPages}
                onClick={() => setCurrentPageNum(p => p + 1)}
                className="px-2.5 py-1 border border-slate-200 rounded bg-white disabled:opacity-40"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Confirmation Modals */}
      {routeClient && (
        <RouteClientDetails
          id={routeClient.id}
          name={routeClient.name}
          onClose={() => setRouteClient(null)}
          showToast={showToast}
        />
      )}
      {gatePassTransport && !gatePassTransport.bulkTransport && (
        <TransportGatePassPreview
          transport={gatePassTransport}
          currentUser={currentUser}
          onClose={() => setGatePassTransport(null)}
        />
      )}

      <ConfirmationModal
        isOpen={!!statusChangeTarget}
        title="Update Transport Status"
        message={`Change vehicle consignment ${statusChangeTarget?.transport.vehicleNumber} (${statusChangeTarget?.transport.billNumber}) from ${statusChangeTarget?.transport.status} to "${statusChangeTarget?.status}"?`}
        confirmLabel="Confirm Status"
        variant="primary"
        onConfirm={handleStatusChangeConfirm}
        onCancel={() => setStatusChangeTarget(null)}
      />

      <ConfirmationModal
        isOpen={!!deleteTarget}
        title="Delete Transport Consignment"
        message={`Are you sure you want to remove consignment ${deleteTarget?.billNumber} (${deleteTarget?.vehicleNumber})? This will deduct the allocated quantities from its associated orders.`}
        confirmLabel="Yes, Delete"
        variant="danger"
        onConfirm={handleDeleteConfirm}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};
