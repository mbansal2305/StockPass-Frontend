import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { zipSync } from 'fflate';
import { TransportPaymentsFilterState, useApp } from '../../context/AppContext';
import { Broker, Transport, TransportStatus, TransportTypeFilter, Transporter } from '../../types';
import { PaginatedTransportsResult, TransportClientOption, transportsApi } from '../../api';
import { masterApi } from '../../api/master';
import { ConfirmationModal } from '../common/ConfirmationModal';
import { formatCurrency, formatDate, formatQuantityWithUnit } from '../../utils/formatters';
import { DecimalInput } from '../common/DecimalInput';
import { DateInput } from '../common/DateInput';
import { parseDateInputValue } from '../../utils/dateInput';
import { shouldIgnoreShortcut } from '../common/keyboardShortcuts';
import { ArrowUpRight, Building2, Calendar, Check, CheckCheck, ChevronDown, Edit2, FileImage, FileSpreadsheet, FilterX, Printer, RefreshCw, Search, SlidersHorizontal, Wallet, X } from 'lucide-react';
import { TransportPaymentBill } from './TransportPaymentBill';
import { MultiSearchableSelect, SearchableOption } from '../common/SearchableSelect';
import { downloadPaymentImage, effectivePaymentAmounts, ExportPaymentDraft, PaymentDraft, paymentTotals, quantityToQuintals, unitName } from './transportPaymentImage';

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

interface SubmittedPaymentRow {
  draft: PaymentDraft;
  exportPaymentDraft: ExportPaymentDraft;
  exportLocked: boolean;
}

const paymentDraftsEqual = (left: PaymentDraft, right: PaymentDraft): boolean =>
  left.status === right.status
  && left.receivedWeight === right.receivedWeight
  && left.unloadDate === right.unloadDate
  && left.rent === right.rent
  && left.rentType === right.rentType
  && left.advanceByClient === right.advanceByClient
  && left.advanceByFirm === right.advanceByFirm
  && left.shortageAmount === right.shortageAmount
  && left.extraAmount === right.extraAmount
  && left.finalPaid === right.finalPaid
  && left.notes === right.notes;

const exportPaymentDraftsEqual = (left: ExportPaymentDraft, right: ExportPaymentDraft): boolean =>
  left.amount === right.amount && left.mode === right.mode;

const draftFromTransport = (transport: Transport): PaymentDraft => ({
  status: transport.status,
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
});

const formatExportDate = (date: Date): string =>
  `${String(date.getDate()).padStart(2, '0')}/${String(date.getMonth() + 1).padStart(2, '0')}/${date.getFullYear()}`;

export const createPaymentExcelRow = (
  transport: Transport, exportAmount: number, fallbackCommodityName: string | undefined, date: Date
): (string | number)[] => {
  const commodityName = transport.commodityName?.trim() || fallbackCommodityName?.trim();
  if (!commodityName) throw new Error(`Missing commodity for transport bill ${transport.billNumber}.`);
  const referenceNumber = `${Array.from(commodityName)[0]}_B${transport.billNumber}${transport.vehicleNumber}`.toUpperCase();
  const bank = transport.transporterBank;
  const row: (string | number)[] = Array(28).fill('');
  row[0] = String(bank?.transactionType || '').toUpperCase();
  row[2] = String(bank?.accountNumber || '').toUpperCase();
  row[3] = exportAmount;
  row[4] = String(bank?.accountName || '').toUpperCase();
  row[12] = referenceNumber;
  row[13] = referenceNumber;
  row[22] = formatExportDate(date);
  row[24] = String(bank?.ifscCode || '').toUpperCase();
  row[25] = String(bank?.bank || '').toUpperCase();
  row[26] = String(bank?.branch || '').toUpperCase();
  row[27] = String(bank?.email || '').toLowerCase();
  return row;
};

const createSheetName = (name: string, existingNames: Set<string>): string => {
  const baseName = name.replace(/[\\/?*:[\]\x00-\x1f]/g, ' ').trim().replace(/^'+|'+$/g, '').slice(0, 31) || 'Billing Firm';
  let sheetName = baseName;
  let suffix = 2;
  while (existingNames.has(sheetName.toLowerCase())) {
    const suffixText = ` (${suffix})`;
    sheetName = `${baseName.slice(0, 31 - suffixText.length)}${suffixText}`;
    suffix += 1;
  }
  existingNames.add(sheetName.toLowerCase());
  return sheetName;
};

const xmlEscape = (value: string): string => value
  .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&apos;');

const excelColumnName = (columnIndex: number): string => {
  let index = columnIndex + 1;
  let name = '';
  while (index > 0) {
    const remainder = (index - 1) % 26;
    name = String.fromCharCode(65 + remainder) + name;
    index = Math.floor((index - 1) / 26);
  }
  return name;
};

