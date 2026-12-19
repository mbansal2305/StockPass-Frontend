import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, CalendarDays, ChevronDown, ChevronLeft, ChevronRight, Loader2, Pencil, Wallet, X } from 'lucide-react';
import { personalRentApi, RentCell, RentMatrix, RentProperty } from '../../api/personalRent';
import { useApp } from '../../context/AppContext';
import { compareRentCreationTime, formatRentAmount, formatRentPaise, hasRentCreationTime, rentInputValue, rentPaise, rentStatus, rentTotal } from './rentLedger';
import { formatDate } from '../../utils/formatters';
import { formatDateInputValue, localDateInputValue, parseDateInputValue } from '../../utils/dateInput';
import { DateInput } from '../common/DateInput';
import { ConfirmationModal } from '../common/ConfirmationModal';
import { RentDashboardCards, RentGrandSummarySection } from './RentOverview';

type RentDialog =
  | { type: 'rent'; property: RentProperty; month: number; monthName: string; cell: RentCell }
  | { type: 'expected'; property: RentProperty };

type RentSection = 'matrix' | 'expected' | 'history' | 'summary';

const rentSections: { id: RentSection; label: string }[] = [
  { id: 'matrix', label: 'Rent matrix' },
  { id: 'expected', label: 'Expected rent' },
  { id: 'history', label: 'Receipt history' },
  { id: 'summary', label: 'Grand total' },
];

const inputClass = 'w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600';
const money = (value: string | null) => {
  if (value === null) return 'Not set';
  return formatRentAmount(value);
};

const RentPropertyFilter: React.FC<{
  sectionName: string;
  properties: RentProperty[];
  value: string;
  onChange: (value: string) => void;
}> = ({ sectionName, properties, value, onChange }) => {
  const detailsRef = useRef<HTMLDetailsElement>(null);
  const selected = properties.find(property => String(property.id) === value)?.name ?? 'All properties';

  useEffect(() => {
    const dismiss = (event: PointerEvent) => {
      if (!detailsRef.current?.contains(event.target as Node) && detailsRef.current) detailsRef.current.open = false;
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && detailsRef.current?.open) {
        detailsRef.current.open = false;
        detailsRef.current.querySelector('summary')?.focus();
      }
    };
    document.addEventListener('pointerdown', dismiss);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', dismiss);
      document.removeEventListener('keydown', escape);
    };
  }, []);

  const options = [{ id: 'all', name: 'All properties' }, ...properties.map(property => ({ id: String(property.id), name: property.name }))];
  return <details ref={detailsRef} className="relative ml-auto w-32 shrink-0 sm:w-44">
    <summary aria-label={`Property for ${sectionName}: ${selected}`} className="flex min-h-10 cursor-pointer list-none items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 [&::-webkit-details-marker]:hidden">
      <span className="min-w-0 flex-1 truncate">{selected}</span>
      <ChevronDown className="h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
    </summary>
    <div role="group" aria-label={`Choose property for ${sectionName}`} className="absolute right-0 top-full z-30 mt-1 max-h-60 w-64 max-w-[calc(100vw-3.5rem)] overflow-y-auto rounded-lg border border-slate-200 bg-white py-1 shadow-lg">
      {options.map(option => <button key={option.id} type="button" aria-pressed={value === option.id}
        onClick={() => {
          onChange(option.id);
          if (detailsRef.current) {
            detailsRef.current.open = false;
            detailsRef.current.querySelector('summary')?.focus();
          }
        }}
        className={`block min-h-10 w-full break-words px-3 py-2 text-left text-sm hover:bg-blue-50 ${value === option.id ? 'bg-blue-50 font-semibold text-blue-700' : 'text-slate-800'}`}>
        {option.name}
      </button>)}
    </div>
  </details>;
};

