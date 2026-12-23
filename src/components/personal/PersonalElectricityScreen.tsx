import React, { useEffect, useRef, useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight, CircleDollarSign, Copy, Loader2, X, Zap } from 'lucide-react';
import { personalElectricityApi, ElectricityBill, ElectricityDashboard, ElectricityMatrix, ElectricityProperty } from '../../api/personalElectricity';
import type { RentGrandSummary } from '../../api/personalRent';
import { useApp } from '../../context/AppContext';
import { formatDate } from '../../utils/formatters';
import { formatDateInputValue, localDateInputValue, parseDateInputValue } from '../../utils/dateInput';
import { DateInput } from '../common/DateInput';
import { compareRentCreationTime, formatRentAmount, formatRentPaise, hasRentCreationTime, rentPaise } from './rentLedger';
import { PropertyFilter } from './PropertyFilter';
import { scrollCurrentMonthRows } from './scrollCurrentMonth';

type Dialog = { property: ElectricityProperty; month: number; monthName: string; cell: ElectricityBill };
type Section = 'matrix' | 'history' | 'summary';

const money = (value: string | null) => value === null ? 'Not provided' : formatRentAmount(value);

const ElectricityDashboardCard: React.FC<{ year: number; revision: number; propertyCount: number | null }> = ({ year, revision, propertyCount }) => {
  const [dashboard, setDashboard] = useState<ElectricityDashboard | null>(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    setDashboard(null);
    setError('');
    personalElectricityApi.dashboard(year)
      .then(data => { if (active) setDashboard(data); })
      .catch(reason => { if (active) setError(reason instanceof Error ? reason.message : 'Unable to load electricity dashboard'); });
    return () => { active = false; };
  }, [year, revision, attempt]);

  if (error) return <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
    {error} <button type="button" onClick={() => setAttempt(value => value + 1)} className="ml-2 font-semibold underline">Try again</button>
  </div>;
  if (!dashboard || dashboard.year !== year) return <div className="rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-500">Loading electricity dashboard...</div>;

  return <section aria-label={`Electricity dashboard for ${year}`} className="grid grid-cols-2 gap-2 sm:gap-3">
    <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white p-3 shadow-2xs sm:p-4">
      <div><div className="text-[10px] font-medium uppercase text-slate-500 sm:text-xs">Recorded electricity · {year}</div><div className="mt-1 break-words text-lg font-bold text-slate-900 sm:text-xl">{money(dashboard.recorded_electricity)}</div><p className="mt-1 text-xs text-slate-500">All electricity properties</p></div>
      <span className="rounded-lg bg-emerald-50 p-2 text-emerald-600"><CircleDollarSign className="h-5 w-5" aria-hidden="true" /></span>
    </div>
    <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white p-3 shadow-2xs sm:p-4">
      <div><div className="text-[10px] font-medium uppercase text-slate-500 sm:text-xs">Electricity properties</div><div className="mt-1 text-lg font-bold text-slate-900 sm:text-xl">{propertyCount === null ? '—' : propertyCount}</div><p className="mt-1 text-xs text-slate-500">Electricity-enabled properties</p></div>
      <span className="rounded-lg bg-amber-50 p-2 text-amber-600"><Zap className="h-5 w-5" aria-hidden="true" /></span>
    </div>
  </section>;
};

