import React, { useEffect, useState } from 'react';
import { Building2, CircleDollarSign, Percent, TrendingUp } from 'lucide-react';
import { personalRentApi, RentDashboard, RentGrandSummary } from '../../api/personalRent';
import { formatRentAmount } from './rentLedger';

interface OverviewProps {
  revision: number;
}

export const RentDashboardCards: React.FC<OverviewProps & { year: number; propertyCount: number | null }> = ({ year, revision, propertyCount }) => {
  const [dashboard, setDashboard] = useState<RentDashboard | null>(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    setDashboard(null);
    setError('');
    personalRentApi.dashboard(year)
      .then(data => { if (active) setDashboard(data); })
      .catch(reason => { if (active) setError(reason instanceof Error ? reason.message : 'Unable to load rent dashboard'); });
    return () => { active = false; };
  }, [year, revision, attempt]);

  if (error) return <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
    {error} <button type="button" onClick={() => setAttempt(value => value + 1)} className="ml-2 font-semibold underline">Try again</button>
  </div>;
  if (!dashboard || dashboard.year !== year) return <div className="rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-500">Loading rent dashboard...</div>;

  const progress = Math.min(100, Math.max(0, Number(dashboard.progress_percent)));
  return <section aria-label={`Rent dashboard for ${year}`} className="grid grid-cols-2 gap-2 sm:gap-3 xl:grid-cols-4">
    <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white p-3 shadow-2xs sm:gap-3 sm:p-4">
      <div className="min-w-0"><div className="text-[10px] font-medium uppercase text-slate-500 sm:text-xs">Recorded rent · {year}</div><div className="mt-1 break-words text-lg font-bold text-slate-900 sm:mt-2 sm:text-xl">{formatRentAmount(dashboard.recorded_rent)}</div><p className="mt-1 text-[10px] text-slate-500 sm:text-xs">All rent properties</p></div>
      <span className="shrink-0 rounded-lg bg-emerald-50 p-2 text-emerald-600 sm:p-2.5"><CircleDollarSign className="h-5 w-5" aria-hidden="true" /></span>
    </div>
    <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white p-3 shadow-2xs sm:gap-3 sm:p-4">
      <div className="min-w-0"><div className="text-[10px] font-medium uppercase text-slate-500 sm:text-xs">Rent target · {year}</div><div className="mt-1 break-words text-lg font-bold text-slate-900 sm:mt-2 sm:text-xl">{formatRentAmount(dashboard.target_rent)}</div><p className="mt-1 text-[10px] text-slate-500 sm:text-xs">All rent properties</p></div>
      <span className="shrink-0 rounded-lg bg-blue-50 p-2 text-blue-600 sm:p-2.5"><TrendingUp className="h-5 w-5" aria-hidden="true" /></span>
    </div>
    <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-2xs sm:p-4">
      <div className="flex items-center justify-between gap-2"><div className="text-[10px] font-medium uppercase text-slate-500 sm:text-xs">Collection progress</div><span className="rounded-lg bg-amber-50 p-2 text-amber-600"><Percent className="h-4 w-4" aria-hidden="true" /></span></div>
      <div className="mt-1 text-lg font-bold text-slate-900 sm:text-xl">{dashboard.progress_percent}%</div>
      <div role="progressbar" aria-label="Collection progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress} aria-valuetext={`${dashboard.progress_percent}%`} className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100 sm:mt-3"><div className="h-full rounded-full bg-emerald-500" style={{ width: `${progress}%` }} /></div>
      <p className="mt-1 text-[10px] text-slate-500 sm:text-xs">All rent properties</p>
    </div>
    <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white p-3 shadow-2xs sm:gap-3 sm:p-4">
      <div><div className="text-[10px] font-medium uppercase text-slate-500 sm:text-xs">Rent properties</div><div className="mt-1 text-lg font-bold text-slate-900 sm:mt-2 sm:text-xl">{propertyCount === null ? '—' : propertyCount}</div><p className="mt-1 text-[10px] text-slate-500 sm:text-xs">Rent-enabled properties</p></div>
      <span className="shrink-0 rounded-lg bg-violet-50 p-2 text-violet-600 sm:p-2.5"><Building2 className="h-5 w-5" aria-hidden="true" /></span>
    </div>
  </section>;
};

export const RentGrandSummarySection: React.FC<OverviewProps> = ({ revision }) => {
  const [summary, setSummary] = useState<RentGrandSummary | null>(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    setSummary(null);
    setError('');
    personalRentApi.grandSummary()
      .then(data => { if (active) setSummary(data); })
      .catch(reason => { if (active) setError(reason instanceof Error ? reason.message : 'Unable to load rent grand summary'); });
    return () => { active = false; };
  }, [revision, attempt]);

  return <section className="min-w-0 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xs">
    <div className="border-b border-slate-100 p-4"><h2 className="text-sm font-bold text-slate-900">Grand summary</h2><p className="mt-1 text-xs text-slate-500">Recorded rent across all years and properties. Not affected by the property filter.</p></div>
    {error ? <div role="alert" className="p-4 text-sm text-red-700">{error} <button type="button" onClick={() => setAttempt(value => value + 1)} className="ml-2 font-semibold underline">Try again</button></div>
      : !summary ? <p className="p-6 text-center text-sm text-slate-500">Loading grand summary...</p>
        : summary.properties.length === 0 ? <p className="p-6 text-center text-sm text-slate-500">No grand summary data available.</p>
          : <div className="overflow-x-auto"><table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500"><tr><th scope="col" className="min-w-40 px-4 py-3">Property</th>{summary.years.map(year => <th scope="col" key={year} className="min-w-28 px-4 py-3 text-right">{year}</th>)}<th scope="col" className="min-w-32 px-4 py-3 text-right">Grand total</th></tr></thead>
            <tbody className="divide-y divide-slate-100">{summary.properties.map(property => <tr key={property.property_id}>
              <th scope="row" className="px-4 py-3 font-semibold text-slate-800">{property.property_name}</th>
              {summary.years.map(year => <td key={year} className="whitespace-nowrap px-4 py-3 text-right text-slate-600">{formatRentAmount(property.yearly_totals[String(year)])}</td>)}
              <td className="whitespace-nowrap px-4 py-3 text-right font-semibold text-slate-900">{formatRentAmount(property.grand_total)}</td>
            </tr>)}</tbody>
            <tfoot className="border-t border-slate-200 bg-slate-50 font-semibold text-slate-900"><tr><th scope="row" className="px-4 py-3">Total</th>{summary.years.map(year => <td key={year} className="whitespace-nowrap px-4 py-3 text-right">{formatRentAmount(summary.totals_by_year[String(year)])}</td>)}<td className="whitespace-nowrap px-4 py-3 text-right">{formatRentAmount(summary.grand_total)}</td></tr></tfoot>
          </table></div>}
  </section>;
};
