import React, { useState, useEffect, useLayoutEffect, useCallback, useRef } from 'react';
import { useApp } from '../../context/AppContext';
import { Commodity, BusinessClient, Broker, Transporter, ClientType, ClientFlag, MasterEntityType } from '../../types';
import {
  Search,
  Plus,
  Edit2,
  Trash2,
  Eye,
  ExternalLink,
  Package,
  Building2,
  Users2,
  Truck,
  X,
  MapPin,
  FileText,
  Loader2,
  Phone,
  Info,
  Globe,
  RefreshCw,
  MoreVertical,
  Database,
  Copy,
  EyeOff
} from 'lucide-react';
import { ConfirmationModal } from '../common/ConfirmationModal';
import { shouldIgnoreShortcut } from '../common/keyboardShortcuts';
import { getClientFlagBadge, getClientTypeBadge, getClientTypeLabel } from '../../utils/formatters';
import { getImageSource } from '../../utils/images';
import { masterApi, MasterEntityCounts } from '../../api/master';

const clientFlagOptions: { value: ClientFlag; description: string }[] = [
  { value: 'good', description: 'Good Standing' },
  { value: 'neutral', description: 'Neutral/Unrated' },
  { value: 'bad', description: 'Slow Payer / Caution' },
  { value: 'unreasonable_claims', description: 'Weight Disputes' },
  { value: 'fraud', description: 'Payment Default / Risk' },
  { value: 'blacklisted', description: 'Do Not Transact' }
];