const ElectricitySummary: React.FC<{ revision: number }> = ({ revision }) => {
  const [summary, setSummary] = useState<RentGrandSummary | null>(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    setSummary(null);
    setError('');
    personalElectricityApi.grandSummary()
      .then(data => { if (active) setSummary(data); })
      .catch(reason => { if (active) setError(reason instanceof Error ? reason.message : 'Unable to load electricity grand summary'); });
    return () => { active = false; };
  }, [revision, attempt]);

  return <section className="min-w-0 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xs">
    <div className="border-b border-slate-100 p-4"><h2 className="text-sm font-bold text-slate-900">Grand summary</h2><p className="mt-1 text-xs text-slate-500">Recorded electricity across all years and properties. Not affected by the property filter.</p></div>
    {error ? <div role="alert" className="p-4 text-sm text-red-700">{error} <button type="button" onClick={() => setAttempt(value => value + 1)} className="ml-2 font-semibold underline">Try again</button></div>
      : !summary ? <p className="p-6 text-center text-sm text-slate-500">Loading grand summary...</p>
        : summary.properties.length === 0 ? <p className="p-6 text-center text-sm text-slate-500">No grand summary data available.</p>
          : <div className="overflow-x-auto"><table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500"><tr><th scope="col" className="min-w-40 px-4 py-3">Property</th>{summary.years.map(year => <th scope="col" key={year} className="min-w-28 px-4 py-3 text-right">{year}</th>)}<th scope="col" className="min-w-32 px-4 py-3 text-right">Grand total</th></tr></thead>
            <tbody className="divide-y divide-slate-100">{summary.properties.map(property => <tr key={property.property_id}>
              <th scope="row" className="px-4 py-3 font-semibold text-slate-800">{property.property_name}</th>
              {summary.years.map(year => <td key={year} className="whitespace-nowrap px-4 py-3 text-right text-slate-600">{money(property.yearly_totals[String(year)])}</td>)}
              <td className="whitespace-nowrap px-4 py-3 text-right font-semibold text-slate-900">{money(property.grand_total)}</td>
            </tr>)}</tbody>
            <tfoot className="border-t border-slate-200 bg-slate-50 font-semibold text-slate-900"><tr><th scope="row" className="px-4 py-3">Total</th>{summary.years.map(year => <td key={year} className="whitespace-nowrap px-4 py-3 text-right">{money(summary.totals_by_year[String(year)])}</td>)}<td className="whitespace-nowrap px-4 py-3 text-right">{money(summary.grand_total)}</td></tr></tfoot>
          </table></div>}
  </section>;
};