const worksheetXml = (rows: (string | number)[][]): string => {
  const xmlRows = rows.map((row, rowIndex) => {
    const cells = row.map((value, columnIndex) => {
      if (value === '') return '';
      const cellReference = `${excelColumnName(columnIndex)}${rowIndex + 1}`;
      if (typeof value === 'number') return `<c r="${cellReference}"><v>${value}</v></c>`;
      return `<c r="${cellReference}" t="inlineStr"><is><t xml:space="preserve">${xmlEscape(value)}</t></is></c>`;
    }).join('');
    return `<row r="${rowIndex + 1}">${cells}</row>`;
  }).join('');
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${xmlRows}</sheetData></worksheet>`;
};

const downloadXlsx = (sheets: { name: string; rows: (string | number)[][] }[], fileName: string): void => {
  const sheetOverrides = sheets.map((_, index) =>
    `<Override PartName="/xl/worksheets/sheet${index + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`
  ).join('');
  const sheetReferences = sheets.map((sheet, index) =>
    `<sheet name="${xmlEscape(sheet.name)}" sheetId="${index + 1}" r:id="rId${index + 1}"/>`
  ).join('');
  const sheetRelationships = sheets.map((_, index) =>
    `<Relationship Id="rId${index + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${index + 1}.xml"/>`
  ).join('');
  const files: Record<string, Uint8Array> = {
    '[Content_Types].xml': new TextEncoder().encode(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${sheetOverrides}</Types>`
    ),
    '_rels/.rels': new TextEncoder().encode(
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'
    ),
    'xl/workbook.xml': new TextEncoder().encode(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${sheetReferences}</sheets></workbook>`
    ),
    'xl/_rels/workbook.xml.rels': new TextEncoder().encode(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheetRelationships}</Relationships>`
    )
  };
  sheets.forEach((sheet, index) => {
    files[`xl/worksheets/sheet${index + 1}.xml`] = new TextEncoder().encode(worksheetXml(sheet.rows));
  });

  const archive = zipSync(files);
  const buffer = archive.buffer.slice(archive.byteOffset, archive.byteOffset + archive.byteLength) as ArrayBuffer;
  const objectUrl = URL.createObjectURL(new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  }));
  const downloadLink = document.createElement('a');
  downloadLink.href = objectUrl;
  downloadLink.download = fileName;
  document.body.appendChild(downloadLink);
  downloadLink.click();
  downloadLink.remove();
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
};

export const TransportPaymentsScreen: React.FC = () => {
  const {
    commodities,
    clients,
    transporters,
    orders,
    currentUser,
    showToast,
    transportGet,
    navigate,
    transportPaymentsFilterState,
    setTransportPaymentsFilterState
  } = useApp();

  const [activeStatus, setActiveStatus] = useState<TransportStatus | 'ALL'>(
    () => transportPaymentsFilterState?.activeStatus ?? 'PENDING'
  );
  const [isMobileView, setIsMobileView] = useState(() =>
    typeof window !== 'undefined' && window.matchMedia('(max-width: 639px)').matches
  );
  const canFilterTransportType = activeStatus === 'DRAFT' || activeStatus === 'PENDING' || activeStatus === 'ALL' || activeStatus === 'REJECTED';
  const [searchTerm, setSearchTerm] = useState(() => transportPaymentsFilterState?.searchTerm ?? '');
  const [filtersCollapsed, setFiltersCollapsed] = useState(true);
  const [debouncedSearchTerm, setDebouncedSearchTerm] = useState('');
  const [commodityFilter, setCommodityFilter] = useState<string[]>(() => transportPaymentsFilterState?.commodityFilter ?? []);
  const [transporterFilter, setTransporterFilter] = useState<string[]>(() => transportPaymentsFilterState?.transporterFilter ?? []);
  const [billingFirmFilter, setBillingFirmFilter] = useState<string[]>(() => transportPaymentsFilterState?.billingFirmFilter ?? []);
  const [fromPartyFilter, setFromPartyFilter] = useState<string[]>(() => transportPaymentsFilterState?.fromPartyFilter ?? []);
  const [toPartyFilter, setToPartyFilter] = useState<string[]>(() => transportPaymentsFilterState?.toPartyFilter ?? []);
  const [transportTypeFilter, setTransportTypeFilter] = useState<TransportTypeFilter[]>(
    () => transportPaymentsFilterState?.transportTypeFilter ?? []
  );
  const [brokerFilter, setBrokerFilter] = useState<string[]>(() => transportPaymentsFilterState?.brokerFilter ?? []);
  const [datePreset, setDatePreset] = useState<DatePreset>(() => transportPaymentsFilterState?.datePreset ?? 'all');
  const [loadingDateFrom, setLoadingDateFrom] = useState(() => transportPaymentsFilterState?.loadingDateFrom ?? '');
  const [loadingDateTo, setLoadingDateTo] = useState(() => transportPaymentsFilterState?.loadingDateTo ?? '');
  const [currentPageNum, setCurrentPageNum] = useState(1);
  const pageSize = 100;
  const [refreshSequence, setRefreshSequence] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [serverPage, setServerPage] = useState<PaginatedTransportsResult>({
    results: [],
    total: 0,
    page: 1,
    pageSize,
    totalPages: 1
  });
  const [drafts, setDrafts] = useState<Record<string, PaymentDraft>>({});
  const [unloadDateDrafts, setUnloadDateDrafts] = useState<Record<string, string>>({});
  const [exportPaymentDrafts, setExportPaymentDrafts] = useState<Record<string, ExportPaymentDraft>>({});
  const [submittedRows, setSubmittedRows] = useState<Record<string, SubmittedPaymentRow>>({});
  const [pendingEdit, setPendingEdit] = useState<Transport | null>(null);
  const [pendingUnloadCompletion, setPendingUnloadCompletion] = useState<Transport | null>(null);
  const [pendingGatepassToggle, setPendingGatepassToggle] = useState<{
    transport: Transport;
    nextValue: boolean;
  } | null>(null);
  const [printTransport, setPrintTransport] = useState<Transport | null>(null);
  const [focusedRowId, setFocusedRowId] = useState<string | null>(null);
  const [hoveredRowId, setHoveredRowId] = useState<string | null>(null);
  const focusSearchAfterExpand = useRef(false);
  const [partyOptions, setPartyOptions] = useState<SearchableOption[]>(() => clients.map(client => ({
    id: client.id,
    label: client.city ? `${client.name} (${client.city})` : client.name,
    searchText: `${client.type} ${client.city || ''}`
  })));
  const [commodityOptions, setCommodityOptions] = useState<SearchableOption[]>(() => commodities.map(commodity => ({
    id: commodity.id,
    label: commodity.type ? `${commodity.name} (${commodity.type})` : commodity.name,
    searchText: commodity.type
  })));
  const [transporterOptions, setTransporterOptions] = useState<Transporter[]>(transporters);
  const [brokerOptions, setBrokerOptions] = useState<Broker[]>([]);
  const [billingFirmOptions, setBillingFirmOptions] = useState<TransportClientOption[]>(() => clients
    .filter(client => String(client.type).toUpperCase() === 'MY_FIRM')
    .map(client => ({ id: client.id, name: client.name, city: client.city })));
  const [savingId, setSavingId] = useState<string | null>(null);
  const [savingGatepassId, setSavingGatepassId] = useState<string | null>(null);

  useEffect(() => {
    const mobileQuery = window.matchMedia('(max-width: 639px)');
    const handleViewportChange = (event: MediaQueryListEvent) => setIsMobileView(event.matches);
    mobileQuery.addEventListener('change', handleViewportChange);
    return () => mobileQuery.removeEventListener('change', handleViewportChange);
  }, []);

  useEffect(() => {
    if (!isMobileView) return;
    setPendingEdit(null);
    setPendingUnloadCompletion(null);
    setPendingGatepassToggle(null);
  }, [isMobileView]);

  useEffect(() => {
    const filters: TransportPaymentsFilterState = {
      activeStatus,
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
    setTransportPaymentsFilterState(filters);
  }, [
    activeStatus,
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
    setTransportPaymentsFilterState
  ]);

  const resetFilters = useCallback(() => {
    setActiveStatus('PENDING');
    setSearchTerm('');
    setCommodityFilter([]);
    setTransporterFilter([]);
    setBillingFirmFilter([]);
    setFromPartyFilter([]);
    setToPartyFilter([]);
    setTransportTypeFilter([]);
    setBrokerFilter([]);
    setDatePreset('all');
    setLoadingDateFrom('');
    setLoadingDateTo('');
    setCurrentPageNum(1);
  }, []);

  useEffect(() => {
    const handleShortcut = (event: KeyboardEvent) => {
      if (shouldIgnoreShortcut(event) || pendingEdit || printTransport) return;
      if (event.key.toLowerCase() === 'x') {
        event.preventDefault();
        resetFilters();
      } else if (event.key === '/') {
        event.preventDefault();
        if (filtersCollapsed) {
          focusSearchAfterExpand.current = true;
          setFiltersCollapsed(false);
        } else {
          document.getElementById('transport-payments-search')?.focus();
        }
      }
    };

    window.addEventListener('keydown', handleShortcut);
    return () => window.removeEventListener('keydown', handleShortcut);
  }, [filtersCollapsed, pendingEdit, printTransport, resetFilters]);

  useLayoutEffect(() => {
    if (filtersCollapsed || !focusSearchAfterExpand.current) return;
    focusSearchAfterExpand.current = false;
    document.getElementById('transport-payments-search')?.focus();
  }, [filtersCollapsed]);

  useEffect(() => {
    const timeout = window.setTimeout(() => setDebouncedSearchTerm(searchTerm.trim()), 300);
    return () => window.clearTimeout(timeout);
  }, [searchTerm]);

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
          name: firm.name,
          city: firm.city,
          image: firm.profilePicture,
          imageUrl: firm.profilePicture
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
      if (transportersResult.status === 'fulfilled') setTransporterOptions(transportersResult.value);
    });

    return () => {
      isCurrent = false;
    };
  }, []);

  useEffect(() => {
    let isCurrent = true;
    setIsLoading(true);
    setLoadError('');
    transportsApi.listPaymentsPaginated({
      status: activeStatus === 'ALL' ? undefined : activeStatus.toLowerCase() as Lowercase<TransportStatus>,
      commodity: toNumericIds(commodityFilter),
      transporter: toTransporterIds(transporterFilter),
      billing_firm: toNumericIds(billingFirmFilter),
      from_party: toNumericIds(fromPartyFilter),
      to_party: toNumericIds(toPartyFilter),
      transport_type: canFilterTransportType && transportTypeFilter.length > 0 ? transportTypeFilter : null,
      broker: toBrokerIds(brokerFilter),
      loading_start_date: loadingDateFrom || undefined,
      loading_end_date: loadingDateTo || undefined,
      search: debouncedSearchTerm || undefined,
      page: currentPageNum,
      page_size: pageSize
    }, { clients, commodities, orders, transporters })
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
    activeStatus,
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
    refreshSequence,
    clients,
    commodities,
    orders,
    transporters
  ]);

  const isPendingTab = activeStatus === 'PENDING';
  const isPaidTab = activeStatus === 'PAID';
  const isOwnerOnlyStatusTab = isPaidTab || activeStatus === 'DELIVERY' || activeStatus === 'FINANCE';
  const canManageOwnerOnlyStatusTransports = currentUser?.role === 'OWNER';
  const canManageGatepass = currentUser?.role === 'OWNER';
  const commodityMap = useMemo(() => new Map(commodities.map(item => [item.id, item])), [commodities]);
  const clientMap = useMemo(() => new Map(clients.map(item => [item.id, item.name])), [clients]);
  const transporterMap = useMemo(() => new Map(transporters.map(item => [item.id, item.name])), [transporters]);
  const exportableTransports = useMemo(() => isPendingTab
    ? serverPage.results.filter(transport => {
      const submittedRow = submittedRows[transport.id];
      return submittedRow?.exportLocked && submittedRow.exportPaymentDraft.amount > 0;
    })
    : [], [isPendingTab, serverPage.results, submittedRows]);
  const exportPaymentsToExcel = () => {
    if (exportableTransports.length === 0) return;

    try {
      const rowsByBillingFirm = new Map<string, Transport[]>();
      exportableTransports.forEach(transport => {
        const billingFirmName = transport.billingFirmName || clientMap.get(transport.billingFirmId) || 'Billing Firm';
        const transports = rowsByBillingFirm.get(billingFirmName) || [];
        transports.push(transport);
        rowsByBillingFirm.set(billingFirmName, transports);
      });

      const existingSheetNames = new Set<string>();
      const sheets = Array.from(rowsByBillingFirm, ([billingFirmName, transports]) => {
        const rows = transports.map(transport => createPaymentExcelRow(
          transport,
          submittedRows[transport.id].exportPaymentDraft.amount,
          commodityMap.get(transport.commodityId)?.name,
          new Date()
        ));
        return { name: createSheetName(billingFirmName, existingSheetNames), rows };
      });

      const today = new Date();
      const dateStamp = `${today.getFullYear()}${String(today.getMonth() + 1).padStart(2, '0')}${String(today.getDate()).padStart(2, '0')}`;
      downloadXlsx(sheets, `Transport_Payments_${dateStamp}.xlsx`);
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Failed to export transport payments', 'error');
    }
  };

  const getDraft = (transport: Transport): PaymentDraft => drafts[transport.id] || draftFromTransport(transport);
  const getExportPaymentDraft = (transport: Transport): ExportPaymentDraft =>
    exportPaymentDrafts[transport.id] || { amount: 0, mode: 'advance' };
  const exportPaymentsToImage = async () => {
    if (exportableTransports.length === 0) return;
    try {
      const inputs = exportableTransports.map(transport => ({
        transport,
        draft: getDraft(transport),
        exportPaymentDraft: submittedRows[transport.id].exportPaymentDraft,
        billingFirm: transport.billingFirmName || clientMap.get(transport.billingFirmId) || 'Billing Firm',
        carrier: transport.transporterName || transporterMap.get(transport.transporterId) || 'Direct Transport',
        commodity: transport.commodityName || commodityMap.get(transport.commodityId)?.name || '-',
        from: transport.fromClientName || clientMap.get(transport.fromClientId) || '-',
        to: transport.toClientName || clientMap.get(transport.toClientId) || '-'
      }));
      const today = new Date();
      const dateStamp = `${today.getFullYear()}${String(today.getMonth() + 1).padStart(2, '0')}${String(today.getDate()).padStart(2, '0')}`;
      await downloadPaymentImage(inputs, `Transport_Payments_${dateStamp}.png`);
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Failed to export transport payment image', 'error');
    }
  };
  const updateDraft = (transport: Transport, patch: Partial<PaymentDraft>) => {
    if (isMobileView) return;
    setDrafts(previous => ({
      ...previous,
      [transport.id]: { ...draftFromTransport(transport), ...previous[transport.id], ...patch }
    }));
  };
  const updateExportPaymentDraft = (transport: Transport, patch: Partial<ExportPaymentDraft>) => {
    if (isMobileView) return;
    setExportPaymentDrafts(previous => {
      const current = previous[transport.id] || { amount: 0, mode: 'advance' };
      return {
        ...previous,
        [transport.id]: { ...current, ...patch }
      };
    });
  };

  const filteredTransports = serverPage.results;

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

  const totalPages = serverPage.totalPages || 1;
  const statusFilterItems = [
    { value: 'DRAFT' as const, label: 'Draft', active: 'bg-slate-200 text-slate-900 border-slate-400 ring-2 ring-slate-400/30', idle: 'bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200/60', dot: 'bg-slate-400 border-slate-500' },
    { value: 'PENDING' as const, label: 'Pending', active: 'bg-amber-100 text-amber-900 border-amber-300 ring-2 ring-amber-400/30', idle: 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100/60', dot: 'bg-amber-500 border-amber-600' },
    { value: 'DELIVERY' as const, label: 'Delivery', active: 'bg-blue-100 text-blue-900 border-blue-300 ring-2 ring-blue-400/30', idle: 'bg-blue-50 text-blue-800 border-blue-200 hover:bg-blue-100/60', dot: 'bg-blue-500 border-blue-600' },
    { value: 'FINANCE' as const, label: 'Finance', active: 'bg-purple-100 text-purple-900 border-purple-300 ring-2 ring-purple-400/30', idle: 'bg-purple-50 text-purple-800 border-purple-200 hover:bg-purple-100/60', dot: 'bg-purple-500 border-purple-600' },
    { value: 'PAID' as const, label: 'Paid', active: 'bg-emerald-100 text-emerald-900 border-emerald-300 ring-2 ring-emerald-400/30', idle: 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100/60', dot: 'bg-emerald-500 border-emerald-600' },
    { value: 'REJECTED' as const, label: 'Rejected', active: 'bg-red-100 text-red-900 border-red-300 ring-2 ring-red-400/30', idle: 'bg-red-50 text-red-800 border-red-200 hover:bg-red-100/60', dot: 'bg-red-500 border-red-600' }
  ];

  const validateUnloadDate = (transport: Transport) => {
    if (!isPendingTab) return true;
    const input = document.getElementById(`payment-unload-date-${transport.id}`);
    if (!(input instanceof HTMLInputElement)) {
      showToast('Unable to validate the unload date.', 'error');
      return false;
    }
    return input.reportValidity();
  };

  const savePayment = async (transport: Transport) => {
    if (isMobileView) {
      showToast('Transport payments are view-only on mobile.', 'error');
      return;
    }
    if (isOwnerOnlyStatusTab && !canManageOwnerOnlyStatusTransports) {
      showToast('Only owners can update delivery, finance, or paid transports.', 'error');
      return;
    }
    if (!validateUnloadDate(transport)) return;

    const currentDraft = getDraft(transport);
    const draft = isPendingTab
      ? currentDraft
      : { ...draftFromTransport(transport), status: currentDraft.status };
    const exportPaymentDraft = isPendingTab
      ? getExportPaymentDraft(transport)
      : { amount: 0, mode: 'advance' as const };
    const paymentAmounts = effectivePaymentAmounts(draft, exportPaymentDraft);
    setSavingId(transport.id);
    try {
      await transportsApi.updatePayments({
        id: transport.id,
        status: draft.status,
        receivedWeight: draft.receivedWeight,
        unloadDate: draft.unloadDate,
        rent: draft.rent,
        rentType: draft.rentType,
        advanceByClient: draft.advanceByClient,
        advanceByFirm: paymentAmounts.advanceByFirm,
        shortageAmount: draft.shortageAmount,
        extraAmount: draft.extraAmount,
        finalPaid: paymentAmounts.finalPaid,
        notes: draft.notes
      });
      setSubmittedRows(previous => ({
        ...previous,
        [transport.id]: {
          draft,
          exportPaymentDraft,
          exportLocked: isPendingTab
        }
      }));
      showToast(`Payment saved for ${transport.billNumber}`, 'success');
    } catch (error: any) {
      showToast(error.message || 'Failed to save transport payment', 'error');
    } finally {
      setSavingId(null);
    }
  };

  const saveUnloadDetails = async (transport: Transport, status?: TransportStatus) => {
    if (isMobileView) {
      showToast('Transport payments are view-only on mobile.', 'error');
      return;
    }
    if (!validateUnloadDate(transport)) return;

    const draft = getDraft(transport);
    setSavingId(transport.id);
    try {
      await transportsApi.updateUnloadDetails({
        id: transport.id,
        receivedWeight: draft.receivedWeight,
        unloadDate: draft.unloadDate,
        status
      });
      const updatedDraft = { ...draft, ...(status ? { status } : {}) };
      setDrafts(previous => ({ ...previous, [transport.id]: updatedDraft }));
      setUnloadDateDrafts(previous => {
        const next = { ...previous };
        delete next[transport.id];
        return next;
      });
      setSubmittedRows(previous => {
        const existing = previous[transport.id];
        const baseline = existing?.draft || draftFromTransport(transport);
        return {
          ...previous,
          [transport.id]: {
            draft: {
              ...baseline,
              receivedWeight: draft.receivedWeight,
              unloadDate: draft.unloadDate,
              ...(status ? { status } : {})
            },
            exportPaymentDraft: existing?.exportPaymentDraft || { amount: 0, mode: 'advance' },
            exportLocked: existing?.exportLocked || false
          }
        };
      });
      if (status) {
        setPendingUnloadCompletion(null);
        setRefreshSequence(sequence => sequence + 1);
        showToast(`Transport ${transport.billNumber} marked ${status.toLowerCase()}.`, 'success');
      } else {
        showToast(`Unload details saved for ${transport.billNumber}.`, 'success');
      }
    } catch (error: any) {
      showToast(error.message || 'Failed to save unload details', 'error');
    } finally {
      setSavingId(null);
    }
  };

  const confirmGatepassToggle = async () => {
    if (isMobileView) {
      showToast('Transport payments are view-only on mobile.', 'error');
      setPendingGatepassToggle(null);
      return;
    }
    if (!pendingGatepassToggle) return;
    const { transport } = pendingGatepassToggle;
    if ((isOwnerOnlyStatusTab && !canManageGatepass) || (transport.gatepass === true && !canManageGatepass)) {
      showToast(
        isOwnerOnlyStatusTab
          ? 'Only owners can edit gate passes in delivery, finance, or paid tabs.'
          : 'Only owners can mark the gate pass as unpaid.',
        'error'
      );
      setPendingGatepassToggle(null);
      return;
    }

    setSavingGatepassId(transport.id);
    try {
      const gatepass = await transportsApi.toggleGatepass(transport.id);
      setServerPage(previous => ({
        ...previous,
        results: previous.results.map(item => item.id === transport.id ? { ...item, gatepass } : item)
      }));
      setPendingGatepassToggle(null);
      showToast(`Gate pass ${gatepass ? 'enabled' : 'disabled'} for ${transport.billNumber}.`, 'success');
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Failed to update gate pass', 'error');
    } finally {
      setSavingGatepassId(null);
    }
  };

  const getUnloadCompletionStatus = (transport: Transport): TransportStatus =>
    transport.transportType === 'Delivery'
      ? 'DELIVERY'
      : transport.transportType === 'Finance'
        ? 'FINANCE'
        : 'PAID';

  const editTransport = async () => {
    if (isMobileView) {
      showToast('Transport payments are view-only on mobile.', 'error');
      setPendingEdit(null);
      return;
    }
    if (!pendingEdit) return;
    const transportId = pendingEdit.id;
    setPendingEdit(null);
    try {
      await transportGet(transportId);
      navigate('transport-form', { transportId, returnTo: 'transport-payments' });
    } catch (error: any) {
      showToast(error.message || 'Failed to load transport details', 'error');
    }
  };

  return (
    <div className="flex h-full min-h-0 flex-col gap-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
        <h1 className="flex items-center gap-2 text-xl font-bold text-slate-900 tracking-tight"><Wallet className="h-5 w-5 text-blue-600" />Transport Payments</h1>
        <p className="mt-0.5 text-xs text-slate-500">Review receipts, settle freight, and close consignments.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            aria-expanded={!filtersCollapsed}
            aria-controls="transport-payments-filter-panel"
            aria-keyshortcuts="/"
            aria-label={filtersCollapsed ? 'Show transport payment filters' : 'Hide transport payment filters'}
            onClick={() => setFiltersCollapsed(collapsed => !collapsed)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            Filters
            <ChevronDown className={`h-3.5 w-3.5 transition-transform ${filtersCollapsed ? '' : 'rotate-180'}`} />
          </button>
          <button
            type="button"
            aria-label="Export to Excel"
            disabled={exportableTransports.length === 0}
            onClick={exportPaymentsToExcel}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:cursor-not-allowed disabled:bg-slate-300"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" />
            <span className="sm:hidden">Excel</span>
            <span className="hidden sm:inline">Export to Excel</span>
          </button>
          <button
            type="button"
            aria-label="Export Image"
            disabled={exportableTransports.length === 0}
            onClick={() => void exportPaymentsToImage()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:bg-slate-300"
          >
            <FileImage className="h-3.5 w-3.5" />
            <span className="sm:hidden">Image</span>
            <span className="hidden sm:inline">Export Image</span>
          </button>
          <button
            type="button"
            aria-label={`Refresh ${activeStatus.toLowerCase()} transport payments`}
            title={`Refresh ${activeStatus.toLowerCase()} transport payments`}
            disabled={isLoading}
            onClick={() => setRefreshSequence(sequence => sequence + 1)}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-600 hover:bg-slate-100 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      <div id="transport-payments-filter-panel" className={`relative z-[60] space-y-4 ${filtersCollapsed ? 'hidden' : ''}`}>
      <div className="space-y-2.5 rounded-xl border border-slate-200 bg-white p-3 shadow-2xs">
        <p className="text-xs text-slate-500">Filters: Up/Down to navigate, Tab to toggle, Enter for next filter, Shift+Tab to go back.</p>
        <div className="grid grid-cols-1 gap-2.5">
          <div className="relative col-span-full row-start-1 min-w-0">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              id="transport-payments-search"
              value={searchTerm}
              onChange={event => {
                setSearchTerm(event.target.value);
                setCurrentPageNum(1);
              }}
              placeholder="Search vehicle #, bill #"
              className="w-full rounded-lg border border-slate-200 py-1.5 pl-9 pr-3 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div className="flex min-w-0 flex-wrap items-center gap-2 col-span-full row-start-2">
            <MultiSearchableSelect
              id="transport-payments-to-party-filter"
              selectedIds={toPartyFilter}
              options={partyOptions}
              placeholder="All To Parties"
              keyboardNavigation
              nextFocusId="transport-payments-from-party-filter"
              onChange={values => { setToPartyFilter(values); setCurrentPageNum(1); }}
            />
            <MultiSearchableSelect
              id="transport-payments-from-party-filter"
              selectedIds={fromPartyFilter}
              options={partyOptions}
              placeholder="All From Parties"
              keyboardNavigation
              nextFocusId={canFilterTransportType ? 'transport-payments-type-filter' : 'transport-payments-commodity-filter'}
              onChange={values => { setFromPartyFilter(values); setCurrentPageNum(1); }}
            />
            {canFilterTransportType && (
              <MultiSearchableSelect
                id="transport-payments-type-filter"
                selectedIds={transportTypeFilter}
                options={[
                  { id: 'normal', label: 'Normal' },
                  { id: 'delivery', label: 'Delivery' },
                  { id: 'finance', label: 'Finance' },
                  { id: 'spot', label: 'Spot' }
                ]}
                placeholder="All Transport Types"
                keyboardNavigation
                nextFocusId="transport-payments-commodity-filter"
                onChange={values => { setTransportTypeFilter(values as TransportTypeFilter[]); setCurrentPageNum(1); }}
              />
            )}
            <MultiSearchableSelect
              id="transport-payments-commodity-filter"
              selectedIds={commodityFilter}
              options={commodityOptions}
              placeholder="All Commodities"
              keyboardNavigation
              nextFocusId="transport-payments-transporter-filter"
              onChange={values => { setCommodityFilter(values); setCurrentPageNum(1); }}
            />
            <MultiSearchableSelect
              id="transport-payments-transporter-filter"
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
              nextFocusId="transport-payments-billing-firm-filter"
              onChange={values => { setTransporterFilter(values); setCurrentPageNum(1); }}
            />
            <MultiSearchableSelect
              id="transport-payments-billing-firm-filter"
              selectedIds={billingFirmFilter}
              options={billingFirmOptions.map(firm => ({
                id: firm.id,
                label: firm.city ? `${firm.name} (${firm.city})` : firm.name,
                searchText: firm.city || ''
              }))}
              placeholder="All Billing Firms"
              keyboardNavigation
              nextFocusId="transport-payments-broker-filter"
              onChange={values => { setBillingFirmFilter(values); setCurrentPageNum(1); }}
            />
            <MultiSearchableSelect
              id="transport-payments-broker-filter"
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
              nextFocusId="transport-payments-loading-date-all"
              onChange={values => { setBrokerFilter(values); setCurrentPageNum(1); }}
            />
            {(searchTerm || commodityFilter.length > 0 || transporterFilter.length > 0 || billingFirmFilter.length > 0 || fromPartyFilter.length > 0 || toPartyFilter.length > 0 || transportTypeFilter.length > 0 || brokerFilter.length > 0 || datePreset !== 'all' || loadingDateFrom || loadingDateTo || activeStatus !== 'PENDING') && (
              <button
                type="button"
                onClick={resetFilters}
                aria-keyshortcuts="X"
                title="Clear all filters (X)"
                className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs text-slate-500 hover:bg-slate-100 hover:text-slate-800"
              >
                <FilterX className="h-3.5 w-3.5" /> Clear filters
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
                  id={preset === 'all' ? 'transport-payments-loading-date-all' : undefined}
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

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs">
        <div className="flex items-center gap-2">
          {/* <span className="font-semibold text-slate-700">Status Color Legend:</span> */}
          <span className="text-[11px] text-slate-400">Rows are color-coded by shipment lifecycle</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setActiveStatus('ALL');
              setCurrentPageNum(1);
            }}
            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold transition-all ${
              activeStatus === 'ALL'
                ? 'bg-white text-slate-900 border-slate-400 ring-2 ring-slate-400/30'
                : 'bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200/60'
            }`}
            aria-pressed={activeStatus === 'ALL'}
          >
            All
          </button>
          {statusFilterItems.map(item => (
            <button
              key={item.value}
              type="button"
              onClick={() => {
                setActiveStatus(item.value);
                setCurrentPageNum(1);
              }}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold transition-all ${
                activeStatus === item.value ? item.active : item.idle
              }`}
              title={`Filter by ${item.label}`}
            >
              <span className={`h-2.5 w-2.5 rounded-full border ${item.dot}`} />
              <span>{item.label}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-lg border border-slate-200 bg-white">
      {isMobileView && (
        <div className="shrink-0 border-b border-slate-200 bg-slate-50 px-3 py-2 text-[11px] text-slate-600 sm:hidden">
          View-only. Use a tablet or larger screen to edit.
        </div>
      )}
      <div className="min-h-0 min-w-0 flex-1 overflow-auto">
        <table className="w-full min-w-[2247px] table-fixed text-left text-[11px]">
          <thead className="border-b border-slate-200 bg-slate-50 text-[10px] font-semibold uppercase text-slate-500">
            <tr>
              <th aria-hidden="true" className="sticky left-0 top-0 z-50 w-[3px] min-w-[3px] max-w-[3px] bg-slate-50 p-0"></th>
              <th className="sticky top-0 z-30 w-[62px] bg-slate-50 px-1 py-2 sm:left-[3px] sm:z-40"></th>
              <th className="sticky top-0 z-30 w-[45px] bg-slate-50 px-2 py-2 sm:left-[65px] sm:z-40">Load Date</th>
              <th className="sticky top-0 z-30 w-[95px] bg-slate-50 px-1 py-2 sm:left-[110px] sm:z-40">Bill</th>
              <th className="sticky top-0 z-30 w-[80px] bg-slate-50 px-1 py-2 sm:left-[205px] sm:z-40">Vehicle</th>
              <th className="sticky top-0 z-30 w-[110px] bg-slate-50 px-1 py-2 sm:left-[285px] sm:z-40">Route (To / From)</th>
              <th className="sticky top-0 z-30 w-[50px] bg-slate-50 pl-1 pr-2 py-2 text-right sm:left-[395px] sm:z-40">Gross Wt</th>
              <th className="sticky top-0 z-30 w-[90px] bg-slate-50 px-2 py-2 text-right">Rcvd Wt</th>
              <th className="sticky top-0 z-30 w-[160px] bg-slate-50 px-2 py-2">Unload Date</th>
              <th className="sticky top-0 z-30 w-[48px] bg-slate-50 px-1 py-2 leading-tight">Gate<br />Pass</th>
              <th className="sticky top-0 z-30 w-[120px] bg-slate-50 px-2 py-2">Agreed Rent</th>
              <th className="sticky top-0 z-30 w-[80px] bg-slate-50 px-2 py-2 text-right">Total Rent</th>
              <th className="sticky top-0 z-30 w-[80px] bg-slate-50 px-2 py-2 text-right">Adv. by Party / Hammali</th>
              <th className="sticky top-0 z-30 w-[80px] bg-slate-50 px-2 py-2 text-right">Adv. by Firm</th>
              <th className="sticky top-0 z-30 w-[80px] bg-slate-50 px-2 py-2 text-right">Shortage</th>
              <th className="sticky top-0 z-30 w-[80px] bg-slate-50 px-2 py-2 text-right">Extra</th>
              <th className="sticky top-0 z-30 w-[80px] bg-slate-50 px-2 py-2 text-right">Paid</th>
              <th className="sticky top-0 z-30 w-[75px] bg-slate-50 px-2 py-2 text-right">Left</th>
              {isPendingTab && <th className="sticky top-0 z-30 w-[120px] bg-slate-50 px-1 py-2">Export Amtount</th>}
              <th className="sticky top-0 z-30 w-[145px] bg-slate-50 px-2 py-2">Notes</th>
              <th className="sticky top-0 z-30 w-[72px] bg-slate-50 px-0 py-2">Status</th>
              <th className="sticky top-0 z-30 w-[60px] bg-slate-50 px-0 py-2 text-center">Submit</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {isLoading ? (
              <tr><td colSpan={isPendingTab ? 22 : 21} className="py-10 text-center text-xs text-slate-500">Loading transports...</td></tr>
            ) : loadError ? (
              <tr><td colSpan={isPendingTab ? 22 : 21} className="py-10 text-center text-xs text-red-600">{loadError}</td></tr>
            ) : filteredTransports.length === 0 ? (
              <tr><td colSpan={isPendingTab ? 22 : 21} className="py-10 text-center text-xs text-slate-500">No transport payments match these filters.</td></tr>
            ) : filteredTransports.map(transport => {
              const draft = getDraft(transport);
              const submittedRow = submittedRows[transport.id];
              const exportPaymentDraft = getExportPaymentDraft(transport);
              const baselineDraft = submittedRow?.draft || draftFromTransport(transport);
              const baselineExportPaymentDraft = submittedRow?.exportPaymentDraft || { amount: 0, mode: 'advance' as const };
              const hasChanges = isPendingTab
                ? !paymentDraftsEqual(draft, baselineDraft)
                  || !exportPaymentDraftsEqual(exportPaymentDraft, baselineExportPaymentDraft)
                  || Boolean(unloadDateDrafts[transport.id] && !parseDateInputValue(unloadDateDrafts[transport.id]))
                : draft.status !== baselineDraft.status;
              const exportLocked = submittedRow?.exportLocked === true;
              const isRestrictedPendingTransport = isPendingTab
                && (transport.transportType === 'Finance' || transport.transportType === 'Delivery');
              const disablePendingPaymentFields = isMobileView || !isPendingTab || isRestrictedPendingTransport;
              const gross = Number(transport.grossWeight) || 0;
              const [grossValue, grossUnit] = formatQuantityWithUnit(gross, transport.grossWeightUnit).split(' ');
              const commodityName = transport.commodityName || commodityMap.get(transport.commodityId)?.name || '-';
              const received = Number(draft.receivedWeight) || 0;
              const differenceQtl = quantityToQuintals(received - gross, transport.grossWeightUnit);
              const { totalRent, left, ...paymentAmounts } = paymentTotals(gross, draft, exportPaymentDraft);
              const party = transport.billingFirmName || clientMap.get(transport.billingFirmId) || '-';
              const carrier = transport.transporterName || transporterMap.get(transport.transporterId) || 'Direct Transport';
              const formattedLoadingDate = formatDate(transport.loadingDate);
              const loadingYear = formattedLoadingDate.match(/\b\d{4}\b$/)?.[0];
              const loadingDateLabel = loadingYear
                ? formattedLoadingDate.slice(0, -loadingYear.length).trim()
                : formattedLoadingDate;
              const from = transport.fromClientName || clientMap.get(transport.fromClientId) || '-';
              const to = transport.toClientName || clientMap.get(transport.toClientId) || '-';
              const isFocusedRow = focusedRowId === transport.id;
              const isHoveredRow = hoveredRowId === transport.id;
              const rowColor = isFocusedRow
                ? 'bg-sky-100 hover:bg-sky-100'
                : isHoveredRow && draft.status === 'PENDING'
                ? 'bg-amber-100/60 hover:bg-amber-100/60'
                : isHoveredRow && draft.status === 'DRAFT'
                ? 'bg-slate-100 hover:bg-slate-100'
                : isHoveredRow && draft.status === 'DELIVERY'
                ? 'bg-blue-100 hover:bg-blue-100'
                : isHoveredRow && draft.status === 'FINANCE'
                ? 'bg-purple-100/60 hover:bg-purple-100/60'
                : isHoveredRow && draft.status === 'REJECTED'
                ? 'bg-red-100 hover:bg-red-100'
                : isHoveredRow
                ? 'bg-emerald-100/60 hover:bg-emerald-100/60'
                : draft.status === 'PENDING'
                ? 'bg-amber-50/50 hover:bg-amber-100/60'
                : draft.status === 'DRAFT'
                ? 'bg-slate-50 hover:bg-slate-100'
                : draft.status === 'DELIVERY'
                ? 'bg-blue-50/50 hover:bg-blue-100/60'
                : draft.status === 'FINANCE'
                ? 'bg-purple-50/50 hover:bg-purple-100/60'
                : draft.status === 'REJECTED'
                ? 'bg-red-50/50 hover:bg-red-100/60'
                : 'bg-emerald-50/50 hover:bg-emerald-100/60';
              const stickyRowColor = isFocusedRow
                ? 'bg-sky-100'
                : isHoveredRow && draft.status === 'PENDING'
                ? 'bg-amber-100/60'
                : isHoveredRow && draft.status === 'DRAFT'
                ? 'bg-slate-100'
                : isHoveredRow && draft.status === 'DELIVERY'
                ? 'bg-blue-100'
                : isHoveredRow && draft.status === 'FINANCE'
                ? 'bg-purple-100/60'
                : isHoveredRow && draft.status === 'REJECTED'
                ? 'bg-red-100'
                : isHoveredRow
                ? 'bg-emerald-100/60'
                : draft.status === 'PENDING'
                ? 'bg-amber-50'
                : draft.status === 'DRAFT'
                ? 'bg-slate-50'
                : draft.status === 'DELIVERY'
                ? 'bg-blue-50'
                : draft.status === 'FINANCE'
                ? 'bg-purple-50'
                : draft.status === 'REJECTED'
                ? 'bg-red-50'
                : 'bg-emerald-50';
              const stickyRowHoverColor = isFocusedRow
                ? 'group-hover:bg-sky-100'
                : draft.status === 'PENDING'
                ? 'group-hover:bg-amber-100/60'
                : draft.status === 'DRAFT'
                ? 'group-hover:bg-slate-100'
                : draft.status === 'DELIVERY'
                ? 'group-hover:bg-blue-100'
                : draft.status === 'FINANCE'
                ? 'group-hover:bg-purple-100/60'
                : draft.status === 'REJECTED'
                ? 'group-hover:bg-red-100/60'
                : 'group-hover:bg-emerald-100/60';
              const stickyBackgroundColor = isFocusedRow
                ? '#e0f2fe'
                : isHoveredRow && draft.status === 'PENDING'
                ? '#fef3c7'
                : isHoveredRow && draft.status === 'DRAFT'
                ? '#f1f5f9'
                : isHoveredRow && draft.status === 'DELIVERY'
                ? '#dbeafe'
                : isHoveredRow && draft.status === 'FINANCE'
                ? '#f3e8ff'
                : isHoveredRow && draft.status === 'REJECTED'
                ? '#fee2e2'
                : isHoveredRow
                ? '#d1fae5'
                : draft.status === 'PENDING'
                ? '#fffbeb'
                : draft.status === 'DRAFT'
                ? '#f8fafc'
                : draft.status === 'DELIVERY'
                ? '#eff6ff'
                : draft.status === 'FINANCE'
                ? '#faf5ff'
                : draft.status === 'REJECTED'
                ? '#fef2f2'
                : '#ecfdf5';
              const statusStripeColor = draft.status === 'DRAFT'
                ? '#94a3b8'
                : draft.status === 'PENDING'
                ? '#f59e0b'
                : draft.status === 'DELIVERY'
                ? '#3b82f6'
                : draft.status === 'FINANCE'
                ? '#a855f7'
                : draft.status === 'REJECTED'
                ? '#ef4444'
                : '#10b981';
              const statusSelectColor = draft.status === 'PENDING'
                ? 'border-amber-300 bg-amber-50 text-amber-900'
                : draft.status === 'DRAFT'
                ? 'border-slate-300 bg-slate-50 text-slate-900'
                : draft.status === 'DELIVERY'
                ? 'border-blue-300 bg-blue-50 text-blue-900'
                : draft.status === 'FINANCE'
                ? 'border-purple-300 bg-purple-50 text-purple-900'
                : draft.status === 'REJECTED'
                ? 'border-red-300 bg-red-50 text-red-900'
                : 'border-emerald-300 bg-emerald-50 text-emerald-900';
              return (
                <tr
                  key={transport.id}
                  className={`group align-top ${rowColor} ${isFocusedRow ? '[&>td]:bg-sky-100 [&>td]:border-y [&>td]:border-sky-200' : ''}`}
                  onMouseEnter={() => setHoveredRowId(transport.id)}
                  onMouseLeave={() => setHoveredRowId(null)}
                  onFocusCapture={() => setFocusedRowId(transport.id)}
                  onBlurCapture={event => {
                    if (!(event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget))) {
                      setFocusedRowId(null);
                    }
                  }}
                >
                  <td
                    aria-hidden="true"
                    style={{ backgroundColor: statusStripeColor }}
                    className="sticky left-0 z-30 w-[3px] min-w-[3px] max-w-[3px] p-0"
                  />
                  <td style={{ backgroundColor: stickyBackgroundColor }} className={`px-1 py-2 text-center sm:sticky sm:left-[3px] sm:z-20 ${stickyRowColor} ${stickyRowHoverColor}`}>
                    <div className="flex items-center justify-center gap-0.5">
                    {!isMobileView && (!isOwnerOnlyStatusTab || canManageOwnerOnlyStatusTransports) && (
                      <button type="button" title="Edit transport" aria-label={`Edit transport ${transport.billNumber}`} onClick={() => setPendingEdit(transport)} className="rounded p-1 text-slate-500 hover:bg-white hover:text-slate-900">
                        <Edit2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                    <button type="button" title="Print payment bill" aria-label={`Print payment bill ${transport.billNumber}`} onClick={() => { if (validateUnloadDate(transport)) setPrintTransport(transport); }} className="rounded p-1 text-slate-500 hover:bg-white hover:text-slate-900">
                      <Printer className="h-3.5 w-3.5" />
                    </button>
                    </div>
                  </td>
                  <td style={{ backgroundColor: stickyBackgroundColor }} className={`whitespace-nowrap px-2 py-2 text-slate-600 sm:sticky sm:left-[65px] sm:z-20 ${stickyRowColor} ${stickyRowHoverColor}`} title={formattedLoadingDate}>
                    <div className="w-full">{loadingDateLabel}</div>
                    {loadingYear && <div className="w-full">{loadingYear}</div>}
                  </td>
                  <td style={{ backgroundColor: stickyBackgroundColor }} className={`w-[95px] max-w-[95px] overflow-hidden px-1 py-2 sm:sticky sm:left-[110px] sm:z-20 ${stickyRowColor} ${stickyRowHoverColor}`}>
                    <div className="flex min-w-0 items-center gap-1">
                      {transport.transportType && transport.transportType !== 'Normal' && (
                        <span className={`inline-flex shrink-0 items-center rounded-full border px-1.5 py-0.5 font-sans text-[9px] font-bold tracking-wide ${
                          transport.transportType === 'Spot'
                            ? 'border-teal-200 bg-teal-50 text-teal-800'
                            : transport.transportType === 'Finance'
                            ? 'border-purple-200 bg-purple-50 text-purple-800'
                            : 'border-blue-200 bg-blue-50 text-blue-800'
                        }`}>
                          {transport.transportType === 'Spot' ? 'SPOT' : transport.transportType === 'Finance' ? 'FIN' : 'DEL'}
                        </span>
                      )}
                      <div className="min-w-0 truncate font-mono font-bold text-slate-900" title={transport.billNumber}>
                        {transport.billNumber}
                      </div>
                    </div>
                    <div className="mt-1 flex min-w-0 items-start gap-1 overflow-hidden text-[10px] font-semibold text-violet-700" title={`Billing firm: ${party}`}>
                      <Building2 className="h-3 w-3 shrink-0" />
                      <span className="min-w-0 max-w-[13ch] whitespace-normal break-words">{party}</span>
                    </div>
                  </td>
                  <td style={{ backgroundColor: stickyBackgroundColor }} className={`w-[80px] max-w-[80px] overflow-hidden px-1 py-2 sm:sticky sm:left-[205px] sm:z-20 ${stickyRowColor} ${stickyRowHoverColor}`}>
                    <div className="truncate font-mono font-bold text-slate-800" title={transport.vehicleNumber}>{transport.vehicleNumber}</div>
                    <div className="min-w-0 max-w-[14ch] whitespace-normal break-words text-[10px] text-slate-500" title={carrier}>{carrier}</div>
                  </td>
                  <td style={{ backgroundColor: stickyBackgroundColor }} className={`w-[110px] px-1 py-2 sm:sticky sm:left-[285px] sm:z-20 ${stickyRowColor} ${stickyRowHoverColor}`}>
                    <div className="flex min-w-0 items-center gap-1 text-slate-700">
                      <ArrowUpRight className="h-3 w-3 shrink-0" aria-hidden="true" />
                      <span className="min-w-0 truncate" title={to}>{to}</span>
                    </div>
                    <div className="truncate text-[10px] text-slate-500" title={from}>{from}</div>
                  </td>
                  <td style={{ backgroundColor: stickyBackgroundColor }} className={`w-[50px] pl-1 pr-2 py-2 text-right sm:sticky sm:left-[395px] sm:z-20 ${stickyRowColor} ${stickyRowHoverColor}`}>
                    <div className="whitespace-nowrap font-semibold tabular-nums text-slate-800">{grossValue}</div>
                    <div className="text-[9px] font-medium leading-3 text-slate-500">{grossUnit}</div>
                    <div className="break-words text-[9px] font-medium leading-3 text-slate-500" title={commodityName}>
                      {commodityName}
                    </div>
                  </td>
                  <td className="px-2 py-2 text-right">
                    <div className="flex items-center justify-end gap-1">
                      <DecimalInput
                        value={draft.receivedWeight}
                        onChange={receivedWeight => updateDraft(transport, { receivedWeight })}
                        disabled={isMobileView || !isPendingTab}
                        className="w-[72px] rounded border border-slate-300 px-1 py-1 text-right text-[11px] tabular-nums text-slate-900 disabled:cursor-not-allowed disabled:opacity-70"
                      />
                      <span className="text-[9px] text-slate-500">{unitName(transport.grossWeightUnit)}</span>
                    </div>
                    <div className={`mt-1 whitespace-nowrap text-[10px] ${differenceQtl >= 0 ? 'text-emerald-700' : 'text-red-600'}`}>
                      Diff: {differenceQtl > 0 ? '+' : ''}{differenceQtl.toFixed(2)} Qtl
                    </div>
                  </td>
                  <td className="px-2 py-2">
                    <div className="flex items-center gap-1">
                      <div className="w-[100px] shrink-0">
                      <DateInput
                        id={`payment-unload-date-${transport.id}`}
                        ariaLabel={`Unload date for bill ${transport.billNumber}`}
                        value={draft.unloadDate}
                        initialDraft={unloadDateDrafts[transport.id]}
                        onDraftChange={value => {
                          if (!isMobileView) {
                            setUnloadDateDrafts(previous => previous[transport.id] === value ? previous : { ...previous, [transport.id]: value });
                          }
                        }}
                        onChange={unloadDate => updateDraft(transport, { unloadDate })}
                        disabled={isMobileView || !isPendingTab}
                        compact
                      />
                      </div>
                      {isPendingTab && !isMobileView && (
                        <>
                          <button
                            type="button"
                            aria-label="Save received weight and unload date"
                            title="Save received weight and unload date"
                            disabled={savingId === transport.id}
                            onClick={() => void saveUnloadDetails(transport)}
                            className="inline-flex h-6 w-6 shrink-0 items-center justify-center text-slate-500 hover:text-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            <Check className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            aria-label={`Save details and mark ${getUnloadCompletionStatus(transport).toLowerCase()}`}
                            title={`Save details and mark ${getUnloadCompletionStatus(transport).toLowerCase()}`}
                            disabled={savingId === transport.id}
                            onClick={() => setPendingUnloadCompletion(transport)}
                            className="inline-flex h-6 w-6 shrink-0 items-center justify-center text-slate-500 hover:text-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            <CheckCheck className="h-4 w-4" />
                          </button>
                        </>
                      )}
                    </div>
                  </td>
                  <td className="px-1 py-2">
                    {transport.anugya === true
                      ? (
                        <span className="inline-flex items-center rounded-full border border-blue-200 bg-blue-50 px-2 py-1 text-[10px] font-semibold text-blue-700">
                          T Paid
                        </span>
                      )
                      : (
                        <input
                          type="checkbox"
                          aria-label={`Gate pass for bill ${transport.billNumber}`}
                          checked={transport.gatepass === true}
                          aria-disabled={isMobileView || (isOwnerOnlyStatusTab && !canManageGatepass) || (transport.gatepass === true && !canManageGatepass)}
                          title={isOwnerOnlyStatusTab && !canManageGatepass
                            ? 'Only owners can edit gate passes in delivery, finance, or paid tabs'
                            : transport.gatepass === true && !canManageGatepass
                              ? 'Only owners can mark the gate pass as unpaid'
                              : undefined}
                          disabled={isMobileView
                            || savingGatepassId === transport.id
                            || (isOwnerOnlyStatusTab && !canManageGatepass)
                            || (transport.gatepass === true && !canManageGatepass)}
                          onChange={() => {
                            if (isOwnerOnlyStatusTab && !canManageGatepass) {
                              showToast('Only owners can edit gate passes in delivery, finance, or paid tabs.', 'error');
                              return;
                            }
                            if (transport.gatepass === true && !canManageGatepass) {
                              showToast('Only owners can mark the gate pass as unpaid.', 'error');
                              return;
                            }
                            setPendingGatepassToggle({
                              transport,
                              nextValue: transport.gatepass !== true
                            });
                          }}
                          className="h-4 w-4 rounded border-slate-300 accent-blue-600 text-blue-600 disabled:cursor-not-allowed disabled:opacity-100"
                        />
                      )}
                  </td>
                  <td className="px-2 py-2">
                    <div className="flex items-center gap-1">
                      <div className="inline-flex shrink-0 rounded border border-slate-200 bg-slate-100 p-0.5">
                        <button type="button" disabled={disablePendingPaymentFields} aria-pressed={draft.rentType === 'per_unit'} onClick={() => updateDraft(transport, { rentType: 'per_unit' })} className={`rounded px-1.5 py-1 text-[9px] font-semibold disabled:cursor-not-allowed disabled:opacity-70 ${draft.rentType === 'per_unit' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'}`}>Per {unitName(transport.grossWeightUnit)}</button>
                        <button type="button" disabled={disablePendingPaymentFields} aria-pressed={draft.rentType === 'fix'} onClick={() => updateDraft(transport, { rentType: 'fix' })} className={`rounded px-1.5 py-1 text-[9px] font-semibold disabled:cursor-not-allowed disabled:opacity-70 ${draft.rentType === 'fix' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'}`}>Fix</button>
                      </div>
                      <DecimalInput value={draft.rent} onChange={rent => updateDraft(transport, { rent })} disabled={disablePendingPaymentFields} className="w-[85px] shrink-0 rounded border border-slate-300 px-1.5 py-1 text-right text-[11px] tabular-nums text-slate-900 disabled:cursor-not-allowed disabled:opacity-70" />
                    </div>
                  </td>
                  <td className="whitespace-nowrap px-2 py-2 text-right font-semibold tabular-nums text-slate-800">{formatCurrency(totalRent)}</td>
                  <td className="px-2 py-2"><DecimalInput aria-label="Advance by party" value={draft.advanceByClient} onChange={advanceByClient => updateDraft(transport, { advanceByClient })} disabled={disablePendingPaymentFields} className="ml-auto block w-[85px] rounded border border-slate-300 px-1.5 py-1 text-right text-[11px] tabular-nums text-slate-900 disabled:cursor-not-allowed disabled:opacity-70" /></td>
                  <td className="px-2 py-2"><DecimalInput aria-label="Advance paid" value={paymentAmounts.advanceByFirm} onChange={advanceByFirm => updateDraft(transport, { advanceByFirm: Math.max(0, advanceByFirm - (exportPaymentDraft.mode === 'advance' ? exportPaymentDraft.amount : 0)) })} disabled={disablePendingPaymentFields} className="ml-auto block w-[85px] rounded border border-slate-300 px-1.5 py-1 text-right text-[11px] tabular-nums text-slate-900 disabled:cursor-not-allowed disabled:opacity-70" /></td>
                  <td className="px-2 py-2"><DecimalInput aria-label="Shortage" value={draft.shortageAmount} onChange={shortageAmount => updateDraft(transport, { shortageAmount })} disabled={disablePendingPaymentFields} className="ml-auto block w-[85px] rounded border border-slate-300 px-1.5 py-1 text-right text-[11px] tabular-nums text-slate-900 disabled:cursor-not-allowed disabled:opacity-70" /></td>
                  <td className="px-2 py-2"><DecimalInput aria-label="Extra" value={draft.extraAmount} onChange={extraAmount => updateDraft(transport, { extraAmount })} disabled={disablePendingPaymentFields} className="ml-auto block w-[85px] rounded border border-slate-300 px-1.5 py-1 text-right text-[11px] tabular-nums text-slate-900 disabled:cursor-not-allowed disabled:opacity-70" /></td>
                  <td className="px-2 py-2"><DecimalInput aria-label="Paid" value={paymentAmounts.finalPaid} onChange={finalPaid => exportPaymentDraft.mode === 'paid' ? updateExportPaymentDraft(transport, { amount: finalPaid }) : updateDraft(transport, { finalPaid })} disabled={disablePendingPaymentFields} className="ml-auto block w-[85px] rounded border border-slate-300 px-1.5 py-1 text-right text-[11px] tabular-nums text-slate-900 disabled:cursor-not-allowed disabled:opacity-70" /></td>
                  <td className={`whitespace-nowrap px-2 py-2 text-right font-semibold tabular-nums ${left < 100 ? 'text-emerald-700' : 'text-red-700'}`}>{formatCurrency(left)}</td>
                  {isPendingTab && <td className="px-1 py-2">
                    <div className="flex items-center gap-1">
                      <div className="inline-flex shrink-0 rounded border border-slate-200 bg-slate-100 p-0.5">
                        <button type="button" disabled={isMobileView || isRestrictedPendingTransport || exportLocked || savingId === transport.id} aria-pressed={exportPaymentDraft.mode === 'advance'} onClick={() => updateExportPaymentDraft(transport, { mode: 'advance' })} className={`rounded px-1.5 py-1 text-[9px] font-semibold disabled:cursor-not-allowed ${exportPaymentDraft.mode === 'advance' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'}`}>Adv</button>
                        <button type="button" disabled={isMobileView || isRestrictedPendingTransport || exportLocked || savingId === transport.id} aria-pressed={exportPaymentDraft.mode === 'paid'} onClick={() => updateExportPaymentDraft(transport, { mode: 'paid' })} className={`rounded px-1.5 py-1 text-[9px] font-semibold disabled:cursor-not-allowed ${exportPaymentDraft.mode === 'paid' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'}`}>Paid</button>
                      </div>
                      <DecimalInput aria-label="Export amount" value={exportPaymentDraft.amount} onChange={amount => updateExportPaymentDraft(transport, { amount })} disabled={isMobileView || isRestrictedPendingTransport || exportLocked || savingId === transport.id} className={`w-[72px] shrink-0 rounded px-1 py-1 text-right text-[11px] tabular-nums disabled:cursor-not-allowed ${exportLocked ? 'border-2 border-green-600 bg-green-50 text-green-800' : exportPaymentDraft.amount > 0 ? 'border-2 border-green-600 text-slate-900' : 'border border-slate-300 text-slate-900'}`} />
                    </div>
                  </td>}
                  <td className="px-2 py-2"><input aria-label="Payment notes" value={draft.notes} onChange={event => updateDraft(transport, { notes: event.target.value })} disabled={disablePendingPaymentFields} className="w-full min-w-[150px] rounded border border-slate-300 px-1.5 py-1 text-[11px] text-slate-900 disabled:cursor-not-allowed disabled:opacity-70" /></td>
                  <td className="px-0 py-2">
                    <select value={isOwnerOnlyStatusTab && !canManageOwnerOnlyStatusTransports ? transport.status : draft.status} onChange={event => updateDraft(transport, { status: event.target.value as TransportStatus })} disabled={isMobileView || isRestrictedPendingTransport || (isOwnerOnlyStatusTab && !canManageOwnerOnlyStatusTransports)} className={`w-[68px] rounded border px-1 py-1 text-[10px] font-semibold disabled:cursor-not-allowed disabled:opacity-70 ${statusSelectColor}`}>
                      <option value="DRAFT">Draft</option>
                      <option value="PENDING">Pending</option>
                      {activeStatus !== 'PENDING' && activeStatus !== 'FINANCE' && activeStatus !== 'PAID' && <option value="DELIVERY">Delivery</option>}
                      {activeStatus !== 'PENDING' && activeStatus !== 'DELIVERY' && activeStatus !== 'PAID' && <option value="FINANCE">Finance</option>}
                      {activeStatus !== 'DELIVERY' && activeStatus !== 'FINANCE' && <option value="PAID">Paid</option>}
                      {activeStatus !== 'PENDING' && activeStatus !== 'DELIVERY' && activeStatus !== 'FINANCE' && activeStatus !== 'PAID' && <option value="REJECTED">Rejected</option>}
                    </select>
                  </td>
                  <td className="px-0 py-2">
                    <button type="button" disabled={isMobileView || savingId === transport.id || !hasChanges || isRestrictedPendingTransport || (isOwnerOnlyStatusTab && !canManageOwnerOnlyStatusTransports)} onClick={() => void savePayment(transport)} className={`mx-auto block w-[56px] rounded px-1 py-1.5 text-[9px] font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50 ${submittedRow && !hasChanges ? 'bg-emerald-700 hover:bg-emerald-700' : 'bg-slate-900 hover:bg-slate-700'}`}>
                      {savingId === transport.id ? 'Saving...' : submittedRow && !hasChanges ? 'Submitted' : 'Submit'}
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {(serverPage.total > 0 || totalPages > 1) && (
        <div className="shrink-0 flex items-center justify-between rounded-b-lg border-t border-slate-200 bg-slate-50 px-4 py-2.5 text-xs text-slate-600">
          <span>
            {serverPage.total === 0 ? 0 : (currentPageNum - 1) * pageSize + 1} to {Math.min(currentPageNum * pageSize, serverPage.total)} of {serverPage.total} transports
          </span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={currentPageNum === 1}
              onClick={() => setCurrentPageNum(page => page - 1)}
              className="rounded border border-slate-200 bg-white px-2.5 py-1 disabled:opacity-40"
            >
              Prev
            </button>
            <span className="px-2 font-medium">{currentPageNum} / {totalPages}</span>
            <button
              type="button"
              disabled={currentPageNum === totalPages}
              onClick={() => setCurrentPageNum(page => page + 1)}
              className="rounded border border-slate-200 bg-white px-2.5 py-1 disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      )}
      </div>

      {printTransport && (
        <TransportPaymentBill
          transport={printTransport}
          draft={getDraft(printTransport)}
          clients={clients}
          transporters={transporters}
          billingFirmOptions={billingFirmOptions}
          currentUser={currentUser}
          onClose={() => setPrintTransport(null)}
        />
      )}

      <ConfirmationModal
        isOpen={Boolean(pendingEdit)}
        title="Leave payments and edit transport?"
        message="Unsaved changes in this payment row will be discarded. Continue to the transport edit screen?"
        confirmLabel="Edit Transport"
        variant="warning"
        onConfirm={() => void editTransport()}
        onCancel={() => setPendingEdit(null)}
      />
      <ConfirmationModal
        isOpen={Boolean(pendingUnloadCompletion)}
        title="Save details and complete transport?"
        message={pendingUnloadCompletion
          ? (
            <>
              Save received weight and unload date, then change <strong>{pendingUnloadCompletion.billNumber}</strong> status to{' '}
              <strong>{getUnloadCompletionStatus(pendingUnloadCompletion).toLowerCase().replace(/^\w/, letter => letter.toUpperCase())}</strong>? This will{' '}
              remove it from the pending tab.
            </>
          )
          : ''}
        confirmLabel={pendingUnloadCompletion && savingId === pendingUnloadCompletion.id ? 'Saving...' : 'Save and complete'}
        variant="primary"
        disabled={Boolean(savingId)}
        onConfirm={() => {
          if (pendingUnloadCompletion) {
            void saveUnloadDetails(pendingUnloadCompletion, getUnloadCompletionStatus(pendingUnloadCompletion));
          }
        }}
        onCancel={() => setPendingUnloadCompletion(null)}
      />
      <ConfirmationModal
        isOpen={Boolean(pendingGatepassToggle)}
        title={pendingGatepassToggle?.nextValue ? 'Mark Gate Pass as Paid?' : 'Mark Gate Pass as Unpaid?'}
        message={pendingGatepassToggle
          ? (
            <>
              Are you sure you want to mark the Gate Pass as{pendingGatepassToggle.nextValue ? ' Paid' : ' Unpaid'} for{' '}
              <strong>{pendingGatepassToggle.transport.billNumber}</strong>?
            </>
          )
          : ''}
        confirmLabel={pendingGatepassToggle && savingGatepassId === pendingGatepassToggle.transport.id
          ? 'Updating...'
          : pendingGatepassToggle?.nextValue ? 'Mark as Paid' : 'Mark as Unpaid'}
        variant={pendingGatepassToggle?.nextValue ? 'primary' : 'warning'}
        disabled={Boolean(savingGatepassId)}
        onConfirm={() => void confirmGatepassToggle()}
        onCancel={() => setPendingGatepassToggle(null)}
      />
    </div>
  );
};