export const MasterDataScreen: React.FC = () => {
  const {
    currentUser,
    masterDataTab,
    setMasterDataTab,
    commodities,
    clients,
    brokers,
    transporters,
    orders,
    transports,
    showToast,
    navigate,
    masterAdd,
    masterUpdate,
    masterDelete,
    syncMasterCache,
    mobileMenuOpen,
  } = useApp();

  const isOwner = currentUser?.role === 'OWNER';
  const isLabour = currentUser?.role === 'LABOUR';

  // Global search input for current active tab
  const [searchTerm, setSearchTerm] = useState('');
  const [debouncedSearchTerm, setDebouncedSearchTerm] = useState('');
  const [isLoadingApi, setIsLoadingApi] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [openActionMenuId, setOpenActionMenuId] = useState<string | null>(null);
  const [actionMenuOpensUp, setActionMenuOpensUp] = useState(false);
  const [actionMenuMaxHeight, setActionMenuMaxHeight] = useState<number>();
  const [currentPageNum, setCurrentPageNum] = useState(1);
  const pageSize = 100;
  const [serverPage, setServerPage] = useState({ total: 0, totalPages: 1 });
  const [masterCounts, setMasterCounts] = useState<MasterEntityCounts | null>(null);
  const [visibleTransporterAccounts, setVisibleTransporterAccounts] = useState<Set<string>>(() => new Set());
  const searchInputRef = useRef<HTMLInputElement>(null);
  const addButtonRef = useRef<HTMLButtonElement>(null);
  const actionMenuTriggerRef = useRef<HTMLButtonElement | null>(null);
  const actionMenuRef = useRef<HTMLDivElement | null>(null);
  const actionMenuScrollRef = useRef<HTMLDivElement | null>(null);
  const listRequestId = useRef(0);

  const localMasterDataRef = useRef({ commodities, clients, brokers, transporters });
  localMasterDataRef.current = { commodities, clients, brokers, transporters };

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

  // Server-fetched datasets for live search/list query
  const [serverData, setServerData] = useState<{
    commodities?: Commodity[] | null;
    clients?: BusinessClient[] | null;
    brokers?: Broker[] | null;
    transporters?: Transporter[] | null;
  }>({});

  // Modals state
  const [commodityModalOpen, setCommodityModalOpen] = useState(false);
  const [editingCommodity, setEditingCommodity] = useState<Commodity | null>(null);
  const [commodityForm, setCommodityForm] = useState<{
    name: string;
    type: string;
    notes: string;
  }>({ name: '', type: 'Grain', notes: '' });

  const [clientModalOpen, setClientModalOpen] = useState(false);
  const [clientFlagMenuOpen, setClientFlagMenuOpen] = useState(false);
  const [editingClient, setEditingClient] = useState<BusinessClient | null>(null);
  const [clientForm, setClientForm] = useState<{
    name: string;
    address: string;
    city: string;
    pincode: string;
    contact_name: string;
    pri_contact: string;
    sec_contact: string;
    maan_no: string;
    type: ClientType;
    flag: ClientFlag;
    location_url: string;
    notes: string;
    profile_picture: string;
  }>({
    name: '',
    address: '',
    city: '',
    pincode: '',
    contact_name: '',
    pri_contact: '',
    sec_contact: '',
    maan_no: '',
    type: 'company' as ClientType,
    flag: 'neutral' as ClientFlag,
    location_url: '',
    notes: '',
    profile_picture: ''
  });

  const [brokerModalOpen, setBrokerModalOpen] = useState(false);
  const [editingBroker, setEditingBroker] = useState<Broker | null>(null);
  const [brokerForm, setBrokerForm] = useState<{
    name: string;
    phone_number: string;
    city: string;
    notes: string;
  }>({ name: '', phone_number: '', city: '', notes: '' });

  const [transporterModalOpen, setTransporterModalOpen] = useState(false);
  const [editingTransporter, setEditingTransporter] = useState<Transporter | null>(null);
  const [transporterForm, setTransporterForm] = useState<{
    name: string;
    agency: string;
    phone_number: string;
    city: string;
    transaction_type: string;
    account_number: string;
    account_name: string;
    bank: string;
    branch: string;
    ifsc_code: string;
    email: string;
    notes: string;
  }>({
    name: '',
    agency: '',
    phone_number: '',
    city: '',
    transaction_type: 'N',
    account_number: '',
    account_name: '',
    bank: '',
    branch: '',
    ifsc_code: '',
    email: '',
    notes: ''
  });

  // View Client Details Drawer
  const [selectedClientForDetails, setSelectedClientForDetails] = useState<BusinessClient | null>(null);

  // Deletion Confirmation
  const [deleteConfirmation, setDeleteConfirmation] = useState<{
    entity: MasterEntityType;
    id: string;
    name: string;
  } | null>(null);

  useEffect(() => {
    const handleShortcut = (event: KeyboardEvent) => {
      const addButton = addButtonRef.current;
      if (shouldIgnoreShortcut(event) || event.key.toLowerCase() !== 'n' || isLabour || !addButton
        || mobileMenuOpen || openActionMenuId || selectedClientForDetails || deleteConfirmation
        || commodityModalOpen || clientModalOpen || brokerModalOpen || transporterModalOpen || isSubmitting) return;
      event.preventDefault();
      addButton.click();
    };

    window.addEventListener('keydown', handleShortcut);
    return () => window.removeEventListener('keydown', handleShortcut);
  }, [isLabour, mobileMenuOpen, openActionMenuId, selectedClientForDetails, deleteConfirmation,
    commodityModalOpen, clientModalOpen, brokerModalOpen, transporterModalOpen, isSubmitting]);

  useEffect(() => {
    const handleShortcut = (event: KeyboardEvent) => {
      if (shouldIgnoreShortcut(event) || event.key !== '/' || mobileMenuOpen || openActionMenuId
        || selectedClientForDetails || deleteConfirmation || commodityModalOpen || clientModalOpen
        || brokerModalOpen || transporterModalOpen) return;
      event.preventDefault();
      searchInputRef.current?.focus();
    };

    window.addEventListener('keydown', handleShortcut);
    return () => window.removeEventListener('keydown', handleShortcut);
  }, [mobileMenuOpen, openActionMenuId, selectedClientForDetails, deleteConfirmation,
    commodityModalOpen, clientModalOpen, brokerModalOpen, transporterModalOpen]);

  useEffect(() => {
    const timeout = window.setTimeout(() => setDebouncedSearchTerm(searchTerm.trim()), 300);
    return () => window.clearTimeout(timeout);
  }, [searchTerm]);

  // Fetch one page of server-filtered results from /master/lst/.
  const fetchCurrentEntityData = useCallback(async () => {
    if (searchTerm.trim() !== debouncedSearchTerm) return;
    const requestId = ++listRequestId.current;
    setIsLoadingApi(true);
    setServerData(prev => ({ ...prev, [masterDataTab]: [] }));
    setServerPage({ total: 0, totalPages: 1 });
    try {
      const entityByTab: Record<typeof masterDataTab, MasterEntityType> = {
        commodities: 'commodity',
        clients: 'businessclient',
        brokers: 'broker',
        transporters: 'transporter'
      };
      const result = await masterApi.listPaginated<any>(
        entityByTab[masterDataTab],
        {},
        currentPageNum,
        pageSize,
        debouncedSearchTerm
      );
      if (requestId !== listRequestId.current) return;
      const results = result.results;
      const totalPages = Math.max(1, result.totalPages);
      setServerPage({ total: result.total, totalPages });
      if (currentPageNum > totalPages) {
        setCurrentPageNum(totalPages);
        return;
      }

      if (masterDataTab === 'commodities') {
        const normalizedRows = results.map(c => ({
          ...c,
          id: String(c.id || c._id),
          name: c.name || '',
          type: c.type || '',
          notes: c.notes || ''
        }));
        setServerData(prev => ({
          ...prev,
          commodities: normalizedRows
        }));
        syncMasterCache('commodity', normalizedRows);
      } else if (masterDataTab === 'clients') {
        const normalizedRows = results.map(c => ({
          ...c,
          id: String(c.id || c._id),
          name: c.name || '',
          address: c.address || '',
          city: c.city || '',
          pincode: c.pincode || '',
          maan_no: c.maan_no || '',
          contact_name: c.contact_name || '',
          pri_contact: c.pri_contact || '',
          sec_contact: c.sec_contact || '',
          type: c.type || 'COMPANY',
          flag: c.flag || 'NEUTRAL',
          location_url: c.location_url || '',
          profile_picture: c.profile_picture || c.image || null,
          notes: c.notes || ''
        }));
        setServerData(prev => ({
          ...prev,
          clients: normalizedRows
        }));
        syncMasterCache('businessclient', normalizedRows);
      } else if (masterDataTab === 'brokers') {
        const normalizedRows = results.map(b => ({
          ...b,
          id: String(b.id || b._id),
          name: b.name || '',
          phone_number: b.phone_number || b.phone || '',
          phone: b.phone_number || b.phone || '',
          city: b.city || '',
          notes: b.notes || ''
        }));
        setServerData(prev => ({
          ...prev,
          brokers: normalizedRows
        }));
        syncMasterCache('broker', normalizedRows);
      } else {
        const normalizedRows = results.map(t => ({
          ...t,
          id: String(t.id || t._id),
          name: t.name || '',
          agency: t.agency || '',
          phone_number: t.phone_number || t.phone || '',
          phone: t.phone_number || t.phone || '',
          city: t.city || '',
          notes: t.notes || ''
        }));
        setServerData(prev => ({
          ...prev,
          transporters: normalizedRows
        }));
        syncMasterCache('transporter', normalizedRows);
      }
    } catch (err) {
      if (requestId !== listRequestId.current) return;
      console.warn('Failed querying master API:', err);
      showToast('Failed to load master data', 'error');
      if (debouncedSearchTerm) return;
      const localData = localMasterDataRef.current;
      const localRows = masterDataTab === 'commodities'
        ? localData.commodities
        : masterDataTab === 'clients'
          ? localData.clients
          : masterDataTab === 'brokers'
            ? localData.brokers
            : localData.transporters;
      const totalPages = Math.max(1, Math.ceil(localRows.length / pageSize));
      if (currentPageNum > totalPages) setCurrentPageNum(totalPages);
      setServerPage({ total: localRows.length, totalPages });
      setServerData(prev => ({ ...prev, [masterDataTab]: null }));
    } finally {
      if (requestId === listRequestId.current) setIsLoadingApi(false);
    }
  }, [masterDataTab, currentPageNum, pageSize, searchTerm, debouncedSearchTerm, syncMasterCache, showToast]);

  useEffect(() => {
    void fetchCurrentEntityData();
    return () => { listRequestId.current += 1; };
  }, [fetchCurrentEntityData]);

  const fetchMasterCounts = useCallback(async () => {
    try {
      setMasterCounts(await masterApi.getCounts());
    } catch (err) {
      console.error('Failed to load master data counts:', err);
      showToast('Failed to load master data counts', 'error');
    }
  }, [showToast]);

  useEffect(() => {
    void fetchMasterCounts();
  }, [fetchMasterCounts]);

  const start = (currentPageNum - 1) * pageSize;
  const displayedCommodities = serverData.commodities ?? commodities.slice(start, start + pageSize);
  const displayedClients = serverData.clients ?? clients.slice(start, start + pageSize);
  const displayedBrokers = serverData.brokers ?? brokers.slice(start, start + pageSize);
  const displayedTransporters = serverData.transporters ?? transporters.slice(start, start + pageSize);

  const updateSearch = (value: string) => {
    if (value === searchTerm && currentPageNum === 1) return;
    listRequestId.current += 1;
    setIsLoadingApi(true);
    setServerData(prev => ({ ...prev, [masterDataTab]: [] }));
    setServerPage({ total: 0, totalPages: 1 });
    setSearchTerm(value);
    setCurrentPageNum(1);
  };

  const switchTab = (tab: typeof masterDataTab) => {
    if (tab === masterDataTab && !searchTerm && currentPageNum === 1) return;
    listRequestId.current += 1;
    setIsLoadingApi(true);
    setServerData(prev => ({ ...prev, [tab]: [] }));
    setServerPage({ total: 0, totalPages: 1 });
    setMasterDataTab(tab);
    setSearchTerm('');
    setDebouncedSearchTerm('');
    setCurrentPageNum(1);
  };

  useEffect(() => {
    const handleShortcut = (event: KeyboardEvent) => {
      if (shouldIgnoreShortcut(event) || !['1', '2', '3', '4'].includes(event.key)
        || mobileMenuOpen || openActionMenuId || selectedClientForDetails || deleteConfirmation
        || commodityModalOpen || clientModalOpen || brokerModalOpen || transporterModalOpen) return;
      event.preventDefault();
      const tabs: typeof masterDataTab[] = ['commodities', 'clients', 'brokers', 'transporters'];
      switchTab(tabs[Number(event.key) - 1]);
    };

    window.addEventListener('keydown', handleShortcut);
    return () => window.removeEventListener('keydown', handleShortcut);
  }, [masterDataTab, searchTerm, currentPageNum, mobileMenuOpen, openActionMenuId,
    selectedClientForDetails, deleteConfirmation, commodityModalOpen, clientModalOpen,
    brokerModalOpen, transporterModalOpen]);

  const copyTransporterDetail = async (value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      showToast(`${label} copied`, 'success');
    } catch (error) {
      showToast(error instanceof Error ? `Could not copy ${label.toLowerCase()}: ${error.message}` : `Could not copy ${label.toLowerCase()}`, 'error');
    }
  };

  const searchPlaceholder = {
    commodities: 'Search commodities...',
    clients: 'Search clients & godowns...',
    brokers: 'Search brokers...',
    transporters: 'Search transporters...'
  }[masterDataTab];

  // --- Handlers for Commodities ---
  const handleOpenCommodityModal = (item?: Commodity) => {
    if (item) {
      setEditingCommodity(item);
      setCommodityForm({
        name: item.name,
        type: item.type || 'Grain',
        notes: item.notes || ''
      });
    } else {
      setEditingCommodity(null);
      setCommodityForm({ name: '', type: 'Grain', notes: '' });
    }
    setCommodityModalOpen(true);
  };

  const handleSaveCommodity = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!commodityForm.name.trim()) {
      showToast('Commodity name is required', 'error');
      return;
    }
    setIsSubmitting(true);
    try {
      const content = {
        name: commodityForm.name.trim(),
        type: commodityForm.type.trim(),
        notes: commodityForm.notes.trim()
      };
      if (editingCommodity) {
        await masterUpdate('commodity', editingCommodity.id, content);
      } else {
        await masterAdd('commodity', content);
        void fetchMasterCounts();
      }
      setCommodityModalOpen(false);
      fetchCurrentEntityData();
    } catch (err: any) {
      showToast(err.message || 'Failed to save commodity', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  // --- Handlers for Business Clients ---
  const handleOpenClientModal = (item?: BusinessClient) => {
    if (item) {
      setEditingClient(item);
      setClientForm({
        name: item.name,
        address: item.address,
        city: item.city,
        pincode: item.pincode,
        contact_name: item.contact_name || '',
        pri_contact: item.pri_contact || '',
        sec_contact: item.sec_contact || '',
        maan_no: item.maan_no || '',
        type: (item.type || 'company').toLowerCase() as ClientType,
        flag: (item.flag || 'neutral').toLowerCase() as ClientFlag,
        location_url: item.location_url || '',
        notes: item.notes || '',
        profile_picture: item.profile_picture || item.image || ''
      });
    } else {
      setEditingClient(null);
      setClientForm({
        name: '',
        address: '',
        city: '',
        pincode: '',
        contact_name: '',
        pri_contact: '',
        sec_contact: '',
        maan_no: '',
        type: 'company' as ClientType,
        flag: 'neutral' as ClientFlag,
        location_url: '',
        notes: '',
        profile_picture: ''
      });
    }
    setClientModalOpen(true);
  };

  const handleSaveClient = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clientForm.name.trim()) {
      showToast('Client name is required', 'error');
      return;
    }
    setIsSubmitting(true);
    try {
      const isMyFirm = String(clientForm.type).toLowerCase() === 'my_firm';
      const originalProfilePicture = editingClient?.profile_picture || editingClient?.image || '';
      const profilePictureChanged = clientForm.profile_picture !== originalProfilePicture;
      const content = {
        name: clientForm.name.trim(),
        address: clientForm.address.trim(),
        city: clientForm.city.trim(),
        pincode: clientForm.pincode.trim(),
        contact_name: clientForm.contact_name.trim(),
        pri_contact: clientForm.pri_contact.trim(),
        sec_contact: clientForm.sec_contact.trim(),
        maan_no: clientForm.maan_no.trim(),
        type: String(clientForm.type || 'company').toLowerCase() as ClientType,
        flag: String(clientForm.flag || 'neutral').toLowerCase() as ClientFlag,
        location_url: clientForm.location_url.trim(),
        notes: clientForm.notes.trim(),
        ...(isMyFirm && (!editingClient || profilePictureChanged)
          ? { profile_picture: clientForm.profile_picture || null }
          : {})
      };
      if (editingClient) {
        await masterUpdate('businessclient', editingClient.id, content);
      } else {
        await masterAdd('businessclient', content);
        void fetchMasterCounts();
      }
      setClientModalOpen(false);
      fetchCurrentEntityData();
    } catch (err: any) {
      showToast(err.message || 'Failed to save client', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  // --- Handlers for Brokers ---
  const handleOpenBrokerModal = (item?: Broker) => {
    if (item) {
      setEditingBroker(item);
      setBrokerForm({
        name: item.name,
        phone_number: item.phone_number || (item as any).phone || '',
        city: item.city || '',
        notes: item.notes || ''
      });
    } else {
      setEditingBroker(null);
      setBrokerForm({ name: '', phone_number: '', city: '', notes: '' });
    }
    setBrokerModalOpen(true);
  };

  const handleSaveBroker = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!brokerForm.name.trim()) {
      showToast('Broker name is required', 'error');
      return;
    }
    setIsSubmitting(true);
    try {
      // Exactly matching ENTITY_FIELDS: name, phone_number, city, notes
      const content = {
        name: brokerForm.name.trim(),
        phone_number: brokerForm.phone_number.trim(),
        city: brokerForm.city.trim(),
        notes: brokerForm.notes.trim()
      };
      if (editingBroker) {
        await masterUpdate('broker', editingBroker.id, content);
      } else {
        await masterAdd('broker', content);
        void fetchMasterCounts();
      }
      setBrokerModalOpen(false);
      fetchCurrentEntityData();
    } catch (err: any) {
      showToast(err.message || 'Failed to save broker', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  // --- Handlers for Transporters ---
  const handleOpenTransporterModal = (item?: Transporter) => {
    if (item) {
      setEditingTransporter(item);
      setTransporterForm({
        name: item.name,
        agency: item.agency || '',
        phone_number: item.phone_number || (item as any).phone || '',
        city: item.city || '',
        transaction_type: item.transaction_type || 'N',
        account_number: item.account_number || '',
        account_name: item.account_name || '',
        bank: item.bank || '',
        branch: item.branch || '',
        ifsc_code: item.ifsc_code || '',
        email: item.email || '',
        notes: item.notes || ''
      });
    } else {
      setEditingTransporter(null);
      setTransporterForm({
        name: '',
        agency: '',
        phone_number: '',
        city: '',
        transaction_type: 'N',
        account_number: '',
        account_name: '',
        bank: '',
        branch: '',
        ifsc_code: '',
        email: '',
        notes: ''
      });
    }
    setTransporterModalOpen(true);
  };

  const handleSaveTransporter = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!transporterForm.name.trim()) {
      showToast('Transporter name is required', 'error');
      return;
    }
    setIsSubmitting(true);
    try {
      const content = {
        name: transporterForm.name.trim(),
        agency: transporterForm.agency.trim(),
        phone_number: transporterForm.phone_number.trim(),
        city: transporterForm.city.trim(),
        transaction_type: transporterForm.transaction_type.trim() || 'N',
        account_number: transporterForm.account_number.trim(),
        account_name: transporterForm.account_name.trim(),
        bank: transporterForm.bank.trim(),
        branch: transporterForm.branch.trim(),
        ifsc_code: transporterForm.ifsc_code.trim(),
        email: transporterForm.email.trim(),
        notes: transporterForm.notes.trim()
      };
      if (editingTransporter) {
        await masterUpdate('transporter', editingTransporter.id, content);
      } else {
        await masterAdd('transporter', content);
        void fetchMasterCounts();
      }
      setTransporterModalOpen(false);
      fetchCurrentEntityData();
    } catch (err: any) {
      showToast(err.message || 'Failed to save transporter', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  // --- Delete confirmation execution ---
  const handleConfirmDelete = async () => {
    if (!deleteConfirmation) return;
    const { entity, id } = deleteConfirmation;
    try {
      await masterDelete(entity, id);
      setDeleteConfirmation(null);
      fetchCurrentEntityData();
      void fetchMasterCounts();
    } catch (err: any) {
      showToast(err.message || 'Failed to delete record', 'error');
    }
  };

  const toggleActionMenu = (id: string, event: React.MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation();
    if (openActionMenuId === id) {
      setOpenActionMenuId(null);
      return;
    }

    actionMenuTriggerRef.current = event.currentTarget;
    setActionMenuOpensUp(false);
    setActionMenuMaxHeight(undefined);
    setOpenActionMenuId(id);
  };

  return (
    <div className="flex flex-1 min-h-0 flex-col gap-5">
      {/* Header & Master Data Segmented Navigation */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="flex items-center gap-2 text-xl font-bold text-slate-900 tracking-tight"><Database className="h-5 w-5 text-blue-600" />Master Data</h1>
            {/* <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-emerald-50 text-emerald-700 border border-emerald-200">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
              API Synced
            </span> */}
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Maintain commodities, commercial clients, godowns, brokers, and logistics partners.
          </p>
        </div>

        {/* Tab Switcher Segmented Control */}
        <div className="inline-flex p-1 bg-slate-200/80 rounded-xl shadow-2xs self-start sm:self-auto overflow-x-auto max-w-full">
          <button
            type="button"
            onClick={() => switchTab('commodities')}
            className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
              masterDataTab === 'commodities'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Package className="w-3.5 h-3.5" />
            Commodities ({masterCounts?.commodity ?? '—'})
          </button>
          <button
            type="button"
            onClick={() => switchTab('clients')}
            className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
              masterDataTab === 'clients'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Building2 className="w-3.5 h-3.5" />
            Clients & Godowns ({masterCounts?.businessclient ?? '—'})
          </button>
          <button
            type="button"
            onClick={() => switchTab('brokers')}
            className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
              masterDataTab === 'brokers'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Users2 className="w-3.5 h-3.5" />
            Brokers ({masterCounts?.broker ?? '—'})
          </button>
          <button
            type="button"
            onClick={() => switchTab('transporters')}
            className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
              masterDataTab === 'transporters'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Truck className="w-3.5 h-3.5" />
            Transporters ({masterCounts?.transporter ?? '—'})
          </button>
        </div>
      </div>

      {/* Main Action Bar: Search, Refresh, Add Record */}
      <div className="bg-white p-3.5 rounded-xl border border-slate-200 shadow-2xs space-y-3">
        <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
          <div className="flex flex-1 flex-wrap items-center gap-2.5">
            {/* Quick search input */}
            <div className="relative flex-1 min-w-[220px]">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                ref={searchInputRef}
                type="text"
                value={searchTerm}
                onChange={(e) => updateSearch(e.target.value)}
                placeholder={searchPlaceholder}
                className="w-full pl-9 pr-8 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 text-slate-900"
              />
              {isLoadingApi && (
                <Loader2 className="w-3.5 h-3.5 text-blue-500 animate-spin absolute right-3 top-1/2 -translate-y-1/2" />
              )}
            </div>

            {searchTerm && (
              <button
                type="button"
                onClick={() => updateSearch('')}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
                title="Clear search"
              >
                <X className="w-3.5 h-3.5" />
                Clear
              </button>
            )}

            {/* Manual Refresh */}
            <button
              type="button"
              onClick={() => {
                void fetchCurrentEntityData();
                void fetchMasterCounts();
              }}
              disabled={isLoadingApi}
              className="inline-flex items-center gap-1 px-2 py-1.5 text-xs text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
              title="Refresh from server"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoadingApi ? 'animate-spin' : ''}`} />
            </button>
          </div>

          {/* Action button */}
          {!isLabour && (
            <div className="shrink-0">
              {masterDataTab === 'commodities' && (
                <button
                  ref={addButtonRef}
                  type="button"
                  aria-keyshortcuts="N"
                  title="Add commodity (N)"
                  onClick={() => handleOpenCommodityModal()}
                  className="w-full md:w-auto inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-semibold shadow-xs cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Commodity
                </button>
              )}
              {masterDataTab === 'clients' && (
                <button
                  ref={addButtonRef}
                  type="button"
                  aria-keyshortcuts="N"
                  title="Add client or godown (N)"
                  onClick={() => handleOpenClientModal()}
                  className="w-full md:w-auto inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-semibold shadow-xs cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Client / Godown
                </button>
              )}
              {masterDataTab === 'brokers' && (
                <button
                  ref={addButtonRef}
                  type="button"
                  aria-keyshortcuts="N"
                  title="Add broker (N)"
                  onClick={() => handleOpenBrokerModal()}
                  className="w-full md:w-auto inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-semibold shadow-xs cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Broker
                </button>
              )}
              {masterDataTab === 'transporters' && (
                <button
                  ref={addButtonRef}
                  type="button"
                  aria-keyshortcuts="N"
                  title="Add transporter (N)"
                  onClick={() => handleOpenTransporterModal()}
                  className="w-full md:w-auto inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-semibold shadow-xs cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Transporter
                </button>
              )}
            </div>
          )}
        </div>

      </div>

      {/* TAB 1: COMMODITIES TABLE */}
      {masterDataTab === 'commodities' && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden flex flex-1 min-h-0 flex-col">
          <div ref={actionMenuScrollRef} className="flex-1 min-h-0 overflow-auto">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 z-10 bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold uppercase tracking-wider">
                <tr>
                  <th className="px-4 py-3">Commodity Name</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3">Notes</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {displayedCommodities.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-8 text-center text-slate-500">
                      {isLoadingApi ? (
                        <div className="flex items-center justify-center gap-2 text-slate-400">
                          <Loader2 className="w-4 h-4 animate-spin" />
                          Searching commodities...
                        </div>
                      ) : (
                        'No commodities found matching criteria.'
                      )}
                    </td>
                  </tr>
                ) : (
                displayedCommodities.map((item) => {
                  return (
                      <tr key={item.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="px-4 py-3 font-semibold text-slate-900">
                          {item.name}
                        </td>
                        <td className="px-4 py-3">
                          <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium bg-slate-100 text-slate-700">
                            {item.type}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-slate-500 max-w-xs truncate">
                          {item.notes || '-'}
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <div className="relative inline-block text-left">
                            <button
                              type="button"
                              onClick={(e) => toggleActionMenu(`com-${item.id}`, e)}
                              className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-white/80 rounded-lg border border-slate-200/60 shadow-2xs transition-colors cursor-pointer"
                              title="Commodity Options"
                            >
                              <MoreVertical className="w-4 h-4" />
                            </button>

                            {openActionMenuId === `com-${item.id}` && (
                              <>
                                <div
                                  className="fixed inset-0 z-20 cursor-default"
                                  onClick={() => setOpenActionMenuId(null)}
                                />
                                <div
                                  ref={actionMenuRef}
                                  style={actionMenuMaxHeight === undefined ? undefined : { maxHeight: actionMenuMaxHeight }}
                                  className={`absolute right-0 ${actionMenuOpensUp ? 'bottom-full mb-1' : 'top-full mt-1'} w-44 overflow-y-auto bg-white rounded-xl shadow-xl border border-slate-200 py-1.5 z-30 animate-in fade-in zoom-in-95 duration-100 text-left`}
                                >
                                  {!isLabour && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setOpenActionMenuId(null);
                                        handleOpenCommodityModal(item);
                                      }}
                                      className="w-full flex items-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 hover:text-slate-900 cursor-pointer"
                                    >
                                      <Edit2 className="w-3.5 h-3.5 text-slate-400" />
                                      <span>Edit Commodity</span>
                                    </button>
                                  )}
                                  {isOwner && (
                                    <>
                                      {!isLabour && <div className="my-1 border-t border-slate-100" />}
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setOpenActionMenuId(null);
                                          setDeleteConfirmation({ entity: 'commodity', id: item.id, name: item.name });
                                        }}
                                        className="w-full flex items-center gap-2 px-3 py-2 text-xs font-medium text-red-600 hover:bg-red-50 cursor-pointer"
                                      >
                                        <Trash2 className="w-3.5 h-3.5 text-red-500" />
                                        <span>Delete Commodity</span>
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
        </div>
      )}

      {/* TAB 2: CLIENTS TABLE */}
      {masterDataTab === 'clients' && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden flex flex-1 min-h-0 flex-col">
          <div ref={actionMenuScrollRef} className="flex-1 min-h-0 overflow-auto">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 z-10 bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold uppercase tracking-wider">
                <tr>
                  <th className="px-4 py-3">Client / Godown</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3">Flag</th>
                  <th className="px-4 py-3">Address</th>
                  <th className="px-4 py-3">Contact</th>
                  <th className="px-4 py-3">Maan No.</th>
                  <th className="px-4 py-3">Notes</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {displayedClients.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-8 text-center text-slate-500">
                      {isLoadingApi ? (
                        <div className="flex items-center justify-center gap-2 text-slate-400">
                          <Loader2 className="w-4 h-4 animate-spin" />
                          Searching clients...
                        </div>
                      ) : (
                        'No clients found matching filters.'
                      )}
                    </td>
                  </tr>
                ) : (
                  displayedClients.map((client) => {
                    const badge = getClientFlagBadge(client.flag);
                    const typeBadge = getClientTypeBadge(client.type);
                    return (
                      <tr key={client.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="px-4 py-3">
                          <button
                            type="button"
                            onClick={() => setSelectedClientForDetails(client)}
                            className="block max-w-[240px] whitespace-normal break-words font-semibold text-slate-900 hover:text-blue-600 text-left cursor-pointer"
                            title={client.name}
                          >
                            {client.name}
                          </button>
                        </td>
                        <td className="px-4 py-3">
                          <span className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium border ${typeBadge.bg} ${typeBadge.text} ${typeBadge.border}`}>
                            {getClientTypeLabel(client.type)}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <span className={`inline-flex items-center px-2 py-0.5 rounded text-[10px] font-medium border ${badge.bg} ${badge.text} ${badge.border}`}>
                            {badge.label}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-slate-600 max-w-xs">
                          <div className="flex items-center gap-2">
                            {client.location_url && (
                              <a
                                href={client.location_url}
                                target="_blank"
                                rel="noopener noreferrer"
                                aria-label={`Open location for ${client.name}`}
                                title="Open location"
                                className="inline-flex shrink-0 items-center rounded-full border border-blue-200 bg-blue-50 p-1.5 text-blue-600 shadow-sm transition-colors hover:border-blue-300 hover:bg-blue-100 hover:text-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-1"
                              >
                                <MapPin className="w-3.5 h-3.5" />
                              </a>
                            )}
                            <div className="min-w-0">
                              <span className="block max-w-[240px] whitespace-normal break-words" title={client.address || undefined}>
                                {client.address || '-'}
                              </span>
                              <div className="mt-1 text-[11px] text-slate-500 whitespace-nowrap">
                                {client.city} {client.pincode && `· ${client.pincode}`}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-slate-600 whitespace-nowrap">
                          <div title={client.contact_name || undefined}>
                            {client.contact_name
                              ? client.contact_name.length > 13
                                ? `${client.contact_name.slice(0, 13)}...`
                                : client.contact_name
                              : '-'}
                          </div>
                          <div>{client.pri_contact || '-'}</div>
                          <div>{client.sec_contact || '-'}</div>
                        </td>
                        <td className="px-4 py-3 text-slate-600">{client.maan_no || '-'}</td>
                        <td className="px-4 py-3 text-slate-500 max-w-[160px] truncate">
                          {client.notes || '-'}
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <div className="relative inline-block text-left">
                            <button
                              type="button"
                              onClick={(e) => toggleActionMenu(`cli-${client.id}`, e)}
                              className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-white/80 rounded-lg border border-slate-200/60 shadow-2xs transition-colors cursor-pointer"
                              title="Client Options"
                            >
                              <MoreVertical className="w-4 h-4" />
                            </button>

                            {openActionMenuId === `cli-${client.id}` && (
                              <>
                                <div
                                  className="fixed inset-0 z-20 cursor-default"
                                  onClick={() => setOpenActionMenuId(null)}
                                />
                                <div
                                  ref={actionMenuRef}
                                  style={actionMenuMaxHeight === undefined ? undefined : { maxHeight: actionMenuMaxHeight }}
                                  className={`absolute right-0 ${actionMenuOpensUp ? 'bottom-full mb-1' : 'top-full mt-1'} w-48 overflow-y-auto bg-white rounded-xl shadow-xl border border-slate-200 py-1.5 z-30 animate-in fade-in zoom-in-95 duration-100 text-left`}
                                >
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setOpenActionMenuId(null);
                                      setSelectedClientForDetails(client);
                                    }}
                                    className="w-full flex items-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 hover:text-blue-600 cursor-pointer"
                                  >
                                    <Eye className="w-3.5 h-3.5 text-slate-400" />
                                    <span>View Details</span>
                                  </button>

                                  {!isLabour && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setOpenActionMenuId(null);
                                        handleOpenClientModal(client);
                                      }}
                                      className="w-full flex items-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 hover:text-slate-900 cursor-pointer"
                                    >
                                      <Edit2 className="w-3.5 h-3.5 text-slate-400" />
                                      <span>Edit Client</span>
                                    </button>
                                  )}

                                  {isOwner && (
                                    <>
                                      <div className="my-1 border-t border-slate-100" />
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setOpenActionMenuId(null);
                                          setDeleteConfirmation({ entity: 'businessclient', id: client.id, name: client.name });
                                        }}
                                        className="w-full flex items-center gap-2 px-3 py-2 text-xs font-medium text-red-600 hover:bg-red-50 cursor-pointer"
                                      >
                                        <Trash2 className="w-3.5 h-3.5 text-red-500" />
                                        <span>Delete Client</span>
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
        </div>
      )}

      {/* TAB 3: BROKERS TABLE (Strictly: name, phone_number, city, notes) */}
      {masterDataTab === 'brokers' && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden flex flex-1 min-h-0 flex-col">
          <div ref={actionMenuScrollRef} className="flex-1 min-h-0 overflow-auto">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 z-10 bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold uppercase tracking-wider">
                <tr>
                  <th className="px-4 py-3">Broker Name</th>
                  <th className="px-4 py-3">Phone Number</th>
                  <th className="px-4 py-3">City / Market</th>
                  <th className="px-4 py-3">Notes</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {displayedBrokers.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-slate-500">
                      {isLoadingApi ? (
                        <div className="flex items-center justify-center gap-2 text-slate-400">
                          <Loader2 className="w-4 h-4 animate-spin" />
                          Searching brokers...
                        </div>
                      ) : (
                        'No brokers found.'
                      )}
                    </td>
                  </tr>
                ) : (
                  displayedBrokers.map((broker) => {
                    const phone = broker.phone_number || (broker as any).phone || '-';
                    return (
                      <tr key={broker.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="px-4 py-3 font-semibold text-slate-900">{broker.name}</td>
                        <td className="px-4 py-3 text-slate-600 font-mono">{phone}</td>
                        <td className="px-4 py-3 text-slate-600">{broker.city || '-'}</td>
                        <td className="px-4 py-3 text-slate-500 max-w-xs truncate">
                          {broker.notes || '-'}
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <div className="relative inline-block text-left">
                            <button
                              type="button"
                              onClick={(e) => toggleActionMenu(`brk-${broker.id}`, e)}
                              className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-white/80 rounded-lg border border-slate-200/60 shadow-2xs transition-colors cursor-pointer"
                              title="Broker Options"
                            >
                              <MoreVertical className="w-4 h-4" />
                            </button>

                            {openActionMenuId === `brk-${broker.id}` && (
                              <>
                                <div
                                  className="fixed inset-0 z-20 cursor-default"
                                  onClick={() => setOpenActionMenuId(null)}
                                />
                                <div
                                  ref={actionMenuRef}
                                  style={actionMenuMaxHeight === undefined ? undefined : { maxHeight: actionMenuMaxHeight }}
                                  className={`absolute right-0 ${actionMenuOpensUp ? 'bottom-full mb-1' : 'top-full mt-1'} w-44 overflow-y-auto bg-white rounded-xl shadow-xl border border-slate-200 py-1.5 z-30 animate-in fade-in zoom-in-95 duration-100 text-left`}
                                >
                                  {!isLabour && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setOpenActionMenuId(null);
                                        handleOpenBrokerModal(broker);
                                      }}
                                      className="w-full flex items-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 hover:text-slate-900 cursor-pointer"
                                    >
                                      <Edit2 className="w-3.5 h-3.5 text-slate-400" />
                                      <span>Edit Broker</span>
                                    </button>
                                  )}

                                  {isOwner && (
                                    <>
                                      {!isLabour && <div className="my-1 border-t border-slate-100" />}
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setOpenActionMenuId(null);
                                          setDeleteConfirmation({ entity: 'broker', id: broker.id, name: broker.name });
                                        }}
                                        className="w-full flex items-center gap-2 px-3 py-2 text-xs font-medium text-red-600 hover:bg-red-50 cursor-pointer"
                                      >
                                        <Trash2 className="w-3.5 h-3.5 text-red-500" />
                                        <span>Delete Broker</span>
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
        </div>
      )}

      {/* TAB 4: TRANSPORTERS TABLE */}
      {masterDataTab === 'transporters' && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden flex flex-1 min-h-0 flex-col">
          <div ref={actionMenuScrollRef} className="flex-1 min-h-0 overflow-auto">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 z-10 bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold uppercase tracking-wider">
                <tr>
                  <th className="px-4 py-3">Transporter Name</th>
                  <th className="px-4 py-3">Bank Details</th>
                  <th className="px-4 py-3">Account Details</th>
                  <th className="px-4 py-3">Phone Number</th>
                  <th className="px-4 py-3">City</th>
                  <th className="px-4 py-3">Notes</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {displayedTransporters.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-slate-500">
                      {isLoadingApi ? (
                        <div className="flex items-center justify-center gap-2 text-slate-400">
                          <Loader2 className="w-4 h-4 animate-spin" />
                          Searching transporters...
                        </div>
                      ) : (
                        'No transporters found.'
                      )}
                    </td>
                  </tr>
                ) : (
                  displayedTransporters.map((trp) => {
                    const phone = trp.phone_number || (trp as any).phone || '-';
                    const accountNumber = trp.account_number || '';
                    const ifscCode = trp.ifsc_code || '';
                    const email = trp.email || '';
                    const accountVisible = visibleTransporterAccounts.has(trp.id);
                    const maskedAccountNumber = accountNumber.length > 4
                      ? `${'•'.repeat(accountNumber.length - 4)}${accountNumber.slice(-4)}`
                      : accountNumber;
                    return (
                      <tr key={trp.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="px-4 py-3">
                          <div className="font-semibold text-slate-900">{trp.name}</div>
                          {trp.agency && <div className="mt-0.5 text-[11px] font-medium text-slate-500">{trp.agency}</div>}
                        </td>
                        <td className="px-4 py-3 text-slate-600">
                          <div className="font-medium text-slate-800">{trp.bank || '-'}</div>
                          {trp.branch && <div className="mt-0.5">{trp.branch}</div>}
                          {ifscCode && (
                            <div className="mt-1 flex items-center gap-1.5 font-mono">
                              <span>{ifscCode}</span>
                              <button
                                type="button"
                                onClick={() => copyTransporterDetail(ifscCode, 'IFSC code')}
                                className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                                title="Copy IFSC code"
                                aria-label={`Copy IFSC code for ${trp.name}`}
                              >
                                <Copy className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 text-slate-600">
                          <div className="font-medium text-slate-800">{trp.account_name || '-'}</div>
                          {accountNumber && (
                            <div className="mt-0.5 flex items-center gap-1.5 font-mono">
                              <span>{accountVisible ? accountNumber : maskedAccountNumber}</span>
                              <button
                                type="button"
                                onClick={() => setVisibleTransporterAccounts(current => {
                                  const next = new Set(current);
                                  if (next.has(trp.id)) next.delete(trp.id);
                                  else next.add(trp.id);
                                  return next;
                                })}
                                className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                                title={accountVisible ? 'Hide account number' : 'Show account number'}
                                aria-label={`${accountVisible ? 'Hide' : 'Show'} account number for ${trp.name}`}
                              >
                                {accountVisible ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                              </button>
                              <button
                                type="button"
                                onClick={() => copyTransporterDetail(accountNumber, 'Account number')}
                                className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                                title="Copy account number"
                                aria-label={`Copy account number for ${trp.name}`}
                              >
                                <Copy className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          )}
                          {email && (
                            <div className="mt-1 flex items-center gap-1.5">
                              <span className="max-w-[12rem] truncate">{email}</span>
                              <button
                                type="button"
                                onClick={() => copyTransporterDetail(email, 'Email')}
                                className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                                title="Copy email"
                                aria-label={`Copy email for ${trp.name}`}
                              >
                                <Copy className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 text-slate-600 font-mono">{phone}</td>
                        <td className="px-4 py-3 text-slate-600">{trp.city || '-'}</td>
                        <td className="px-4 py-3 text-slate-500 max-w-xs truncate">{trp.notes || '-'}</td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <div className="relative inline-block text-left">
                            <button
                              type="button"
                              onClick={(e) => toggleActionMenu(`trp-${trp.id}`, e)}
                              className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-white/80 rounded-lg border border-slate-200/60 shadow-2xs transition-colors cursor-pointer"
                              title="Transporter Options"
                            >
                              <MoreVertical className="w-4 h-4" />
                            </button>

                            {openActionMenuId === `trp-${trp.id}` && (
                              <>
                                <div
                                  className="fixed inset-0 z-20 cursor-default"
                                  onClick={() => setOpenActionMenuId(null)}
                                />
                                <div
                                  ref={actionMenuRef}
                                  style={actionMenuMaxHeight === undefined ? undefined : { maxHeight: actionMenuMaxHeight }}
                                  className={`absolute right-0 ${actionMenuOpensUp ? 'bottom-full mb-1' : 'top-full mt-1'} w-48 overflow-y-auto bg-white rounded-xl shadow-xl border border-slate-200 py-1.5 z-30 animate-in fade-in zoom-in-95 duration-100 text-left`}
                                >
                                  {!isLabour && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setOpenActionMenuId(null);
                                        handleOpenTransporterModal(trp);
                                      }}
                                      className="w-full flex items-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 hover:text-slate-900 cursor-pointer"
                                    >
                                      <Edit2 className="w-3.5 h-3.5 text-slate-400" />
                                      <span>Edit Transporter</span>
                                    </button>
                                  )}

                                  {isOwner && (
                                    <>
                                      {!isLabour && <div className="my-1 border-t border-slate-100" />}
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setOpenActionMenuId(null);
                                          setDeleteConfirmation({ entity: 'transporter', id: trp.id, name: trp.name });
                                        }}
                                        className="w-full flex items-center gap-2 px-3 py-2 text-xs font-medium text-red-600 hover:bg-red-50 cursor-pointer"
                                      >
                                        <Trash2 className="w-3.5 h-3.5 text-red-500" />
                                        <span>Delete Transporter</span>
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
        </div>
      )}

      {(serverPage.total > 0 || serverPage.totalPages > 1) && (
        <div className="shrink-0 px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl flex items-center justify-between text-xs text-slate-600">
          <span>
            Showing {serverPage.total === 0 ? 0 : (currentPageNum - 1) * pageSize + 1} to {Math.min(currentPageNum * pageSize, serverPage.total)} of {serverPage.total} records
          </span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={currentPageNum === 1 || isLoadingApi}
              onClick={() => setCurrentPageNum(page => page - 1)}
              className="px-2.5 py-1 border border-slate-200 rounded bg-white disabled:opacity-40"
            >
              Previous
            </button>
            <span className="px-2 font-medium">{currentPageNum} / {serverPage.totalPages}</span>
            <button
              type="button"
              disabled={currentPageNum === serverPage.totalPages || isLoadingApi}
              onClick={() => setCurrentPageNum(page => page + 1)}
              className="px-2.5 py-1 border border-slate-200 rounded bg-white disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      )}

      {/* CLIENT DETAILS DRAWER (Strictly client fields: name, type, flag, address, city, pincode, location_url, notes) */}
      {selectedClientForDetails && (
        <div className="fixed inset-0 z-50 overflow-hidden bg-slate-900/40 flex justify-end">
          <div className="w-full max-w-md bg-white h-full shadow-2xl flex flex-col animate-in slide-in-from-right duration-200">
            <div className="p-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold text-slate-900">{selectedClientForDetails.name}</h2>
                <div className="flex items-center gap-2 mt-1">
                  <span className="text-[11px] px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-medium">
                    {getClientTypeLabel(selectedClientForDetails.type)}
                  </span>
                  {(() => {
                    const badge = getClientFlagBadge(selectedClientForDetails.flag);
                    return (
                      <span className={`text-[10px] px-2 py-0.5 rounded border font-medium ${badge.bg} ${badge.text} ${badge.border}`}>
                        {badge.label}
                      </span>
                    );
                  })()}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedClientForDetails(null)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-6">
              {/* Location & Address Information */}
              <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200 text-xs space-y-2">
                <div className="flex items-start gap-2 text-slate-600">
                  <MapPin className="w-3.5 h-3.5 mt-0.5 text-slate-400 shrink-0" />
                  <span>{selectedClientForDetails.address}, {selectedClientForDetails.city} - {selectedClientForDetails.pincode}</span>
                </div>
                {selectedClientForDetails.location_url && (
                  <div className="flex items-center gap-2 text-slate-600">
                    <Globe className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <a
                      href={selectedClientForDetails.location_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-blue-600 hover:underline inline-flex items-center gap-1 font-medium"
                    >
                      Open Google Maps Location <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                )}
                {selectedClientForDetails.notes && (
                  <div className="pt-2 border-t border-slate-200/60 text-slate-600">
                    <span className="font-semibold text-slate-700 block mb-0.5">Notes:</span>
                    <p className="italic text-slate-500">{selectedClientForDetails.notes}</p>
                  </div>
                )}
              </div>

              {/* Contextual Orders involving this client */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                    Associated Orders ({orders.filter(o => o.fromClientId === selectedClientForDetails.id || o.toClientId === selectedClientForDetails.id).length})
                  </h3>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedClientForDetails(null);
                      navigate('orders', { clientFilter: selectedClientForDetails.id });
                    }}
                    className="text-[11px] text-blue-600 hover:text-blue-800 font-medium inline-flex items-center gap-1 cursor-pointer"
                  >
                    View All Orders <ExternalLink className="w-3 h-3" />
                  </button>
                </div>

                <div className="space-y-2">
                  {orders
                    .filter(o => o.fromClientId === selectedClientForDetails.id || o.toClientId === selectedClientForDetails.id)
                    .slice(0, 4)
                    .map((ord) => (
                      <div
                        key={ord.id}
                        onClick={() => {
                          setSelectedClientForDetails(null);
                          navigate('order-detail', { orderId: ord.id });
                        }}
                        className="p-3 bg-white border border-slate-200 hover:border-slate-300 rounded-lg text-xs cursor-pointer shadow-2xs hover:bg-slate-50/50"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-slate-900">{ord.orderNumber}</span>
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-medium">
                            {ord.type}
                          </span>
                        </div>
                        <div className="mt-1 text-slate-500 text-[11px]">
                          Qty: {ord.quantity} MT · Fulfilled: {ord.quantityFulfilled} MT
                        </div>
                      </div>
                    ))}
                  {orders.filter(o => o.fromClientId === selectedClientForDetails.id || o.toClientId === selectedClientForDetails.id).length === 0 && (
                    <p className="text-xs text-slate-400 italic">No orders involving this client yet.</p>
                  )}
                </div>
              </div>

              {/* Contextual Transports involving this client */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                    Associated Transports ({transports.filter(t => t.fromClientId === selectedClientForDetails.id || t.toClientId === selectedClientForDetails.id || t.billingFirmId === selectedClientForDetails.id).length})
                  </h3>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedClientForDetails(null);
                      navigate('transport');
                    }}
                    className="text-[11px] text-blue-600 hover:text-blue-800 font-medium inline-flex items-center gap-1 cursor-pointer"
                  >
                    View All Transport <ExternalLink className="w-3 h-3" />
                  </button>
                </div>

                <div className="space-y-2">
                  {transports
                    .filter(t => t.fromClientId === selectedClientForDetails.id || t.toClientId === selectedClientForDetails.id || t.billingFirmId === selectedClientForDetails.id)
                    .slice(0, 4)
                    .map((trp) => (
                      <div
                        key={trp.id}
                        onClick={() => {
                          setSelectedClientForDetails(null);
                          navigate('transport-detail', { transportId: trp.id });
                        }}
                        className="p-3 bg-white border border-slate-200 hover:border-slate-300 rounded-lg text-xs cursor-pointer shadow-2xs hover:bg-slate-50/50"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-slate-900">{trp.vehicleNumber}</span>
                          <span className="text-[10px] font-mono text-slate-500">{trp.billNumber}</span>
                        </div>
                        <div className="mt-1 text-slate-500 text-[11px] flex justify-between">
                          <span>Gross: {trp.grossWeight} MT</span>
                          <span className="font-medium text-slate-700">{trp.status}</span>
                        </div>
                      </div>
                    ))}
                  {transports.filter(t => t.fromClientId === selectedClientForDetails.id || t.toClientId === selectedClientForDetails.id || t.billingFirmId === selectedClientForDetails.id).length === 0 && (
                    <p className="text-xs text-slate-400 italic">No transports recorded for this client yet.</p>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* COMMODITY FORM MODAL (Strictly: name, type, notes) */}
      {commodityModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50">
          <div className="bg-white rounded-xl shadow-xl max-w-sm w-full p-5 border border-slate-200">
            <h3 className="text-sm font-bold text-slate-900 mb-3">
              {editingCommodity ? 'Edit Commodity' : 'Add New Commodity'}
            </h3>
            <form onSubmit={handleSaveCommodity} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Name *</label>
                <input
                  type="text"
                  required
                  value={commodityForm.name}
                  onChange={(e) => setCommodityForm({ ...commodityForm, name: e.target.value })}
                  placeholder="e.g. Sharbati Wheat, Yellow Soybean"
                  className="w-full text-xs border border-slate-300 rounded-lg px-3 py-2 text-slate-900 focus:ring-2 focus:ring-blue-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Type</label>
                <input
                  type="text"
                  value={commodityForm.type}
                  onChange={(e) => setCommodityForm({ ...commodityForm, type: e.target.value })}
                  placeholder="e.g. Grain, Oilseed, Pulse, Spice"
                  className="w-full text-xs border border-slate-300 rounded-lg px-3 py-2 text-slate-900 focus:ring-2 focus:ring-blue-600 focus:outline-none bg-white"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Notes</label>
                <textarea
                  rows={2}
                  value={commodityForm.notes}
                  onChange={(e) => setCommodityForm({ ...commodityForm, notes: e.target.value })}
                  placeholder="Specifications, moisture standard, grade notes..."
                  className="w-full text-xs border border-slate-300 rounded-lg px-3 py-2 text-slate-900 focus:ring-2 focus:ring-blue-600 focus:outline-none"
                />
              </div>
              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setCommodityModalOpen(false)}
                  className="px-3 py-1.5 text-xs text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-4 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-lg shadow-xs cursor-pointer flex items-center gap-1.5"
                >
                  {isSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  {editingCommodity ? 'Update Commodity' : 'Save Commodity'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* CLIENT FORM MODAL */}
      {clientModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50">
          <div className="bg-white rounded-xl shadow-xl max-w-lg w-full max-h-[calc(100vh-2rem)] overflow-y-auto p-5 border border-slate-200">
            <h3 className="text-sm font-bold text-slate-900 mb-3">
              {editingClient ? 'Edit Business Client / Godown' : 'Add Business Client / Godown'}
            </h3>
            <form onSubmit={handleSaveClient} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Name *</label>
                <input
                  type="text"
                  required
                  value={clientForm.name}
                  onChange={(e) => setClientForm({ ...clientForm, name: e.target.value })}
                  placeholder="e.g. Om Agro Pvt Ltd, Central Godown #1"
                  className="w-full text-xs border border-slate-300 rounded-lg px-3 py-2 text-slate-900 focus:ring-2 focus:ring-blue-600 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Type *</label>
                  <select
                    value={clientForm.type.toLowerCase()}
                    onChange={(e) => setClientForm({ ...clientForm, type: e.target.value.toLowerCase() as ClientType })}
                    className="w-full text-xs border border-slate-300 rounded-lg px-3 py-2 text-slate-900 focus:ring-2 focus:ring-blue-600 focus:outline-none bg-white"
                  >
                    <option value="my_firm">MY_FIRM (Billing Entity)</option>
                    <option value="my_godown">MY_GODOWN (Own Storage)</option>
                    <option value="other_godown">OTHER_GODOWN (Third-party Godown)</option>
                    <option value="company">COMPANY (Corporate Buyer/Supplier)</option>
                    <option value="location">LOCATION (Mandi Yard / Plant)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Flag *</label>
                  <div
                    className="relative"
                    onBlur={(event) => {
                      if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
                        setClientFlagMenuOpen(false);
                      }
                    }}
                    onKeyDown={(event) => {
                      if (event.key === 'Escape') setClientFlagMenuOpen(false);
                    }}
                  >
                    {(() => {
                      const selectedFlag = getClientFlagBadge(clientForm.flag);
                      return (
                        <button
                          type="button"
                          aria-haspopup="listbox"
                          aria-expanded={clientFlagMenuOpen}
                          onClick={() => setClientFlagMenuOpen((isOpen) => !isOpen)}
                          className="flex w-full items-center justify-between rounded-lg border border-slate-300 bg-white px-3 py-2 text-left text-xs focus:outline-none focus:ring-2 focus:ring-blue-600"
                        >
                          <span className={`inline-flex items-center rounded border px-2 py-0.5 text-[10px] font-medium ${selectedFlag.bg} ${selectedFlag.text} ${selectedFlag.border}`}>
                            {selectedFlag.label}
                          </span>
                          <span className="text-slate-400" aria-hidden="true">▾</span>
                        </button>
                      );
                    })()}
                    {clientFlagMenuOpen && (
                      <div
                        role="listbox"
                        aria-label="Client flag"
                        className="absolute z-20 mt-1 max-h-52 w-full overflow-y-auto rounded-lg border border-slate-200 bg-white p-1 shadow-lg"
                      >
                        {clientFlagOptions.map(({ value, description }) => {
                          const badge = getClientFlagBadge(value);
                          const isSelected = clientForm.flag.toLowerCase() === value;
                          return (
                            <button
                              key={value}
                              type="button"
                              role="option"
                              aria-selected={isSelected}
                              onClick={() => {
                                setClientForm({ ...clientForm, flag: value });
                                setClientFlagMenuOpen(false);
                              }}
                              className="flex w-full items-center justify-between gap-2 rounded px-2 py-1.5 text-left hover:bg-slate-50"
                            >
                              <span className={`inline-flex items-center rounded border px-2 py-0.5 text-[10px] font-medium ${badge.bg} ${badge.text} ${badge.border}`}>
                                {badge.label}
                              </span>
                              <span className="text-[10px] text-slate-500">{description}</span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {String(clientForm.type).toLowerCase() === 'my_firm' && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Firm Logo</label>
                  {clientForm.profile_picture && (
                    <img
                      src={getImageSource(clientForm.profile_picture)}
                      alt="Firm logo preview"
                      className="mb-2 h-14 w-14 rounded-md border border-slate-200 object-contain"
                    />
                  )}
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      const reader = new FileReader();
                      reader.onload = () => {
                        if (typeof reader.result === 'string') {
                          setClientForm((current) => ({ ...current, profile_picture: reader.result as string }));
                        }
                      };
                      reader.readAsDataURL(file);
                    }}
                    className="block w-full text-xs text-slate-600 file:mr-3 file:rounded-md file:border-0 file:bg-slate-100 file:px-3 file:py-2 file:text-xs file:font-medium file:text-slate-700 hover:file:bg-slate-200"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Address</label>
                <input
                  type="text"
                  value={clientForm.address}
                  onChange={(e) => setClientForm({ ...clientForm, address: e.target.value })}
                  placeholder="Street / Industrial Area / Mandi Gate"
                  className="w-full text-xs border border-slate-300 rounded-lg px-3 py-2 text-slate-900 focus:ring-2 focus:ring-blue-600 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">City</label>
                  <input
                    type="text"
                    value={clientForm.city}
                    onChange={(e) => setClientForm({ ...clientForm, city: e.target.value })}
                    placeholder="e.g. Indore, Bhopal, Dewas"
                    className="w-full text-xs border border-slate-300 rounded-lg px-3 py-2 text-slate-900 focus:ring-2 focus:ring-blue-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Pincode</label>
                  <input
                    type="text"
                    value={clientForm.pincode}
                    onChange={(e) => setClientForm({ ...clientForm, pincode: e.target.value })}
                    placeholder="e.g. 452001"
                    className="w-full text-xs border border-slate-300 rounded-lg px-3 py-2 text-slate-900 focus:ring-2 focus:ring-blue-600 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Contact Name</label>
                  <input
                    type="text"
                    value={clientForm.contact_name}
                    onChange={(e) => setClientForm({ ...clientForm, contact_name: e.target.value })}
                    className="w-full text-xs border border-slate-300 rounded-lg px-3 py-2 text-slate-900 focus:ring-2 focus:ring-blue-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Primary Contact No.</label>
                  <input
                    type="tel"
                    value={clientForm.pri_contact}
                    onChange={(e) => setClientForm({ ...clientForm, pri_contact: e.target.value })}
                    className="w-full text-xs border border-slate-300 rounded-lg px-3 py-2 text-slate-900 focus:ring-2 focus:ring-blue-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Secondary Contact No.</label>
                  <input
                    type="tel"
                    value={clientForm.sec_contact}
                    onChange={(e) => setClientForm({ ...clientForm, sec_contact: e.target.value })}
                    className="w-full text-xs border border-slate-300 rounded-lg px-3 py-2 text-slate-900 focus:ring-2 focus:ring-blue-600 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">MAAN No.</label>
                <input
                  type="text"
                  value={clientForm.maan_no}
                  onChange={(e) => setClientForm({ ...clientForm, maan_no: e.target.value })}
                  className="w-full text-xs border border-slate-300 rounded-lg px-3 py-2 text-slate-900 focus:ring-2 focus:ring-blue-600 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Location URL</label>
                <input
                  type="url"
                  value={clientForm.location_url}
                  onChange={(e) => setClientForm({ ...clientForm, location_url: e.target.value })}
                  placeholder="https://maps.google.com/..."
                  className="w-full text-xs border border-slate-300 rounded-lg px-3 py-2 text-slate-900 focus:ring-2 focus:ring-blue-600 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Notes</label>
                <textarea
                  rows={2}
                  value={clientForm.notes}
                  onChange={(e) => setClientForm({ ...clientForm, notes: e.target.value })}
                  placeholder="Commercial terms, contact details, gate timings..."
                  className="w-full text-xs border border-slate-300 rounded-lg px-3 py-2 text-slate-900 focus:ring-2 focus:ring-blue-600 focus:outline-none"
                />
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setClientModalOpen(false)}
                  className="px-3 py-1.5 text-xs text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-4 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-lg shadow-xs cursor-pointer flex items-center gap-1.5"
                >
                  {isSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  {editingClient ? 'Update Client' : 'Save Client'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* BROKER FORM MODAL (Strictly: name, phone_number, city, notes) */}
      {brokerModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50">
          <div className="bg-white rounded-xl shadow-xl max-w-sm w-full p-5 border border-slate-200">
            <h3 className="text-sm font-bold text-slate-900 mb-3">
              {editingBroker ? 'Edit Broker' : 'Add New Broker'}
            </h3>
            <form onSubmit={handleSaveBroker} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Name *</label>
                <input
                  type="text"
                  required
                  value={brokerForm.name}
                  onChange={(e) => setBrokerForm({ ...brokerForm, name: e.target.value })}
                  placeholder="e.g. Suresh Bhai Dalal"
                  className="w-full text-xs border border-slate-300 rounded-lg px-3 py-2 text-slate-900 focus:ring-2 focus:ring-blue-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Phone Number</label>
                <input
                  type="text"
                  value={brokerForm.phone_number}
                  onChange={(e) => setBrokerForm({ ...brokerForm, phone_number: e.target.value })}
                  placeholder="+91 98260 00000"
                  className="w-full text-xs border border-slate-300 rounded-lg px-3 py-2 text-slate-900 focus:ring-2 focus:ring-blue-600 focus:outline-none font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">City</label>
                <input
                  type="text"
                  value={brokerForm.city}
                  onChange={(e) => setBrokerForm({ ...brokerForm, city: e.target.value })}
                  placeholder="e.g. Indore Mandi"
                  className="w-full text-xs border border-slate-300 rounded-lg px-3 py-2 text-slate-900 focus:ring-2 focus:ring-blue-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Notes</label>
                <textarea
                  rows={2}
                  value={brokerForm.notes}
                  onChange={(e) => setBrokerForm({ ...brokerForm, notes: e.target.value })}
                  placeholder="e.g. Wheat & Soybean specialist, brokerage 0.5%"
                  className="w-full text-xs border border-slate-300 rounded-lg px-3 py-2 text-slate-900 focus:ring-2 focus:ring-blue-600 focus:outline-none"
                />
              </div>
              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setBrokerModalOpen(false)}
                  className="px-3 py-1.5 text-xs text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-4 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-lg shadow-xs cursor-pointer flex items-center gap-1.5"
                >
                  {isSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  {editingBroker ? 'Update Broker' : 'Save Broker'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* TRANSPORTER FORM MODAL */}
      {transporterModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50">
          <div className="bg-white rounded-xl shadow-xl max-w-lg w-full max-h-[calc(100vh-2rem)] overflow-y-auto p-5 border border-slate-200">
            <h3 className="text-sm font-bold text-slate-900 mb-3">
              {editingTransporter ? 'Edit Transporter' : 'Add New Transporter'}
            </h3>
            <form onSubmit={handleSaveTransporter} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Name (Transporter/Contact) *</label>
                <input
                  type="text"
                  required
                  value={transporterForm.name}
                  onChange={(e) => setTransporterForm({ ...transporterForm, name: e.target.value })}
                  placeholder="e.g. Mahesh Sharma"
                  className="w-full text-xs border border-slate-300 rounded-lg px-3 py-2 text-slate-900 focus:ring-2 focus:ring-blue-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Agency</label>
                <input
                  type="text"
                  value={transporterForm.agency}
                  onChange={(e) => setTransporterForm({ ...transporterForm, agency: e.target.value })}
                  placeholder="e.g. Sharma Goods Transport Co."
                  className="w-full text-xs border border-slate-300 rounded-lg px-3 py-2 text-slate-900 focus:ring-2 focus:ring-blue-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Phone Number</label>
                <input
                  type="text"
                  value={transporterForm.phone_number}
                  onChange={(e) => setTransporterForm({ ...transporterForm, phone_number: e.target.value })}
                  placeholder="+91 98260 00000"
                  className="w-full text-xs border border-slate-300 rounded-lg px-3 py-2 text-slate-900 focus:ring-2 focus:ring-blue-600 focus:outline-none font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">City</label>
                <input
                  type="text"
                  value={transporterForm.city}
                  onChange={(e) => setTransporterForm({ ...transporterForm, city: e.target.value })}
                  placeholder="e.g. Indore"
                  className="w-full text-xs border border-slate-300 rounded-lg px-3 py-2 text-slate-900 focus:ring-2 focus:ring-blue-600 focus:outline-none"
                />
              </div>
              <fieldset className="space-y-3 rounded-lg border border-slate-200 p-3">
                <legend className="px-1 text-xs font-semibold text-slate-700">Bank Details (Optional)</legend>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Transaction Type</label>
                    <input
                      type="text"
                      value={transporterForm.transaction_type}
                      onChange={(e) => setTransporterForm({ ...transporterForm, transaction_type: e.target.value })}
                      placeholder="N"
                      className="w-full text-xs border border-slate-300 rounded-lg px-3 py-2 text-slate-900 focus:ring-2 focus:ring-blue-600 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Account Number</label>
                    <input
                      type="text"
                      value={transporterForm.account_number}
                      onChange={(e) => setTransporterForm({ ...transporterForm, account_number: e.target.value })}
                      className="w-full text-xs border border-slate-300 rounded-lg px-3 py-2 text-slate-900 focus:ring-2 focus:ring-blue-600 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Account Name</label>
                    <input
                      type="text"
                      value={transporterForm.account_name}
                      onChange={(e) => setTransporterForm({ ...transporterForm, account_name: e.target.value })}
                      className="w-full text-xs border border-slate-300 rounded-lg px-3 py-2 text-slate-900 focus:ring-2 focus:ring-blue-600 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Bank</label>
                    <input
                      type="text"
                      value={transporterForm.bank}
                      onChange={(e) => setTransporterForm({ ...transporterForm, bank: e.target.value })}
                      className="w-full text-xs border border-slate-300 rounded-lg px-3 py-2 text-slate-900 focus:ring-2 focus:ring-blue-600 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Branch</label>
                    <input
                      type="text"
                      value={transporterForm.branch}
                      onChange={(e) => setTransporterForm({ ...transporterForm, branch: e.target.value })}
                      className="w-full text-xs border border-slate-300 rounded-lg px-3 py-2 text-slate-900 focus:ring-2 focus:ring-blue-600 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">IFSC Code</label>
                    <input
                      type="text"
                      value={transporterForm.ifsc_code}
                      onChange={(e) => setTransporterForm({ ...transporterForm, ifsc_code: e.target.value })}
                      className="w-full text-xs border border-slate-300 rounded-lg px-3 py-2 text-slate-900 focus:ring-2 focus:ring-blue-600 focus:outline-none"
                    />
                  </div>
                  <div className="col-span-2">
                    <label className="block text-xs font-medium text-slate-700 mb-1">Email</label>
                    <input
                      type="email"
                      value={transporterForm.email}
                      onChange={(e) => setTransporterForm({ ...transporterForm, email: e.target.value })}
                      className="w-full text-xs border border-slate-300 rounded-lg px-3 py-2 text-slate-900 focus:ring-2 focus:ring-blue-600 focus:outline-none"
                    />
                  </div>
                </div>
              </fieldset>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Notes</label>
                <textarea
                  rows={2}
                  value={transporterForm.notes}
                  onChange={(e) => setTransporterForm({ ...transporterForm, notes: e.target.value })}
                  placeholder="e.g. Own fleet of 20 trucks, GPS tracked..."
                  className="w-full text-xs border border-slate-300 rounded-lg px-3 py-2 text-slate-900 focus:ring-2 focus:ring-blue-600 focus:outline-none"
                />
              </div>
              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setTransporterModalOpen(false)}
                  className="px-3 py-1.5 text-xs text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-4 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-lg shadow-xs cursor-pointer flex items-center gap-1.5"
                >
                  {isSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  {editingTransporter ? 'Update Transporter' : 'Save Transporter'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* CONFIRM DELETE MODAL */}
      <ConfirmationModal
        isOpen={!!deleteConfirmation}
        title="Delete Record"
        message={`Are you sure you want to remove "${deleteConfirmation?.name}"? This action will invoke DELETE /master/del/.`}
        confirmLabel="Yes, Delete"
        variant="danger"
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteConfirmation(null)}
      />
    </div>
  );
};