export const PersonalElectricityScreen: React.FC = () => {
  const { currentUser, showToast } = useApp();
  const [year, setYear] = useState(new Date().getFullYear());
  const [yearWindowStart, setYearWindowStart] = useState(() => Math.max(1, year - 5));
  const [section, setSection] = useState<Section>('matrix');
  const [matrix, setMatrix] = useState<ElectricityMatrix | null>(null);
  const [propertyFilter, setPropertyFilter] = useState('all');
  const [collapsedProperties, setCollapsedProperties] = useState<Set<number>>(() => new Set());
  const [revision, setRevision] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [amount, setAmount] = useState('');
  const [receivedDate, setReceivedDate] = useState('');
  const [saving, setSaving] = useState(false);
  const mobileMatrixRef = useRef<HTMLDivElement>(null);
  const initializedMonthRows = useRef(new WeakSet<HTMLElement>());

  useEffect(() => {
    if (currentUser?.role !== 'OWNER') return;
    let active = true;
    setLoading(true);
    setLoadError('');
    setMatrix(null);
    personalElectricityApi.year(year)
      .then(data => {
        if (!active) return;
        setMatrix(data);
        setPropertyFilter(current => current === 'all' || data.properties.some(property => String(property.id) === current) ? current : 'all');
      })
      .catch(error => { if (active) setLoadError(error instanceof Error ? error.message : 'Unable to load electricity bills'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [year, revision, currentUser?.role]);

  const scrollToCurrentMonth = () => scrollCurrentMonthRows(mobileMatrixRef.current, '[data-electricity-months]', initializedMonthRows.current);

  useEffect(() => {
    const frame = requestAnimationFrame(scrollToCurrentMonth);
    window.addEventListener('resize', scrollToCurrentMonth);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', scrollToCurrentMonth);
    };
  }, [matrix, loading, propertyFilter, section, collapsedProperties]);

  if (currentUser?.role !== 'OWNER') return <div className="rounded-xl border border-amber-200 bg-amber-50 p-8 text-sm text-amber-800">Only owners can access personal records.</div>;

  const selectYear = (next: number) => {
    setYear(next);
    setYearWindowStart(start => next < start ? next : next > start + 5 ? next - 5 : start);
  };
  const openBill = (property: ElectricityProperty, month: ElectricityMatrix['months'][number], cell: ElectricityBill) => {
    setAmount(cell.electricity_amount ?? '');
    setReceivedDate(cell.rcvd_date ?? localDateInputValue());
    setDialog({ property, month: month.month, monthName: month.month_name, cell });
  };
  const copyIvrs = async (ivrs: string | null) => {
    if (!ivrs) return;
    try {
      await navigator.clipboard.writeText(ivrs);
      showToast('IVRS copied', 'success');
    } catch (error) {
      showToast(error instanceof Error ? `Could not copy IVRS: ${error.message}` : 'Could not copy IVRS', 'error');
    }
  };
  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!dialog || saving) return;
    const value = amount.trim();
    if (!/^\d+(?:\.\d{1,2})?$/.test(value)) {
      showToast('Enter a non-negative amount with up to two decimal places', 'error');
      return;
    }
    if (parseDateInputValue(formatDateInputValue(receivedDate)) !== receivedDate) {
      showToast('Enter a valid receipt date', 'error');
      return;
    }
    setSaving(true);
    try {
      if (dialog.cell.id !== null) await personalElectricityApi.update(dialog.cell.id, value, receivedDate);
      else await personalElectricityApi.add({ property_id: dialog.property.id, year, month: dialog.month, electricity_amount: value, rcvd_date: receivedDate });
      showToast('Electricity bill saved successfully', 'success');
      setDialog(null);
      setRevision(value => value + 1);
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Unable to save electricity bill', 'error');
    } finally {
      setSaving(false);
    }
  };

  const properties = matrix?.properties ?? [];
  const months = [...(matrix?.months ?? [])].sort((a, b) => a.month - b.month);
  const visibleProperties = properties.filter(property => propertyFilter === 'all' || String(property.id) === propertyFilter);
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
  const history = months.flatMap(month => visibleProperties.flatMap(property => {
    const cell = month.electricity_bills.find(item => item.property_id === property.id);
    return cell && cell.id !== null ? [{ property, month, cell }] : [];
  })).sort((a, b) => compareRentCreationTime(a.cell, b.cell));
  const renderCell = (property: ElectricityProperty, month: ElectricityMatrix['months'][number], mobile = false) => {
    const cell = month.electricity_bills.find(item => item.property_id === property.id);
    if (!cell) return <span className="text-xs text-red-700">Unavailable</span>;
    const recorded = cell.id !== null;
    const description = `${property.name}, ${month.month_name} ${year}: ${recorded ? `${money(cell.electricity_amount)}, received ${cell.rcvd_date ? formatDate(cell.rcvd_date) : 'date not provided'}` : 'Not recorded'}`;
    return <button type="button" onClick={() => openBill(property, month, cell)} aria-label={description} title={description} className={`block h-full w-full rounded-md px-2 py-3 text-center text-xs ${recorded ? 'bg-blue-50 font-semibold text-blue-800' : 'text-slate-500 hover:bg-slate-50'}`}>
      {mobile && <span className="mb-1 block font-medium">{month.month_name.slice(0, 3)}</span>}{recorded ? money(cell.electricity_amount) : mobile ? 'Record bill' : '+'}
    </button>;
  };
  const totalFor = (property: ElectricityProperty) => {
    let total = 0n;
    for (const month of months) {
      const cell = month.electricity_bills.find(item => item.property_id === property.id);
      if (!cell) return 'Unavailable';
      if (cell.electricity_amount !== null) {
        const value = rentPaise(cell.electricity_amount);
        if (value === null) return 'Unavailable';
        total += value;
      }
    }
    return formatRentPaise(total);
  };

  return <div className="flex flex-col gap-3 sm:gap-5">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><h1 className="flex items-center gap-2 text-xl font-bold tracking-tight text-slate-900"><Zap className="h-5 w-5 text-blue-600" /> Electricity</h1><p className="mt-0.5 text-xs text-slate-500">Amounts are rounded for display; totals use exact values.</p></div>
      <div role="group" aria-label="Select electricity year" className="flex w-full items-center gap-0.5 rounded-xl border border-slate-200 bg-slate-100 p-1 sm:w-auto">
        <span className="hidden px-2 text-xs font-medium text-slate-500 sm:inline">Year:</span>
        <button type="button" aria-label="Previous year" onClick={() => selectYear(year - 1)} disabled={year <= 1} className="rounded-lg p-1.5 text-slate-600 hover:bg-white disabled:opacity-40"><ChevronLeft className="h-4 w-4" /></button>
        {Array.from({ length: 6 }, (_, index) => yearWindowStart + index).filter(option => option <= 9999).map(option => <button key={option} type="button" onClick={() => selectYear(option)} aria-pressed={year === option} className={`min-w-0 flex-1 rounded-lg px-1 py-1.5 text-xs font-semibold sm:flex-none sm:px-2.5 ${year === option ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-600 hover:bg-white/70'}`}>{option}</button>)}
        <button type="button" aria-label="Next year" onClick={() => selectYear(year + 1)} disabled={year >= 9999} className="rounded-lg p-1.5 text-slate-600 hover:bg-white disabled:opacity-40"><ChevronRight className="h-4 w-4" /></button>
      </div>
    </div>
    <ElectricityDashboardCard year={year} revision={revision} propertyCount={loading || loadError ? null : properties.length} />
    <div role="group" aria-label="Electricity sections" className="flex gap-1 overflow-x-auto rounded-xl border border-slate-200 bg-slate-100 p-1 xl:hidden">
      {([{ id: 'matrix', label: 'Bill matrix' }, { id: 'history', label: 'Bill history' }, { id: 'summary', label: 'Grand total' }] as const).map(item => <button key={item.id} type="button" aria-pressed={section === item.id} onClick={() => setSection(item.id)} className={`shrink-0 rounded-lg px-3 py-2 text-xs font-semibold ${section === item.id ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-600 hover:bg-white/70'}`}>{item.label}</button>)}
    </div>
    <div className={`${section === 'summary' ? 'hidden' : 'flex'} flex-col gap-5 xl:flex`}>
      {loading ? <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500"><Loader2 className="mr-2 inline h-4 w-4 animate-spin" />Loading electricity bills...</div>
        : loadError ? <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">{loadError} <button type="button" onClick={() => setRevision(value => value + 1)} className="ml-2 font-semibold underline">Try again</button></div>
          : properties.length === 0 ? <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">No electricity properties found. Mark a property for electricity in Personal Master Data to get started.</div>
            : <>
              <section className={`${section === 'matrix' ? 'block' : 'hidden'} min-w-0 rounded-xl border border-slate-200 bg-white shadow-2xs xl:block`}>
                <div className="border-b border-slate-100 p-4">
                  <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                    <div><h2 className="text-sm font-bold text-slate-900">Bill matrix · {year}</h2><p className="mt-1 text-xs text-slate-500">Select a month to record or edit a bill.</p></div>
                    <div className="flex items-center gap-2">
                      {visibleProperties.length > 0 && <button type="button" onClick={toggleAllProperties}
                        className="min-h-10 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 lg:hidden">
                        {hasCollapsedProperties ? 'Expand all' : 'Collapse all'}
                      </button>}
                      <PropertyFilter sectionName="bill matrix" properties={properties} value={propertyFilter} onChange={setPropertyFilter} />
                    </div>
                  </div>
                </div>
                <div className="hidden overflow-x-auto lg:block"><table className="w-full min-w-[60rem] table-fixed text-left">
                  <thead className="bg-slate-50 text-[10px] font-semibold uppercase tracking-wide text-slate-500"><tr><th scope="col" className="w-[16%] px-2 py-3">Property</th>{months.map(month => <th scope="col" key={month.month} title={month.month_name} className="px-0.5 py-3 text-center">{month.month_name.slice(0, 3)}</th>)}<th scope="col" className="w-[12%] px-2 py-3 text-right">Total</th></tr></thead>
                  <tbody className="divide-y divide-slate-100">{visibleProperties.map(property => <tr key={property.id}><th scope="row" className="break-words px-2 py-3 text-xs font-semibold text-slate-800"><div className="flex flex-col items-start">{property.name}{property.ivrs && <span className="flex items-center gap-1 text-[10px] font-normal text-slate-500">{property.ivrs}<button type="button" aria-label={`Copy IVRS for ${property.name}`} title="Copy IVRS" onClick={() => void copyIvrs(property.ivrs)} className="shrink-0 rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"><Copy className="h-3.5 w-3.5" /></button></span>}</div></th>{months.map(month => <td key={month.month} className="border-l border-slate-100 p-0.5">{renderCell(property, month)}</td>)}<td className="break-all border-l border-slate-100 px-2 py-3 text-right text-xs font-semibold text-slate-800">{totalFor(property)}</td></tr>)}</tbody>
                </table></div>
                <div ref={mobileMatrixRef} className="divide-y divide-slate-100 lg:hidden">{visibleProperties.map(property => <details key={property.id} open={!collapsedProperties.has(property.id)} className="group min-w-0 p-3 sm:p-4">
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
                    <div className="min-w-0 flex-1 break-words">
                      <h3 className="text-sm font-bold text-slate-800">{property.name}</h3>
                      {property.ivrs && <span className="mt-0.5 flex items-center gap-1 text-[10px] font-normal text-slate-500">{property.ivrs}<button type="button" aria-label={`Copy IVRS for ${property.name}`} title="Copy IVRS" onClick={event => {
                        event.preventDefault();
                        event.stopPropagation();
                        void copyIvrs(property.ivrs);
                      }} className="shrink-0 rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"><Copy className="h-3.5 w-3.5" /></button></span>}
                    </div>
                    <div className="text-right text-[10px] text-slate-500">Year total<div className="mt-0.5 break-all text-xs font-semibold text-slate-800">{totalFor(property)}</div></div>
                  </summary>
                  <div data-electricity-months role="group" aria-label={`${property.name} monthly bills, scroll horizontally`} tabIndex={0} className="mt-3 flex min-w-0 gap-2 overflow-x-auto pb-2">{months.map(month => <div key={month.month} data-current-month={month.month === new Date().getMonth() + 1 ? '' : undefined} className="w-28 shrink-0 rounded-lg border border-slate-100">{renderCell(property, month, true)}</div>)}</div>
                </details>)}</div>
              </section>
              <section className={`${section === 'history' ? 'block' : 'hidden'} min-w-0 rounded-xl border border-slate-200 bg-white shadow-2xs xl:block`}>
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 p-4"><div><h2 className="text-sm font-bold text-slate-900">Bill history · {year}</h2><span className="mt-2 inline-block rounded-lg bg-slate-100 px-2.5 py-1 text-xs text-slate-600">{history.length} entries</span></div><PropertyFilter sectionName="bill history" properties={properties} value={propertyFilter} onChange={setPropertyFilter} /></div>
                {history.some(({ cell }) => !hasRentCreationTime(cell)) && <p role="status" className="border-b border-amber-100 bg-amber-50 px-4 py-2 text-xs text-amber-800">Some entries have no valid creation timestamp and are shown last.</p>}
                {history.length === 0 ? <p className="p-6 text-center text-sm text-slate-500">No recorded bills for this selection.</p> : <div className="overflow-x-auto"><table className="w-full min-w-[30rem] text-left text-xs"><thead className="bg-slate-50 text-slate-500"><tr><th scope="col" className="px-4 py-3">Property</th><th scope="col" className="px-4 py-3">Bill month</th><th scope="col" className="px-4 py-3">Amount</th><th scope="col" className="px-4 py-3">Date received</th></tr></thead>
                  <tbody className="divide-y divide-slate-100">{history.map(({ property, month, cell }) => <tr key={`${property.id}-${month.month}`}><td className="px-4 py-3 font-semibold text-slate-800">{property.name}</td><td className="px-4 py-3 text-slate-600">{month.month_name} {year}</td><td className="px-4 py-3 font-semibold text-slate-800">{money(cell.electricity_amount)}</td><td className="px-4 py-3 text-slate-600">{cell.rcvd_date ? formatDate(cell.rcvd_date) : 'Not provided'}</td></tr>)}</tbody></table></div>}
              </section>
            </>}
    </div>
    <div className={`${section === 'summary' ? 'block' : 'hidden'} min-w-0 xl:block`}><ElectricitySummary revision={revision} /></div>
    {dialog && <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
      <div role="dialog" aria-modal="true" aria-labelledby="electricity-dialog-title" aria-describedby="electricity-dialog-context" className="max-h-full w-full max-w-md overflow-y-auto rounded-xl bg-white p-5 shadow-xl">
        <div className="flex items-start justify-between gap-3"><h2 id="electricity-dialog-title" className="text-base font-bold text-slate-900">Record / Edit Electricity Bill</h2><button type="button" aria-label="Close dialog" disabled={saving} onClick={() => setDialog(null)} className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"><X className="h-5 w-5" /></button></div>
        <div id="electricity-dialog-context" className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-blue-100 bg-blue-50 px-3 py-2.5"><div><span className="block text-[11px] text-slate-500">Property</span><span className="block break-words text-sm font-bold text-slate-900">{dialog.property.name}</span></div><div className="flex items-center gap-1.5 rounded-md bg-white px-2.5 py-1.5 text-xs font-semibold text-blue-800"><CalendarDays className="h-4 w-4" aria-hidden="true" />{dialog.monthName} {year}</div></div>
        <form onSubmit={save} className="mt-5">
          <label htmlFor="electricity-amount" className="mb-1 block text-xs font-medium text-slate-600">Bill amount (₹)</label>
          <input id="electricity-amount" autoFocus required inputMode="decimal" value={amount} onChange={event => setAmount(event.target.value)} disabled={saving} placeholder="0.00" className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600" />
          <label htmlFor="electricity-received-date" className="mb-1 mt-4 block text-xs font-medium text-slate-600">Date received <span className="text-red-600">*</span></label>
          <DateInput id="electricity-received-date" value={receivedDate} onChange={setReceivedDate} required disabled={saving} />
          <div className="mt-5 flex justify-end gap-2"><button type="button" disabled={saving} onClick={() => setDialog(null)} className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600">Cancel</button><button type="submit" disabled={saving} className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50">{saving ? 'Saving...' : 'Save'}</button></div>
        </form>
      </div>
    </div>}
  </div>;
};