export const PersonalRentScreen: React.FC = () => {
  const { currentUser, showToast } = useApp();
  const [year, setYear] = useState(new Date().getFullYear());
  const [yearWindowStart, setYearWindowStart] = useState(() => Math.max(1, year - 5));
  const [section, setSection] = useState<RentSection>('matrix');
  const [properties, setProperties] = useState<RentProperty[]>([]);
  const [matrix, setMatrix] = useState<RentMatrix | null>(null);
  const [propertyFilter, setPropertyFilter] = useState('all');
  const [collapsedProperties, setCollapsedProperties] = useState<Set<number>>(() => new Set());
  const [revision, setRevision] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [dialog, setDialog] = useState<RentDialog | null>(null);
  const [pendingExpected, setPendingExpected] = useState<{ property: RentProperty; amount: string } | null>(null);
  const confirmationRef = useRef<HTMLDivElement>(null);
  const mobileMatrixRef = useRef<HTMLDivElement>(null);
  const initializedMonthRows = useRef(new WeakSet<HTMLElement>());
  const [amount, setAmount] = useState('');
  const [exactAmount, setExactAmount] = useState('');
  const [receivedDate, setReceivedDate] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (currentUser?.role !== 'OWNER') return;
    let active = true;
    setLoading(true);
    setLoadError('');
    setMatrix(null);
    Promise.all([personalRentApi.properties(), personalRentApi.year(year)])
      .then(([nextProperties, nextMatrix]) => {
        if (!active) return;
        if (nextMatrix.year !== year) throw new Error('Rent matrix returned a different year');
        setProperties(nextProperties);
        setPropertyFilter(current => current === 'all' || nextProperties.some(property => String(property.id) === current) ? current : 'all');
        setMatrix(nextMatrix);
      })
      .catch(error => {
        if (active) setLoadError(error instanceof Error ? error.message : 'Unable to load rent records');
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [year, revision, currentUser?.role]);

  useEffect(() => {
    if (pendingExpected) confirmationRef.current?.focus();
  }, [pendingExpected]);

  useEffect(() => {
    const scrollToCurrentMonth = () => {
      mobileMatrixRef.current?.querySelectorAll<HTMLElement>('[data-rent-months]').forEach(row => {
        if (initializedMonthRows.current.has(row) || row.clientWidth === 0) return;
        const month = row.querySelector<HTMLElement>('[data-current-month]');
        if (!month) return;
        row.scrollLeft += month.getBoundingClientRect().left - row.getBoundingClientRect().left
          - (row.clientWidth - month.offsetWidth) / 2;
        initializedMonthRows.current.add(row);
      });
    };
    const frame = requestAnimationFrame(scrollToCurrentMonth);
    window.addEventListener('resize', scrollToCurrentMonth);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', scrollToCurrentMonth);
    };
  }, [matrix, loading, propertyFilter, section, collapsedProperties]);

  if (currentUser?.role !== 'OWNER') {
    return <div className="rounded-xl border border-amber-200 bg-amber-50 p-8 text-sm text-amber-800">Only owners can access personal records.</div>;
  }

  const selectYear = (nextYear: number) => {
    setYear(nextYear);
    setYearWindowStart(start => nextYear < start ? nextYear : nextYear > start + 5 ? nextYear - 5 : start);
  };

  const setAmountFromValue = (value: string | null) => {
    setAmount(rentInputValue(value));
    setExactAmount(value ?? '');
  };

  const openRent = (property: RentProperty, month: number, monthName: string, cell: RentCell) => {
    setAmountFromValue(cell.rent_amount);
    setReceivedDate(cell.rcvd_date ?? localDateInputValue());
    setDialog({ type: 'rent', property, month, monthName, cell });
  };

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!dialog || saving || pendingExpected) return;
    const value = exactAmount.trim();
    if (!/^\d+(?:\.\d{1,2})?$/.test(value)) {
      showToast('Enter a non-negative amount with up to two decimal places', 'error');
      return;
    }
    if (dialog.type === 'rent' && parseDateInputValue(formatDateInputValue(receivedDate)) !== receivedDate) {
      showToast('Enter a valid receipt date', 'error');
      return;
    }
    if (dialog.type === 'expected') {
      setPendingExpected({ property: dialog.property, amount: value });
      return;
    }
    setSaving(true);
    try {
      if (dialog.cell.id !== null) {
        await personalRentApi.update(dialog.cell.id, value, receivedDate);
      } else {
        await personalRentApi.add({ property_id: dialog.property.id, year, month: dialog.month, rent_amount: value, rcvd_date: receivedDate });
      }
      showToast('Rent saved successfully', 'success');
      setDialog(null);
      setRevision(value => value + 1);
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Unable to save rent', 'error');
    } finally {
      setSaving(false);
    }
  };

  const confirmExpected = async () => {
    if (!pendingExpected || saving) return;
    setSaving(true);
    try {
      await personalRentApi.updateExpected(pendingExpected.property.id, pendingExpected.amount);
      showToast('Expected rent updated successfully', 'success');
      setPendingExpected(null);
      setDialog(null);
      setRevision(value => value + 1);
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Unable to save expected rent', 'error');
    } finally {
      setSaving(false);
    }
  };

  const visibleProperties = (matrix?.properties ?? [])
    .map(property => properties.find(item => item.id === property.id))
    .filter((property): property is RentProperty => Boolean(property) && (propertyFilter === 'all' || String(property?.id) === propertyFilter));
  const hasCollapsedProperties = visibleProperties.some(property => collapsedProperties.has(property.id));

  const toggleAllProperties = () => {
    setCollapsedProperties(current => {
      const next = new Set(current);
      visibleProperties.forEach(property => {
        if (hasCollapsedProperties) next.delete(property.id);
        else next.add(property.id);
      });
      return next;
    });
  };

  const propertyTotals = visibleProperties.map(property => rentTotal(
    (matrix?.months ?? []).map(month => month.rents.find(item => item.property_id === property.id))
  ));
  const recordedTotal = propertyTotals.some(total => total === null)
    ? null
    : propertyTotals.reduce<bigint>((sum, total) => sum + (total ?? 0n), 0n);
  const recordedCount = (matrix?.months ?? []).reduce((count, month) => count + visibleProperties.filter(property =>
    month.rents.some(cell => cell.property_id === property.id && cell.id !== null)).length, 0);
  const history = (matrix?.months ?? []).flatMap(month => visibleProperties.flatMap(property => {
    const cell = month.rents.find(item => item.property_id === property.id);
    return cell && cell.id !== null ? [{ property, month, cell }] : [];
  })).sort((a, b) => compareRentCreationTime(a.cell, b.cell));
  const historyHasMissingCreationTime = history.some(({ cell }) => !hasRentCreationTime(cell));
  const exactPaise = rentPaise(exactAmount);

  const renderCell = (property: RentProperty, month: RentMatrix['months'][number], mobile = false) => {
    const cell = month.rents.find(item => item.property_id === property.id);
    if (!cell) return <span className="block p-2 text-center text-[10px] text-rose-700">{mobile && <span className="mb-1 block font-semibold">{month.month_name.slice(0, 3)}</span>}Unavailable</span>;
    const recorded = cell.id !== null;
    const statusCode = rentStatus(cell);
    const status = statusCode === 'unrecorded' ? 'Not recorded' : statusCode === 'unknown' ? 'Recorded' : statusCode === 'partial' ? 'Below expected' : 'Meets expected';
    const colour = status === 'Below expected' ? 'bg-amber-50 text-amber-800' : status === 'Meets expected' ? 'bg-emerald-50 text-emerald-800' : recorded ? 'bg-blue-50 text-blue-800' : 'text-slate-500 hover:bg-slate-50';
    const description = `${property.name}, ${month.month_name} ${year}: ${recorded ? money(cell.rent_amount) : status}${recorded ? `, expected ${money(cell.expected_rent)}, ${status}, received ${cell.rcvd_date ? formatDate(cell.rcvd_date) : 'date not provided'}` : ''}`;
    const content = <>{mobile && <span className="mb-1 block font-medium">{month.month_name.slice(0, 3)}</span>}
      <span className="block font-semibold">{recorded ? (mobile ? money(cell.rent_amount) : money(cell.rent_amount).replace('₹', '')) : mobile ? 'Record rent' : '+'}</span></>;
    const className = `block h-full w-full rounded-md text-center ${mobile ? 'min-h-16 break-words px-2 py-2 text-xs' : 'break-all px-0.5 py-3 text-[10px]'} ${colour}`;
    return <button type="button" onClick={() => openRent(property, month.month, month.month_name, cell)} aria-label={description} title={description} className={className}>{content}</button>;
  };

  return (
    <div className="flex flex-col gap-3 sm:gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-bold tracking-tight text-slate-900"><Wallet className="h-5 w-5 text-blue-600" /> Rent</h1>
          <p className="mt-0.5 text-xs text-slate-500">Amounts are rounded for display; totals and comparisons use exact values.</p>
        </div>
        <div role="group" aria-label="Select rent year" className="flex w-full items-center gap-0.5 rounded-xl border border-slate-200 bg-slate-100 p-1 sm:w-auto">
          <span className="hidden px-2 text-xs font-medium text-slate-500 sm:inline">Year:</span>
          <button type="button" aria-label="Previous year" onClick={() => selectYear(year - 1)} disabled={year <= 1} className="rounded-lg p-1.5 text-slate-600 hover:bg-white disabled:opacity-40"><ChevronLeft className="h-4 w-4" /></button>
          {Array.from({ length: 6 }, (_, index) => yearWindowStart + index).map(option => <button key={option} type="button"
            onClick={() => selectYear(option)} aria-pressed={year === option}
            className={`min-w-0 flex-1 rounded-lg px-1 py-1.5 text-xs font-semibold transition-colors sm:flex-none sm:px-2.5 ${year === option ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-600 hover:bg-white/70'}`}>
            {option}
          </button>)}
          <button type="button" aria-label="Next year" onClick={() => selectYear(year + 1)} disabled={year >= 9999} className="rounded-lg p-1.5 text-slate-600 hover:bg-white disabled:opacity-40"><ChevronRight className="h-4 w-4" /></button>
        </div>
      </div>

      <RentDashboardCards year={year} revision={revision} propertyCount={loading || loadError ? null : properties.length} />

      <div role="group" aria-label="Rent sections" className="flex min-w-0 gap-1 overflow-x-auto rounded-xl border border-slate-200 bg-slate-100 p-1 xl:hidden">
        {rentSections.map(item => <button key={item.id} type="button" aria-pressed={section === item.id} onClick={() => setSection(item.id)}
          className={`shrink-0 rounded-lg px-3 py-2 text-xs font-semibold ${section === item.id ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-600 hover:bg-white/70'}`}>
          {item.label}
        </button>)}
      </div>

      <div className={`${section === 'summary' ? 'hidden' : 'flex'} flex-col gap-5 xl:flex`}>
      {loading ? <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500"><Loader2 className="mr-2 inline h-4 w-4 animate-spin" />Loading rent records...</div>
        : loadError ? <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          {loadError} <button type="button" onClick={() => setRevision(value => value + 1)} className="ml-2 font-semibold underline">Try again</button>
        </div>
          : properties.length === 0 ? <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">No rent properties found. Mark a property for rent in Personal Master Data to get started.</div>
            : <>
              <div className="grid min-w-0 items-start gap-5 xl:grid-cols-[minmax(0,1fr)_16rem]">
                <div className={`${section === 'matrix' || section === 'history' ? 'flex' : 'hidden'} min-w-0 flex-col gap-5 xl:flex`}>
                <section className={`${section === 'matrix' ? 'block' : 'hidden'} min-w-0 rounded-xl border border-slate-200 bg-white shadow-2xs xl:block`}>
                  <div className="border-b border-slate-100 p-4">
                    <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                      <div>
                        <h2 className="text-sm font-bold text-slate-900">Rent matrix · {year}</h2>
                        <p className="mt-1 text-xs text-slate-500">Select a month to record or edit rent.</p>
                      </div>
                      <div className="flex items-center gap-2">
                        {visibleProperties.length > 0 && <button type="button" onClick={toggleAllProperties}
                          className="min-h-10 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 lg:hidden">
                          {hasCollapsedProperties ? 'Expand all' : 'Collapse all'}
                        </button>}
                        <RentPropertyFilter sectionName="rent matrix" properties={properties} value={propertyFilter} onChange={setPropertyFilter} />
                      </div>
                    </div>
                    {/* {visibleProperties.length > 0 && <p className="mt-1 text-xs font-medium text-slate-600">Displayed properties: {recordedTotal === null ? 'Total unavailable' : formatRentPaise(recordedTotal)} · {recordedCount} recorded months</p>} */}
                    <div className="flex flex-wrap gap-3 text-[11px] font-medium text-slate-600">
                      {/* <span><span className="mr-1 inline-block h-2.5 w-2.5 rounded-sm bg-emerald-200" />Meets expected</span>
                      <span><span className="mr-1 inline-block h-2.5 w-2.5 rounded-sm bg-amber-200" />Below expected</span>
                      <span><span className="mr-1 inline-block h-2.5 w-2.5 rounded-sm bg-blue-200" />No comparable snapshot</span> */}
                    </div>
                  </div>
                  {visibleProperties.length === 0 ? <p className="p-6 text-center text-sm text-slate-500">No rent data for the selected property in this year.</p> : <>
                    <div className="hidden lg:block">
                      <table className="w-full table-fixed text-left">
                        <thead className="bg-slate-50 text-[10px] font-semibold uppercase tracking-wide text-slate-500"><tr><th scope="col" className="w-[16%] px-2 py-3">Property</th>{matrix?.months.map(month => <th scope="col" key={month.month} title={month.month_name} className="px-0.5 py-3 text-center">{month.month_name.slice(0, 3)}</th>)}<th scope="col" className="w-[12%] px-2 py-3 text-right">Total</th></tr></thead>
                        <tbody className="divide-y divide-slate-100">{visibleProperties.map((property, index) => <tr key={property.id}>
                          <th scope="row" className="break-words px-2 py-3 text-xs font-semibold text-slate-800">{property.name}<span className="mt-1 block break-all text-[10px] font-normal text-slate-500">Current Exp: {money(property.expected_rent)}</span></th>
                          {matrix?.months.map(month => <td key={month.month} className="border-l border-slate-100 p-0.5">{renderCell(property, month)}</td>)}
                          <td className="break-all border-l border-slate-100 px-2 py-3 text-right text-xs font-semibold text-slate-800">{propertyTotals[index] === null ? 'Unavailable' : formatRentPaise(propertyTotals[index])}</td>
                        </tr>)}</tbody>
                      </table>
                    </div>
                    <div ref={mobileMatrixRef} className="divide-y divide-slate-100 lg:hidden">
                      {visibleProperties.map((property, index) => <details key={property.id} open={!collapsedProperties.has(property.id)} className="group min-w-0 p-3 sm:p-4">
                        <summary onClick={event => {
                          event.preventDefault();
                          setCollapsedProperties(current => {
                            const next = new Set(current);
                            if (next.has(property.id)) next.delete(property.id);
                            else next.add(property.id);
                            return next;
                          });
                        }} className="flex cursor-pointer list-none items-center gap-2 [&::-webkit-details-marker]:hidden">
                          <ChevronRight className="h-4 w-4 shrink-0 text-slate-500 transition-transform group-open:rotate-90" aria-hidden="true" />
                          <h3 className="min-w-0 flex-1 break-words text-sm font-bold text-slate-800">{property.name}</h3>
                          <div className="text-right text-[10px] text-slate-500">Year total<div className="mt-0.5 break-all text-xs font-semibold text-slate-800">{propertyTotals[index] === null ? 'Unavailable' : formatRentPaise(propertyTotals[index])}</div></div>
                        </summary>
                        <div data-rent-months role="group" aria-label={`${property.name} monthly rent, scroll horizontally`} tabIndex={0} className="mt-3 flex min-w-0 gap-2 overflow-x-auto pb-2">
                          {matrix?.months.map(month => <div key={month.month} data-current-month={month.month === new Date().getMonth() + 1 ? '' : undefined} className="w-28 shrink-0 overflow-hidden rounded-lg border border-slate-100">{renderCell(property, month, true)}</div>)}
                        </div>
                      </details>)}
                    </div>
                  </>}
                </section>
              <section className={`${section === 'history' ? 'block' : 'hidden'} rounded-xl border border-slate-200 bg-white shadow-2xs xl:block`}>
                <div className="border-b border-slate-100 p-4">
                  <div className="flex items-center gap-2">
                    <h2 className="min-w-0 flex-1 text-sm font-bold text-slate-900">Receipt history · {year}</h2>
                    <RentPropertyFilter sectionName="receipt history" properties={properties} value={propertyFilter} onChange={setPropertyFilter} />
                  </div>
                  <span className="mt-2 inline-block rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600">{history.length} entries</span>
                </div>
                {historyHasMissingCreationTime && <p role="status" className="border-b border-amber-100 bg-amber-50 px-4 py-2 text-xs text-amber-800">Some entries have no valid creation timestamp and are shown last. The API must provide c_at as a timestamp with a timezone.</p>}
                {history.length === 0 ? <p className="p-6 text-center text-sm text-slate-500">No recorded rent for this selection.</p>
                  : <div className="overflow-x-auto"><table className="w-full min-w-[36rem] text-left text-xs">
                    <thead className="bg-slate-50 text-slate-500"><tr><th scope="col" className="px-4 py-3">Property</th><th scope="col" className="px-4 py-3">Rent month</th><th scope="col" className="px-4 py-3">Amount</th><th scope="col" className="px-4 py-3">Date received</th><th scope="col" className="px-4 py-3">Receipt status</th></tr></thead>
                    <tbody className="divide-y divide-slate-100">{history.map(({ property, month, cell }) => {
                      const status = rentStatus(cell);
                      return <tr key={`${property.id}-${month.month}`}>
                        <td className="px-4 py-3 font-semibold text-slate-800">{property.name}</td><td className="px-4 py-3 text-slate-600">{month.month_name} {year}</td><td className="px-4 py-3 font-semibold text-slate-800">{money(cell.rent_amount)}</td><td className="px-4 py-3 text-slate-600">{cell.rcvd_date ? formatDate(cell.rcvd_date) : 'Not provided'}</td>
                        <td className="px-4 py-3"><span title={status === 'unknown' ? 'Expected or recorded amount unavailable' : undefined} className={`inline-flex whitespace-nowrap rounded-full border px-2 py-1 text-[11px] font-semibold ${status === 'paid' ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : status === 'partial' ? 'border-amber-200 bg-amber-50 text-amber-700' : 'border-slate-200 bg-slate-50 text-slate-600'}`}>{status === 'paid' ? 'Fully paid' : status === 'partial' ? 'Partial' : 'Unknown'}</span></td>
                      </tr>;
                    })}</tbody>
                  </table></div>}
              </section>
                </div>
                <section className={`${section === 'expected' ? 'block' : 'hidden'} order-first self-start rounded-xl border border-slate-200 bg-white p-4 shadow-2xs xl:order-last xl:block`}>
                  <h2 className="text-sm font-bold text-slate-900">Expected rent</h2>
                  <p className="mt-1 text-xs text-slate-500">Changes apply to future entries, not existing snapshots.</p>
                  <div className="mt-3 grid grid-cols-2 gap-2 sm:mt-4 sm:grid-cols-3 xl:max-h-96 xl:grid-cols-1 xl:overflow-y-auto">
                    {properties.map(property => (
                      <div key={property.id} className="flex items-center justify-between gap-3 rounded-lg border border-slate-100 bg-slate-50 p-3">
                        <div className="min-w-0"><div className="break-words text-sm font-semibold text-slate-800">{property.name}</div><div className="mt-1 text-xs text-slate-600">Current: {money(property.expected_rent)}</div><div className="mt-1 text-[11px] text-slate-500">Previous: {money(property.prev_expected_rent)}</div></div>
                        <button type="button" onClick={() => { setAmountFromValue(property.expected_rent); setDialog({ type: 'expected', property }); }} aria-label={`Update expected rent for ${property.name}`} className="shrink-0 rounded-lg border border-slate-200 bg-white p-2 text-slate-600 hover:border-blue-200 hover:text-blue-700"><Pencil className="h-4 w-4" /></button>
                      </div>
                    ))}
                  </div>
                </section>
              </div>
            </>}
      </div>

      <div className={`${section === 'summary' ? 'block' : 'hidden'} min-w-0 xl:block`}>
        <RentGrandSummarySection revision={revision} />
      </div>

      {dialog && !pendingExpected && <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
        <div role="dialog" aria-modal="true" aria-labelledby="rent-dialog-title" aria-describedby="rent-dialog-context" className="max-h-full w-full max-w-md overflow-y-auto rounded-xl bg-white p-5 shadow-xl">
          <div className="flex items-start justify-between gap-3">
            <h2 id="rent-dialog-title" className="text-base font-bold text-slate-900">{dialog.type === 'expected' ? 'Update expected rent' : 'Record / Edit Received Rent'}</h2>
            <button type="button" aria-label="Close dialog" disabled={saving} onClick={() => setDialog(null)} className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"><X className="h-5 w-5" /></button>
          </div>
          <div id="rent-dialog-context" className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-blue-100 bg-blue-50 px-3 py-2.5">
            <div className="min-w-0"><span className="block text-[11px] font-medium text-slate-500">Property</span><span className="block break-words text-sm font-bold text-slate-900">{dialog.property.name}</span></div>
            {dialog.type === 'rent' && <div className="flex items-center gap-1.5 rounded-md bg-white px-2.5 py-1.5 text-xs font-semibold text-blue-800"><CalendarDays className="h-4 w-4" aria-hidden="true" />{dialog.monthName} {year}</div>}
            {dialog.type === 'expected' && <div><span className="block text-[11px] font-medium text-slate-500">Current expected rent</span><span className="block text-sm font-bold text-slate-900">{money(dialog.property.expected_rent)}</span></div>}
          </div>
          <form onSubmit={save} className="mt-5">
            <label htmlFor="rent-amount" className="mb-1 block text-xs font-medium text-slate-600">{dialog.type === 'expected' ? 'New expected rent' : 'Amount received (₹)'}</label>
            <input id="rent-amount" autoFocus required inputMode="decimal" value={amount} onChange={event => { setAmount(event.target.value); setExactAmount(event.target.value); }} onBlur={() => setAmount(rentInputValue(exactAmount))} placeholder="0" className={inputClass} />
            {dialog.type === 'expected' ? <div role="note" className="mt-3 flex gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs leading-relaxed text-amber-900">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <p>New rent entries for this property will use this amount as their expected rent. Existing entries will keep their original expected rent.</p>
            </div> : <p className="mt-2 text-xs text-slate-500">{dialog.cell.id === null ? `Current expected rent: ${money(dialog.property.expected_rent)}` : `Expected rent snapshot: ${money(dialog.cell.expected_rent)}`}</p>}
            {exactPaise !== null && exactPaise % 100n !== 0n && <p className="mt-1 text-xs text-slate-500">The displayed amount is rounded; the exact value will be saved.</p>}
            {dialog.type === 'rent' && <>
              <label htmlFor="rent-received-date" className="mb-1 mt-4 block text-xs font-medium text-slate-600">Date received <span className="text-red-600">*</span></label>
              <DateInput id="rent-received-date" value={receivedDate} onChange={setReceivedDate} required disabled={saving} />
              <div className="mt-4 flex gap-2">
                <button type="button" disabled={saving || (dialog.cell.id === null ? dialog.property.expected_rent : dialog.cell.expected_rent) === null}
                  onClick={() => setAmountFromValue(dialog.cell.id === null ? dialog.property.expected_rent : dialog.cell.expected_rent)}
                  className="flex-1 rounded-lg bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 disabled:opacity-50">Apply expected ({money(dialog.cell.id === null ? dialog.property.expected_rent : dialog.cell.expected_rent)})</button>
                <button type="button" disabled={saving} onClick={() => setAmountFromValue(null)} className="rounded-lg bg-red-50 px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-100 disabled:opacity-50">Clear amount</button>
              </div>
            </>}
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" disabled={saving} onClick={() => setDialog(null)} className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600">Cancel</button>
              <button type="submit" disabled={saving} className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50">{saving ? 'Saving...' : 'Save'}</button>
            </div>
          </form>
        </div>
      </div>}
      {pendingExpected && <div ref={confirmationRef} role="alertdialog" aria-modal="true" aria-label="Confirm expected rent update" tabIndex={-1}
        onKeyDown={event => { if (event.key === 'Escape' && !saving) setPendingExpected(null); }}>
        <ConfirmationModal
          isOpen
          title="Confirm expected rent update"
          message={<>Update <strong>{pendingExpected.property.name}</strong> from <strong>{money(pendingExpected.property.expected_rent)}</strong> to <strong>{money(pendingExpected.amount)}</strong>?</>}
          confirmLabel={saving ? 'Saving...' : 'Confirm update'}
          variant="warning"
          disabled={saving}
          onConfirm={() => void confirmExpected()}
          onCancel={() => setPendingExpected(null)}
        />
      </div>}
    </div>
  );
};
