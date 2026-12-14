import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, ArrowUpDown, Building2, CheckCircle, ChevronLeft, ChevronRight, Edit2, Eye, Layers, MoreVertical, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { transportsApi, BulkTransportListItem, BulkTransportListPage, BulkTransportStatusUpdate } from '../../api';
import { useApp } from '../../context/AppContext';
import { formatDate, formatQuantityWithUnit, getTransportStatusBadge } from '../../utils/formatters';
import { sortOptionalStrings } from '../../utils/sortOptionalStrings';
import { ConfirmationModal } from '../common/ConfirmationModal';
import { shouldIgnoreShortcut } from '../common/keyboardShortcuts';
import { RouteClientButton, RouteClientDetails } from './RouteClientDetails';

const PAGE_SIZE = 10;
type SortField = 'loadingDate' | 'billNumber' | 'unloadingDate';

const formatTransportListDate = (date: string | null | undefined): string =>
  formatDate(date).replace(/ (\d{4})$/, (_, year: string) => `'${year.slice(-2)}`);

export const BulkTransportListScreen: React.FC = () => {
  const { currentUser, navigate, showToast, mobileMenuOpen, clients } = useApp();
  const isOwner = currentUser?.role === 'OWNER';
  const [pageNumber, setPageNumber] = useState(1);
  const [pageData, setPageData] = useState<BulkTransportListPage | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [deleteTarget, setDeleteTarget] = useState<BulkTransportListItem | null>(null);
  const [routeClient, setRouteClient] = useState<{ id: string; name: string } | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [updatingStatusId, setUpdatingStatusId] = useState<string | null>(null);
  const [openActionMenuId, setOpenActionMenuId] = useState<string | null>(null);
  const [actionMenuOpensUp, setActionMenuOpensUp] = useState(false);
  const [actionMenuMaxHeight, setActionMenuMaxHeight] = useState<number>();
  const actionMenuTriggerRef = useRef<HTMLButtonElement | null>(null);
  const actionMenuRef = useRef<HTMLDivElement | null>(null);
  const actionMenuScrollRef = useRef<HTMLDivElement | null>(null);
  const [sort, setSort] = useState<{ field: SortField; ascending: boolean } | null>(null);

  useEffect(() => {
    const handleShortcut = (event: KeyboardEvent) => {
      if (shouldIgnoreShortcut(event) || deleteTarget || openActionMenuId || mobileMenuOpen
        || event.key.toLowerCase() !== 'n') return;
      event.preventDefault();
      navigate('bulk-transport', { returnTo: 'bulk-transport-list' });
    };

    window.addEventListener('keydown', handleShortcut);
    return () => window.removeEventListener('keydown', handleShortcut);
  }, [deleteTarget, openActionMenuId, mobileMenuOpen, navigate]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    transportsApi.listBulk(pageNumber, PAGE_SIZE)
      .then(result => {
        if (!cancelled) setPageData(result);
      })
      .catch((requestError: unknown) => {
        if (!cancelled) setError(requestError instanceof Error ? requestError.message : 'Unable to load bulk transports');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => { cancelled = true; };
  }, [pageNumber, reloadKey]);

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

  const results = useMemo(() => {
    const items = pageData?.results || [];
    return sort ? sortOptionalStrings(items, item => item[sort.field], sort.ascending) : items;
  }, [pageData, sort]);
  const total = pageData?.total || 0;
  const totalPages = Math.max(1, pageData?.totalPages || 1);

  const toggleSort = (field: SortField) => {
    setSort(current => ({
      field,
      ascending: current?.field === field ? !current.ascending : true
    }));
  };

  const confirmDelete = async () => {
    if (!deleteTarget || deleting) return;
    if (deleteTarget.status.toLowerCase() === 'paid' && !isOwner) {
      showToast('Only owners can delete paid bulk transports.', 'error');
      setDeleteTarget(null);
      return;
    }
    setDeleting(true);
    try {
      await transportsApi.deleteBulk(deleteTarget.id);
      showToast(`Deleted bulk transport ${deleteTarget.title}`, 'success');
      setDeleteTarget(null);
      if (results.length === 1 && pageNumber > 1) setPageNumber(current => current - 1);
      else setReloadKey(key => key + 1);
    } catch (deleteError: unknown) {
      showToast(deleteError instanceof Error ? deleteError.message : 'Failed to delete bulk transport', 'error');
    } finally {
      setDeleting(false);
    }
  };

  const changeBulkStatus = async (item: BulkTransportListItem, status: BulkTransportStatusUpdate) => {
    if (updatingStatusId) return;
    setUpdatingStatusId(item.id);
    setOpenActionMenuId(null);
    try {
      await transportsApi.updateBulkStatus(item.id, status);
      showToast(`Bulk transport status changed to ${status}.`, 'success');
      setReloadKey(key => key + 1);
    } catch (statusError: unknown) {
      showToast(statusError instanceof Error ? statusError.message : 'Failed to update bulk transport status', 'error');
    } finally {
      setUpdatingStatusId(null);
    }
  };

  return (
    <div className="flex h-full min-h-0 min-w-0 flex-col gap-4">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-bold text-slate-900"><Layers className="h-5 w-5 text-blue-600" />Bulk Transports</h1>
          <p className="mt-0.5 text-xs text-slate-500">Review bulk dispatch batches.</p>
        </div>
        <button type="button" onClick={() => navigate('bulk-transport', { returnTo: 'bulk-transport-list' })} className="inline-flex items-center justify-center gap-1.5 self-start rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 sm:self-auto">
          <Plus className="h-3.5 w-3.5" />Add Bulk Transport
        </button>
      </header>

      <section className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xs">
        <div className="shrink-0 flex items-center justify-between border-b border-slate-200 px-4 py-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Dispatch batches</h2>
            <p className="mt-0.5 text-[11px] text-slate-500">{pageData ? `${pageData.total} total` : 'Loading records'}</p>
          </div>
          {error && <button type="button" onClick={() => setReloadKey(key => key + 1)} aria-label="Retry loading bulk transports" className="rounded-md p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-900"><RefreshCw className="h-4 w-4" /></button>}
        </div>

        {error ? (
          <div role="alert" className="m-4 min-h-0 flex-1 overflow-auto rounded-md border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800">{error}</div>
        ) : (
          <div ref={actionMenuScrollRef} className="min-h-0 min-w-0 flex-1 overflow-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th aria-hidden="true" className="sticky left-0 top-0 z-30 w-[4px] min-w-[4px] max-w-[4px] bg-slate-50 p-0" />
                  <th scope="col" className="sticky top-0 z-10 bg-slate-50 px-2 py-3">Wagons</th>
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
                    className="sticky top-0 z-10 w-[140px] max-w-[140px] bg-slate-50 px-2 py-3"
                  >
                    <button type="button" onClick={() => toggleSort('billNumber')} className="flex items-center gap-1 cursor-pointer hover:text-slate-900">
                      BILL<ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="sticky top-0 z-10 bg-slate-50 w-[140px] max-w-[140px] px-4 py-3">Vehicle</th>
                  <th className="sticky top-0 z-10 bg-slate-50 px-4 py-3">Commodity</th>
                  <th className="sticky top-0 z-10 bg-slate-50 px-4 py-3">Route (To / From)</th>
                  <th className="sticky top-0 z-10 bg-slate-50 px-4 py-3 text-right">Gross Weight</th>
                  <th className="sticky top-0 z-10 bg-slate-50 px-4 py-3 text-right">Received Weight</th>
                  <th
                    aria-sort={sort?.field === 'unloadingDate' ? (sort.ascending ? 'ascending' : 'descending') : undefined}
                    className="sticky top-0 z-10 bg-slate-50 px-4 py-3"
                  >
                    <button type="button" onClick={() => toggleSort('unloadingDate')} className="flex items-center gap-1 cursor-pointer hover:text-slate-900">
                      UNLOAD DATE <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th scope="col" className="sticky top-0 z-10 bg-slate-50 px-4 py-3">Status</th>
                  <th className="sticky top-0 z-10 bg-slate-50 px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr><td colSpan={12} className="py-12 text-center text-slate-500">Loading bulk transports...</td></tr>
                ) : results.length === 0 ? (
                  <tr><td colSpan={12} className="py-12 text-center text-slate-500">No bulk transport batches found.</td></tr>
                ) : results.map(item => {
                  const status = item.status.toUpperCase();
                  const statusBadge = getTransportStatusBadge(status);
                  const normalizedStatus = item.status.toLowerCase();
                  const destinationClient = clients.find(client =>
                    client.id === item.destinationId
                    || client.name.trim().toLowerCase() === item.destination?.trim().toLowerCase()
                  );
                  const destinationName = destinationClient?.name || item.destination || '-';
                  const destinationClientId = item.destinationId || destinationClient?.id || '';
                  const statusActions: { label: string; status: BulkTransportStatusUpdate }[] =
                    normalizedStatus === 'pending'
                      ? [{ label: 'Mark as Paid', status: 'paid' }, { label: 'Move to Draft', status: 'draft' }]
                      : normalizedStatus === 'draft' || (normalizedStatus === 'paid' && isOwner)
                      ? [{ label: 'Mark as Pending', status: 'pending' }]
                      : [];
                  const wagonStatus = item.wagonAssignmentStatus?.toLowerCase();
                  const wagonButtonClass = wagonStatus === 'draft'
                    ? 'border-slate-300 bg-slate-100 text-slate-700 hover:bg-slate-200'
                    : wagonStatus === 'pending'
                    ? 'border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100'
                    : wagonStatus === 'submitted'
                    ? 'border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                    : 'border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100';
                  const rowBgClass = status === 'DRAFT'
                    ? 'bg-slate-50/70 hover:bg-slate-100/70'
                    : status === 'PENDING'
                    ? 'bg-amber-50/50 hover:bg-amber-100/60'
                    : status === 'DELIVERY'
                    ? 'bg-blue-50/50 hover:bg-blue-100/60'
                    : status === 'FINANCE'
                    ? 'bg-purple-50/50 hover:bg-purple-100/60'
                    : 'bg-emerald-50/50 hover:bg-emerald-100/60';
                  const rowStatusStripeClass = status === 'DRAFT'
                    ? 'bg-slate-400'
                    : status === 'PENDING'
                    ? 'bg-amber-500'
                    : status === 'DELIVERY'
                    ? 'bg-blue-500'
                    : status === 'FINANCE'
                    ? 'bg-purple-500'
                    : 'bg-emerald-500';
                  return (
                    <tr
                      key={item.id}
                      onClick={(event) => {
                        if ((event.target as HTMLElement).closest('button, a, input, select')) return;
                        navigate('bulk-transport', { bulkTransportId: item.id, returnTo: 'bulk-transport-list' });
                      }}
                      className={`${rowBgClass} cursor-pointer transition-colors`}
                    >
                      <td
                        aria-hidden="true"
                        className={`sticky left-0 z-20 w-[4px] min-w-[4px] max-w-[4px] p-0 ${rowStatusStripeClass}`}
                      />
                      <td className="whitespace-nowrap px-2 py-3">
                        <button
                          type="button"
                          onClick={() => navigate('wagon-assignment', { bulkTransportId: item.id, wagonAssignmentStatus: item.wagonAssignmentStatus, bulkTitle: item.title })}
                          aria-label={`Manage wagons for ${item.title}${item.wagonAssignmentStatus ? `, ${item.wagonAssignmentStatus}` : ''}`}
                          className={`inline-flex cursor-pointer items-center gap-1 rounded-md border px-2 py-1 text-left text-[11px] font-semibold shadow-sm transition-shadow hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 ${wagonButtonClass}`}
                        >
                          <span>
                            Wagons
                            {item.wagonAssignmentStatus && <span className="block text-[10px] font-normal capitalize">{item.wagonAssignmentStatus}</span>}
                          </span>
                          <ChevronRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        </button>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 tabular-nums text-slate-600">
                        {formatTransportListDate(item.loadingDate)}
                      </td>
                      <td className="w-[140px] max-w-[140px] px-4 py-3 font-mono font-medium text-slate-900">
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => navigate('bulk-transport-detail', { bulkTransportId: item.id })}
                            className="text-left font-bold text-slate-900 cursor-pointer hover:text-blue-600 focus-visible:text-blue-600 focus-visible:outline-none"
                          >
                            <span title="Bulk transport bill" className="text-xs font-bold">{item.billNumber || '-'}</span>
                          </button>
                          <span className="inline-flex items-center gap-1 rounded-full border border-teal-200 bg-teal-50 px-1.5 py-0.5 font-sans text-[9px] font-semibold tracking-wide text-teal-800">
                            <Layers className="h-2.5 w-2.5" aria-hidden="true" />
                            Bulk
                          </span>
                        </div>
                        {item.billingFirm && (
                          <div className="mt-1 flex items-center gap-1 truncate font-sans text-[10px] font-semibold text-violet-700" title={`Billing firm: ${item.billingFirm}`}>
                            <Building2 className="h-3 w-3 shrink-0" />
                            <span className="truncate">{item.billingFirm}</span>
                          </div>
                        )}
                      </td>
                      <td className="w-[140px] max-w-[140px] px-4 py-3 font-mono font-bold text-slate-900">
                        {item.vehicleCount} Vehicles
                        <div className="break-words whitespace-normal font-sans text-[10px] font-normal text-slate-500" title={item.transporter || ''}>
                          {item.transporter || 'Direct Transport'}
                        </div>
                      </td>
                      <td className="px-4 py-3 font-medium text-slate-800">
                        {item.commodity || '-'}
                        {item.commodityType && <span className="font-normal text-slate-500"> ({item.commodityType})</span>}
                      </td>
                      <td className="px-4 py-3 max-w-[180px]">
                        <div className="flex min-w-0 items-center gap-1.5" title={destinationName}>
                          <ArrowRight className="h-3.5 w-3.5 shrink-0 text-emerald-700" aria-hidden="true" />
                          <RouteClientButton
                            clientId={destinationClientId}
                            name={destinationName}
                            onSelect={(id, name) => setRouteClient({ id, name })}
                          />
                        </div>
                        <div className="mt-0.5 flex min-w-0 items-center gap-1.5" title={`${item.fromClientCount} Locations`}>
                          <span className="shrink-0 text-[10px] font-bold uppercase tracking-wide text-slate-600">From</span>
                          <span className="truncate text-[11px] font-semibold text-slate-600">{item.fromClientCount} Locations</span>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right font-semibold tabular-nums text-slate-900">
                        {formatQuantityWithUnit(item.grossWeight, item.grossWeightUnit)}
                        {item.totalBagCount > 0 && (
                          <span className="block text-[10px] font-normal text-slate-400">
                            {item.totalBagCount} bags
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-slate-700">
                        {item.receivedWeight === undefined
                          ? '-'
                          : formatQuantityWithUnit(item.receivedWeight, item.grossWeightUnit)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 tabular-nums text-slate-600">{formatTransportListDate(item.unloadingDate)}</td>
                      <td className="whitespace-nowrap px-4 py-3">
                        <span className={`inline-flex rounded-full border px-2 py-1 text-[10px] font-semibold ${statusBadge.bg} ${statusBadge.text} ${statusBadge.border}`}>
                          {status === 'DRAFT' ? 'Draft' : statusBadge.label}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right">
                        <div className="relative inline-block text-left">
                          <button
                            type="button"
                            onClick={(event) => {
                              event.stopPropagation();
                              if (openActionMenuId === item.id) {
                                setOpenActionMenuId(null);
                              } else {
                                actionMenuTriggerRef.current = event.currentTarget;
                                setActionMenuOpensUp(false);
                                setActionMenuMaxHeight(undefined);
                                setOpenActionMenuId(item.id);
                              }
                            }}
                            className="cursor-pointer rounded-lg border border-slate-200/60 p-1.5 text-slate-600 shadow-2xs transition-colors hover:bg-white/80 hover:text-slate-900"
                            title="Bulk Transport Options"
                            aria-label={`Actions for ${item.title}`}
                          >
                            <MoreVertical className="h-4 w-4" />
                          </button>
                          {openActionMenuId === item.id && (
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
                                className={`absolute right-0 ${actionMenuOpensUp ? 'bottom-full mb-1' : 'top-full mt-1'} z-30 w-52 overflow-y-auto animate-in rounded-xl border border-slate-200 bg-white py-1.5 text-left shadow-xl fade-in zoom-in-95 duration-100`}
                              >
                                <button
                                  type="button"
                                  onClick={() => {
                                    setOpenActionMenuId(null);
                                    navigate('bulk-transport-detail', { bulkTransportId: item.id });
                                  }}
                                  className="flex w-full cursor-pointer items-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 hover:text-blue-600"
                                >
                                  <Eye className="h-3.5 w-3.5 text-slate-400" />
                                  <span>View Bulk Transport</span>
                                </button>
                                {(normalizedStatus !== 'paid' || isOwner) && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setOpenActionMenuId(null);
                                      navigate('bulk-transport', { bulkTransportId: item.id, returnTo: 'bulk-transport-list' });
                                    }}
                                    className="flex w-full cursor-pointer items-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 hover:text-slate-900"
                                  >
                                    <Edit2 className="h-3.5 w-3.5 text-slate-400" />
                                    <span>Edit Bulk Transport</span>
                                  </button>
                                )}
                                {statusActions.length > 0 && (
                                  <>
                                    <div className="my-1 border-t border-slate-100" />
                                    {statusActions.map(action => (
                                      <button
                                        key={action.status}
                                        type="button"
                                        disabled={updatingStatusId !== null}
                                        onClick={() => void changeBulkStatus(item, action.status)}
                                        className={`flex w-full cursor-pointer items-center gap-2 px-3 py-2 text-xs font-medium disabled:cursor-not-allowed disabled:opacity-50 ${
                                          action.status === 'pending'
                                            ? 'text-amber-700 hover:bg-amber-50'
                                            : action.status === 'paid'
                                            ? 'text-emerald-700 hover:bg-emerald-50'
                                            : 'text-slate-700 hover:bg-slate-50'
                                        }`}
                                      >
                                        <CheckCircle className={`h-3.5 w-3.5 ${
                                          action.status === 'pending'
                                            ? 'text-amber-600'
                                            : action.status === 'paid'
                                            ? 'text-emerald-600'
                                            : 'text-slate-500'
                                        }`} />
                                        <span>{action.label}</span>
                                      </button>
                                    ))}
                                  </>
                                )}
                                {(normalizedStatus !== 'paid' || isOwner) && (
                                  <>
                                    <div className="my-1 border-t border-slate-100" />
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setOpenActionMenuId(null);
                                        setDeleteTarget(item);
                                      }}
                                      className="flex w-full cursor-pointer items-center gap-2 px-3 py-2 text-xs font-medium text-red-600 hover:bg-red-50"
                                    >
                                      <Trash2 className="h-3.5 w-3.5 text-red-500" />
                                      <span>Delete Bulk Transport</span>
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
                })}
              </tbody>
            </table>
          </div>
        )}

        <footer className="shrink-0 flex items-center justify-between border-t border-slate-200 bg-slate-50 px-4 py-2.5 text-xs text-slate-600">
          <span>
            {total === 0 ? 0 : (pageNumber - 1) * PAGE_SIZE + 1} to {Math.min(pageNumber * PAGE_SIZE, total)} of {total} bulk transports
          </span>
          <div className="flex items-center gap-2">
            <button type="button" disabled={loading || pageNumber <= 1} onClick={() => setPageNumber(current => Math.max(1, current - 1))} className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-white disabled:cursor-not-allowed disabled:opacity-40"><ChevronLeft className="h-3.5 w-3.5" />Prev</button>
            <button type="button" disabled={loading || pageNumber >= totalPages} onClick={() => setPageNumber(current => Math.min(totalPages, current + 1))} className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-white disabled:cursor-not-allowed disabled:opacity-40">Next<ChevronRight className="h-3.5 w-3.5" /></button>
          </div>
        </footer>
      </section>
      {routeClient && (
        <RouteClientDetails
          id={routeClient.id}
          name={routeClient.name}
          onClose={() => setRouteClient(null)}
          showToast={showToast}
        />
      )}
      <ConfirmationModal
        isOpen={Boolean(deleteTarget)}
        title="Delete bulk transport batch?"
        message={`This permanently deletes ${deleteTarget?.title || 'this batch'} and its linked transports. This action cannot be undone.`}
        confirmLabel={deleting ? 'Deleting...' : 'Delete batch'}
        variant="danger"
        onConfirm={() => void confirmDelete()}
        onCancel={() => { if (!deleting) setDeleteTarget(null); }}
      />
    </div>
  );
};