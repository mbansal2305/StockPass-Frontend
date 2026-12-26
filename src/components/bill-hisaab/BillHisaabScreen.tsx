import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Building2, Calculator, ChevronDown, Download, Plus, Printer, Search, Trash2, X } from 'lucide-react';
import { apiClient } from '../../api';
import { billsApi, BillHisaabOrder, BillHisaabSearchResult } from '../../api/bills';
import { masterApi, SelectionFirm } from '../../api/master';
import { Broker } from '../../types';
import { useApp } from '../../context/AppContext';
import { SearchableOption, SearchableSelect } from '../common/SearchableSelect';
import { DateInput } from '../common/DateInput';
import { handleFormEnterKeyDown } from '../common/formKeyboard';
import { formatQuantityWithUnit } from '../../utils/formatters';

interface Deduction {
  id: string;
  label: string;
  amount: string;
  rate?: string;
  custom?: boolean;
}

interface BillHisaabForm {
  partyName: string;
  firmName: string;
  vehicleNumber: string;
  partyBillNumber: string;
  billDate: string;
  brokerName: string;
  billType: string;
  weight: string;
  weightUnit: string;
  receivedWeight: string;
  includeReceivedWeightInPrint: boolean;
  rate: string;
  orders: BillHisaabOrder[];
  deductions: Deduction[];
  extra: string;
  advanceDate: string;
  advanceAmount: string;
  gstAmount: string;
}

const deductionFields = [
  { id: 'cd', label: 'CD' },
  { id: 'kaata-farak', label: 'Kaata Farak' },
  { id: 'weight-difference', label: 'Weight Difference' },
  { id: 'rate-difference', label: 'Rate Difference' },
  { id: 'claim', label: 'Claim' },
  { id: 'gst-claim', label: 'GST Claim' },
  { id: 'dalali', label: 'Dalali', hasRate: true },
  { id: 'tds', label: 'TDS' },
  { id: 'rtgs', label: 'RTGS' },
  { id: 'round-off', label: 'Round Off' }
];

const today = (): string => {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
};

const formatDate = (value: string): string => {
  if (!value) return '-';
  const [year, month, day] = value.split('-');
  return year && month && day ? `${day}/${month}/${year}` : value;
};

const numberValue = (value: string): number => value.trim() ? Number(value) || 0 : 0;
const formatDecimalInput = (value: number | string, maximumFractionDigits: number): string => {
  const numericValue = Number(value);
  return Number.isFinite(numericValue)
    ? numericValue.toFixed(maximumFractionDigits).replace(/\.?0+$/, '')
    : '';
};
const displayNumber = (value: number): string =>
  value.toLocaleString('en-IN', { maximumFractionDigits: 2 });
const pdfFileName = (form: BillHisaabForm, searchBillNumber: string): string =>
  [searchBillNumber, form.partyName, form.brokerName]
    .map(value => value.trim().replace(/[<>:"/\\|?*\u0000-\u001f]/g, '').replace(/\s+/g, ' '))
    .filter(Boolean)
    .join('-') || 'Bill-Hisaab';

const makeInitialDeductions = (): Deduction[] =>
  deductionFields.map(field => ({
    id: field.id,
    label: field.label,
    amount: '',
    ...(field.hasRate ? { rate: '' } : {})
  }));

const getDalaliAmount = (weight: string, rate: string): string =>
  rate.trim() ? formatDecimalInput(numberValue(weight) * numberValue(rate), 2) : '';

const decimalInputClass = 'w-full rounded border border-slate-300 bg-white px-2.5 py-2 text-sm text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100';

const DecimalField: React.FC<{
  label: string;
  value: string;
  onChange: (value: string) => void;
  className?: string;
  selectOnFocus?: boolean;
  maxFractionDigits?: number;
}> = ({ label, value, onChange, className = '', selectOnFocus = false, maxFractionDigits }) => (
  <input
    type="text"
    inputMode="decimal"
    aria-label={label}
    value={value}
    onFocus={event => { if (selectOnFocus) event.currentTarget.select(); }}
    onChange={event => {
      const next = event.target.value;
      if (/^-?\d*(?:\.\d*)?$/.test(next)) {
        const fraction = next.split('.')[1];
        if (maxFractionDigits === undefined || !fraction || fraction.length <= maxFractionDigits) onChange(next);
      }
    }}
    className={`${decimalInputClass} ${className}`}
  />
);

const getBillTotals = (form: BillHisaabForm) => {
  const amount = numberValue(form.weight) * numberValue(form.rate);
  const totalDeductions = form.deductions.reduce((sum, deduction) => sum + numberValue(deduction.amount), 0);
  const totalPayable = amount - totalDeductions + numberValue(form.extra);
  return {
    amount,
    totalDeductions,
    totalPayable,
    leftToBePaid: totalPayable - numberValue(form.advanceAmount)
  };
};

const BillHisaabPreview: React.FC<{
  form: BillHisaabForm;
  logo?: string | null;
  billingFirmId: string;
  searchBillNumber: string;
  onClose: () => void;
}> = ({ form, logo, billingFirmId, searchBillNumber, onClose }) => {
  const totals = getBillTotals(form);
  const { showToast } = useApp();
  const filename = `${pdfFileName(form, searchBillNumber)}.pdf`;
  const [isSavingPdf, setIsSavingPdf] = useState(false);
  const [savePdfError, setSavePdfError] = useState('');
  const [savedPdfPath, setSavedPdfPath] = useState('');
  const [savePdfStatus, setSavePdfStatus] = useState('');
  const paperRef = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const previousTitle = document.title;
    document.title = pdfFileName(form, searchBillNumber);
    return () => {
      document.title = previousTitle;
    };
  }, []);

  const savePdf = async () => {
    if (!paperRef.current) {
      setSavePdfError('Unable to generate the Bill Hisaab PDF.');
      return;
    }

    setIsSavingPdf(true);
    setSavePdfError('');
    setSavedPdfPath('');
    setSavePdfStatus('Saving PDF...');
    try {
      const selectedBillingFirmId = Number(billingFirmId);
      if (!Number.isSafeInteger(selectedBillingFirmId) || selectedBillingFirmId <= 0) {
        throw new Error('Unable to save the PDF: invalid billing firm ID.');
      }

      const paper = paperRef.current.cloneNode(true);
      if (!(paper instanceof HTMLElement)) throw new Error('Unable to prepare the Bill Hisaab preview.');
      paper.querySelectorAll('.no-print').forEach(element => element.remove());
      const supportedPaper = document.createElement('div');
      supportedPaper.className = paper.className;
      supportedPaper.innerHTML = paper.innerHTML;
      const supportedTags = new Set([
        'DIV', 'P', 'SPAN', 'IMG', 'BR',
        'TABLE', 'THEAD', 'TBODY', 'TFOOT', 'TR', 'TH', 'TD'
      ]);
      Array.from(supportedPaper.querySelectorAll('*')).forEach(element => {
        if (!supportedTags.has(element.tagName)) {
          const tagName = ['H1', 'H2', 'H3', 'H4', 'DT', 'DD'].includes(element.tagName) ? 'p'
            : ['STRONG', 'B', 'EM', 'I', 'LABEL'].includes(element.tagName) ? 'span'
              : 'div';
          const replacement = document.createElement(tagName);
          replacement.className = element.getAttribute('class') || '';
          if (['STRONG', 'B'].includes(element.tagName)) replacement.classList.add('font-bold');
          if (['EM', 'I'].includes(element.tagName)) replacement.classList.add('italic');
          while (element.firstChild) replacement.appendChild(element.firstChild);
          element.replaceWith(replacement);
          return;
        }

        const allowedAttributes = element.tagName === 'IMG'
          ? ['class', 'src', 'alt']
          : ['TD', 'TH'].includes(element.tagName)
            ? ['class']
            : ['class'];
        Array.from(element.attributes).forEach(attribute => {
          if (!allowedAttributes.includes(attribute.name.toLowerCase())) element.removeAttribute(attribute.name);
        });
      });

      const logoImage = paperRef.current.querySelector('img');
      const clonedLogo = supportedPaper.querySelector('img');
      if (logoImage && clonedLogo) {
        let imageForCanvas: HTMLImageElement | null = logoImage;
        let logoObjectUrl = '';
        const logoUrl = logoImage.currentSrc || logoImage.src;
        try {
          if (/^https?:\/\//i.test(logoUrl) && new URL(logoUrl).origin !== window.location.origin) {
            try {
              const headers = new Headers({ 'ngrok-skip-browser-warning': 'true' });
              const accessToken = apiClient.getAccessToken();
              if (accessToken) headers.set('Authorization', `Bearer ${accessToken}`);
              const response = await fetch(logoUrl, { headers });
              if (!response.ok) throw new Error(`Logo request failed (${response.status})`);
              const imageBlob = await response.blob();
              if (!imageBlob.type.startsWith('image/')) throw new Error('Logo request did not return an image');
              logoObjectUrl = URL.createObjectURL(imageBlob);
              imageForCanvas = new Image();
              imageForCanvas.src = logoObjectUrl;
              await imageForCanvas.decode();
            } catch {
              if (logoObjectUrl) URL.revokeObjectURL(logoObjectUrl);
              logoObjectUrl = '';
              clonedLogo.src = logoUrl;
              imageForCanvas = null;
            }
          } else {
            try {
              await logoImage.decode();
            } catch {
              clonedLogo.src = logoUrl;
              imageForCanvas = null;
            }
          }

          if (imageForCanvas) {
            const canvas = document.createElement('canvas');
            const scale = Math.min(1, 256 / Math.max(imageForCanvas.naturalWidth, imageForCanvas.naturalHeight));
            canvas.width = Math.max(1, Math.round(imageForCanvas.naturalWidth * scale));
            canvas.height = Math.max(1, Math.round(imageForCanvas.naturalHeight * scale));
            const context = canvas.getContext('2d');
            if (!context) throw new Error('Unable to prepare the firm logo for the PDF.');
            context.drawImage(imageForCanvas, 0, 0, canvas.width, canvas.height);
            try {
              clonedLogo.src = canvas.toDataURL('image/png');
            } catch (error) {
              if (error instanceof Error && error.name === 'SecurityError') clonedLogo.src = logoUrl;
              else throw error;
            }
          }
        } finally {
          if (logoObjectUrl) URL.revokeObjectURL(logoObjectUrl);
        }
      }

      const styles = Array.from(document.styleSheets)
        .filter(sheet => !sheet.disabled && (!sheet.href || new URL(sheet.href).origin === window.location.origin))
        .flatMap(sheet => Array.from(sheet.cssRules, rule => rule.cssText))
        .join('\n');
      if (!styles) throw new Error('Unable to load the Bill Hisaab print styles.');

      const uploadController = new AbortController();
      const uploadTimeout = window.setTimeout(() => uploadController.abort(), 45000);
      let result: {
        success?: boolean;
        message?: string;
        data?: { file_path?: string };
      };
      try {
        result = await apiClient.post('/documents/', {
          document_type: 'BillHisaab',
          billing_firm_id: selectedBillingFirmId,
          date: form.billDate,
          file_name: filename,
          markup: supportedPaper.outerHTML,
          styles,
          body_class: document.body.className
        }, { signal: uploadController.signal });
      } catch (error) {
        if (uploadController.signal.aborted) {
          throw new Error('Saving the PDF timed out. Check your connection and try again.');
        }
        throw error;
      } finally {
        window.clearTimeout(uploadTimeout);
      }

      if (result?.success !== true || !result.data?.file_path) {
        throw new Error(result?.message || 'The server did not confirm that the Bill Hisaab PDF was saved.');
      }
      setSavedPdfPath(result.data.file_path);
    } catch (error) {
      setSavePdfError(error instanceof Error ? error.message : 'Failed to save the Bill Hisaab PDF.');
    } finally {
      setIsSavingPdf(false);
      setSavePdfStatus('');
    }
  };
  return (
    <div className="bill-hisaab-print-root fixed inset-0 z-50 overflow-y-auto bg-slate-950/50 p-4 sm:p-8">
      <article ref={paperRef} className="bill-hisaab-paper mx-auto max-w-3xl border border-slate-200 bg-white p-6 shadow-2xl sm:p-8">
        <div className="no-print mb-5 flex items-center justify-between border-b border-slate-200 pb-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Bill Hisaab Preview</h2>
            <p className="mt-1 break-all font-mono text-xs text-slate-600">{filename}</p>
          </div>
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => window.print()} className="inline-flex items-center gap-2 rounded-md bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-700">
              <Printer className="h-4 w-4" /> Print PDF
            </button>
            <button type="button" onClick={() => void savePdf()} disabled={isSavingPdf} className="inline-flex items-center gap-2 rounded-md bg-blue-600 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-60">
              <Download className="h-4 w-4" /> {isSavingPdf ? savePdfStatus : 'Save PDF'}
            </button>
            <button type="button" title="Close preview" aria-label="Close bill preview" onClick={onClose} className="rounded-md p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-900">
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
        {(savePdfError || savedPdfPath || savePdfStatus) && (
          <p role={savePdfError ? 'alert' : 'status'} className={`no-print mb-4 text-sm ${savePdfError ? 'text-red-700' : 'text-emerald-700'}`}>
            {savePdfError || savedPdfPath || savePdfStatus}
          </p>
        )}

        <header className="mb-4 flex items-center justify-center gap-3 border border-slate-900 px-3 py-2">
          {logo && <img src={logo} alt={`${form.firmName} logo`} className="h-9 w-9 object-contain" />}
          <h1 className="text-center text-xl font-bold">{form.firmName}</h1>
        </header>

        <table className="bill-hisaab-table w-full border-collapse">
          <tbody>
            <InfoRow label="Party Name" value={form.partyName} />
            <InfoRow label="Firm Name" value={form.firmName} />
            <InfoRow label="Broker Name" value={form.brokerName} />
            <InfoRow label="Vehicle No." value={form.vehicleNumber} />
            <InfoRow label="Party Bill No." value={form.partyBillNumber} />
            <InfoRow label="Bill Date" value={formatDate(form.billDate)} />
            <InfoRow label="Type" value={form.billType} />
            <tr>
              <th className="w-2/5 border border-slate-900 px-2 py-2 text-left">Weight ({form.weightUnit})</th>
              <th className="border border-slate-900 px-2 py-2 text-right">Rate</th>
              <th className="border border-slate-900 px-2 py-2 text-right">Amount</th>
            </tr>
            <tr>
              <td className="border border-slate-900 px-2 py-2 text-right">{form.weight || '-'}</td>
              <td className="border border-slate-900 px-2 py-2 text-right">{form.rate}</td>
              <td className="border border-slate-900 px-2 py-2 text-right font-semibold">{displayNumber(totals.amount)}</td>
            </tr>
            {form.includeReceivedWeightInPrint && (
              <>
                <tr>
                  <th className="w-2/5 border border-slate-900 px-2 py-2 text-left">Received Weight ({form.weightUnit})</th>
                  <th className="border border-slate-900 px-2 py-2" />
                  <th className="border border-slate-900 px-2 py-2" />
                </tr>
                <tr>
                  <td className="border border-slate-900 px-2 py-2 text-right">{form.receivedWeight || '-'}</td>
                  <td className="border border-slate-900 px-2 py-2" />
                  <td className="border border-slate-900 px-2 py-2" />
                </tr>
              </>
            )}
            <tr>
              <th className="bill-hisaab-merge-start border border-slate-900 bg-slate-100 px-2 py-2 text-left">Deductions</th>
              <th className="bill-hisaab-merge-middle border border-slate-900 bg-slate-100 px-2 py-2" />
              <th className="bill-hisaab-merge-end border border-slate-900 bg-slate-100 px-2 py-2" />
            </tr>
            {form.deductions.map(deduction => (
              <tr key={deduction.id}>
                <td className="border border-slate-900 px-2 py-2 font-medium">{deduction.label}</td>
                <td className="border border-slate-900 px-2 py-2 text-right">{deduction.rate || ''}</td>
                <td className="border border-slate-900 px-2 py-2 text-right">{deduction.amount || ''}</td>
              </tr>
            ))}
            <tr className="font-bold">
              <td className="bill-hisaab-merge-start border border-slate-900 px-2 py-2">Total Deductions</td>
              <td className="bill-hisaab-merge-end border border-slate-900 px-2 py-2" />
              <td className="border border-slate-900 px-2 py-2 text-right">{displayNumber(totals.totalDeductions)}</td>
            </tr>
            <InfoRow label="Extra" value={form.extra} />
            <tr className="font-bold">
              <td className="bill-hisaab-merge-start border border-slate-900 px-2 py-2">Total Payable</td>
              <td className="bill-hisaab-merge-end border border-slate-900 px-2 py-2" />
              <td className="border border-slate-900 px-2 py-2 text-right">{displayNumber(totals.totalPayable)}</td>
            </tr>
            <tr>
              <td className="border border-slate-900 px-2 py-2" />
              <th className="border border-slate-900 px-2 py-2 text-left">Date</th>
              <th className="border border-slate-900 px-2 py-2 text-right">Amount</th>
            </tr>
            <tr>
              <th className="border border-slate-900 px-2 py-2 text-left">Advance Paid</th>
              <td className="border border-slate-900 px-2 py-2 text-left">{formatDate(form.advanceDate)}</td>
              <td className="border border-slate-900 px-2 py-2 text-right">{form.advanceAmount || ''}</td>
            </tr>
            <tr className="font-bold">
              <td className="bill-hisaab-merge-start border border-slate-900 px-2 py-2">Left to be Paid</td>
              <td className="bill-hisaab-merge-end border border-slate-900 px-2 py-2" />
              <td className="border border-slate-900 px-2 py-2 text-right">{displayNumber(totals.leftToBePaid)}</td>
            </tr>
            <InfoRow label="GST Amount" value={form.gstAmount} />
          </tbody>
        </table>
      </article>
    </div>
  );
};

const InfoRow: React.FC<{ label: string; value: string }> = ({ label, value }) => (
  <tr>
    <th className="w-2/5 border border-slate-900 px-2 py-2 text-left">{label}</th>
    <td className="bill-hisaab-merge-start bill-hisaab-merged-value border border-slate-900 px-2 py-2">{value || ''}</td>
    <td className="bill-hisaab-merge-end border border-slate-900 px-2 py-2" />
  </tr>
);

export const BillHisaabScreen: React.FC = () => {
  const { showToast } = useApp();
  const [firms, setFirms] = useState<SelectionFirm[]>([]);
  const [brokers, setBrokers] = useState<Broker[]>([]);
  const [firmId, setFirmId] = useState('');
  const [billNumber, setBillNumber] = useState('');
  const [searchedBillNumber, setSearchedBillNumber] = useState('');
  const [form, setForm] = useState<BillHisaabForm | null>(null);
  const [isSearching, setIsSearching] = useState(false);
  const [showPreview, setShowPreview] = useState(false);
  const detailFormRef = useRef<HTMLFormElement>(null);
  const customDeductionIdRef = useRef(0);

  useEffect(() => {
    let cancelled = false;
    masterApi.selectFirms()
      .then(options => { if (!cancelled) setFirms(options); })
      .catch(error => {
        if (!cancelled) showToast(`Failed to load firms: ${error instanceof Error ? error.message : 'Unknown error'}`, 'error');
      });
    masterApi.selectBrokers()
      .then(options => { if (!cancelled) setBrokers(options); })
      .catch(() => { /* Broker name can still be typed manually */ });
    return () => { cancelled = true; };
  }, []);

  const firmOptions: SearchableOption[] = useMemo(
    () => firms.map(firm => ({ id: firm.id, label: firm.name })),
    [firms]
  );
  const brokerOptions: SearchableOption[] = useMemo(
    () => brokers.map(broker => ({
      id: broker.name,
      label: broker.name,
      searchText: broker.city
    })),
    [brokers]
  );
  const selectedFirm = firms.find(firm => firm.id === firmId);

  const searchBill = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!firmId) {
      showToast('Select a firm before searching for a bill', 'error');
      return;
    }
    if (!billNumber.trim()) {
      showToast('Enter a bill number before searching', 'error');
      return;
    }

    setIsSearching(true);
    setForm(null);
    setShowPreview(false);
    try {
      const searchedNumber = billNumber.trim();
      const result: BillHisaabSearchResult = await billsApi.search(firmId, searchedNumber);
      setSearchedBillNumber(searchedNumber);
      setForm({
        partyName: result.from_client ?? '',
        firmName: result.billing_firm || selectedFirm?.name || '',
        vehicleNumber: result.vehicle_no ?? '',
        partyBillNumber: '',
        billDate: result.bill_date || today(),
        brokerName: '',
        billType: '',
        weight: formatDecimalInput(result.gross_wt, 2),
        weightUnit: result.gross_wt_unit || '',
        receivedWeight: result.rcvd_wt == null ? '' : formatDecimalInput(result.rcvd_wt, 2),
        includeReceivedWeightInPrint: false,
        rate: '',
        orders: result.orders,
        deductions: makeInitialDeductions(),
        extra: '',
        advanceDate: '',
        advanceAmount: '',
        gstAmount: ''
      });
    } catch (error) {
      const status = (error as { status?: number })?.status;
      showToast(
        status === 404
          ? 'No transport was found for this firm and bill number'
          : error instanceof Error ? error.message : 'Failed to search for the bill',
        'error'
      );
    } finally {
      setIsSearching(false);
    }
  };

  const updateForm = <K extends keyof BillHisaabForm>(key: K, value: BillHisaabForm[K]) => {
    setForm(current => current ? { ...current, [key]: value } : current);
  };
  const updateWeight = (weight: string) => {
    setForm(current => current ? {
      ...current,
      weight,
      deductions: current.deductions.map(item => item.id === 'dalali' && item.rate !== undefined
        ? { ...item, amount: getDalaliAmount(weight, item.rate) }
        : item)
    } : current);
  };
  const updateDeduction = (id: string, key: 'label' | 'rate' | 'amount', value: string) => {
    setForm(current => current ? {
      ...current,
      deductions: current.deductions.map(item => item.id === id
        ? {
          ...item,
          [key]: value,
          ...(id === 'dalali' && key === 'rate' ? { amount: getDalaliAmount(current.weight, value) } : {})
        }
        : item)
    } : current);
  };
  const addDeduction = () => {
    const id = `custom-${customDeductionIdRef.current++}`;
    setForm(current => {
      if (!current) return current;
      const roundOffIndex = current.deductions.findIndex(item => item.id === 'round-off');
      const deductions = [...current.deductions];
      deductions.splice(roundOffIndex === -1 ? deductions.length : roundOffIndex, 0, {
        id,
        label: 'New Deduction',
        amount: '',
        rate: '',
        custom: true
      });
      return { ...current, deductions };
    });
  };
  const removeDeduction = (id: string) => {
    setForm(current => current
      ? { ...current, deductions: current.deductions.filter(item => item.id !== id) }
      : current);
  };
  const totals = form ? getBillTotals(form) : null;
  const receivedWeightDifference = form?.receivedWeight.trim()
    ? numberValue(form.receivedWeight) - numberValue(form.weight)
    : null;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-bold text-slate-900"><Calculator className="h-5 w-5 text-blue-600" />Bill Hisaab</h1>
          <p className="mt-1 text-sm text-slate-500">Search for a transport bill, enter settlement details, then save the bill as a PDF.</p>
        </div>
        {form && (
          <button type="button" onClick={() => { if (detailFormRef.current?.reportValidity()) setShowPreview(true); }} className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-700">
            <Printer className="h-4 w-4" /> Print PDF
          </button>
        )}
      </div>

      <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
        <form onSubmit={searchBill} onKeyDown={handleFormEnterKeyDown} className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(12rem,0.7fr)_auto] sm:items-end">
          <label className="block text-sm font-semibold text-slate-700">Select Firm
            <div className="mt-1.5">
              <SearchableSelect id="bill-hisaab-firm" value={firmId} options={firmOptions} placeholder="Search and select a firm" onChange={value => {
                if (value !== firmId) {
                  setFirmId(value);
                  setForm(null);
                }
              }} highlightFirstMatch selectOnTab />
            </div>
          </label>
          <label className="block text-sm font-semibold text-slate-700">Bill Number
            <input type="text" value={billNumber} onChange={event => setBillNumber(event.target.value)} className={`${decimalInputClass} mt-1.5`} />
          </label>
          <button type="submit" disabled={isSearching} className="inline-flex h-[38px] items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 text-sm font-semibold text-white hover:bg-slate-700 disabled:cursor-wait disabled:opacity-60">
            <Search className="h-4 w-4" /> {isSearching ? 'Searching...' : 'Search'}
          </button>
        </form>
      </section>

      {form && form.orders.length > 0 && (
        <details className="group rounded-xl border border-slate-200 bg-white shadow-sm">
          <summary className="cursor-pointer list-none rounded-xl px-4 py-3 text-xs font-bold uppercase tracking-wider text-slate-900 hover:bg-slate-50 sm:px-6 [&::-webkit-details-marker]:hidden">
            <span className="flex items-center justify-between gap-3">
              <span>Related Orders ({form.orders.length})</span>
              <span className="flex items-center gap-2">
                <span className="text-[10px] font-medium normal-case tracking-normal text-slate-500">Reference only</span>
                <ChevronDown className="h-4 w-4 shrink-0 text-slate-500 transition-transform group-open:rotate-180" aria-hidden="true" />
              </span>
            </span>
          </summary>
          <div className="max-h-80 divide-y divide-slate-100 overflow-y-auto border-t border-slate-200">
            {form.orders.map((order, index) => {
              const billingFirm = order.type === 'sales_order'
                ? order.from_client
                : order.type === 'purchase_order' ? order.to_client : null;
              const remaining = order.quantity == null
                ? null
                : Number(order.quantity) - Number(order.quantity_fulfilled ?? 0);
              return (
              <article key={order.id ?? order.order_no ?? index} className="p-3.5 text-xs">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={order.type === 'sales_order' && order.is_dummy
                        ? 'font-mono font-bold text-slate-400'
                        : `inline-flex rounded px-2 py-1 font-mono font-bold ${
                          order.type === 'sales_order' ? 'bg-blue-100 text-blue-800' : 'bg-emerald-100 text-emerald-800'
                        }`
                      }>
                        {order.order_no || 'Order'}
                      </span>
                      {billingFirm && (
                        <span className="flex min-w-0 max-w-full items-center gap-1 truncate text-[10px] font-semibold text-violet-700" title={`Billing firm: ${billingFirm}`}>
                          <Building2 className="h-3 w-3 shrink-0" />
                          <span className="truncate">{billingFirm}</span>
                        </span>
                      )}
                      {order.is_dummy && <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">Dummy</span>}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-1 text-[11px] text-slate-500">
                      <span>{order.from_client || '-'}</span>
                      <span aria-hidden="true">→</span>
                      <span>{order.to_client || '-'}</span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px]">
                      {order.commodity && <span className="inline-flex rounded bg-slate-100 px-1.5 py-0.5 font-medium text-slate-700">{order.commodity}</span>}
                      {order.quantity != null && <span className="font-semibold text-blue-700">{order.quantity} {order.quantity_unit || ''}</span>}
                      {order.rate != null && <span className="font-medium text-slate-700">Rate {order.rate}</span>}
                      {order.expiry_date && <span className="text-slate-500">Expires {order.expiry_date}</span>}
                    </div>
                    {order.notes && (
                      <p className="mt-1 whitespace-pre-wrap break-words text-[11px] text-slate-600">
                        <span className="font-semibold text-slate-700">Notes:</span> {order.notes}
                      </p>
                    )}
                  </div>
                  {remaining !== null && Number.isFinite(remaining) && (
                    <div className="shrink-0 text-right">
                      <div className={`font-bold tabular-nums ${remaining <= 0 ? 'text-emerald-700' : 'text-amber-700'}`}>
                        {formatQuantityWithUnit(remaining, order.quantity_unit || undefined)}
                      </div>
                      <div className="mt-0.5 text-[10px] text-slate-500">Remaining</div>
                    </div>
                  )}
                </div>
              </article>
              );
            })}
          </div>
        </details>
      )}

      {form && totals && (
        <form ref={detailFormRef} onKeyDown={handleFormEnterKeyDown} onSubmit={event => event.preventDefault()}>
        <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
          <div className="mb-5 flex items-center justify-center gap-3 border-b-2 border-slate-900 pb-3">
            {selectedFirm?.profilePicture && <img src={selectedFirm.profilePicture} alt={`${form.firmName} logo`} className="h-8 w-8 object-contain" />}
            <h2 className="text-center text-lg font-bold text-slate-900">{form.firmName}</h2>
          </div>

          <div className="grid gap-x-5 gap-y-3 sm:grid-cols-2">
            <ReadOnlyValue label="Party Name" value={form.partyName} />
            <ReadOnlyValue label="Firm Name" value={form.firmName} />
            <div>
              <label htmlFor="hisaab-broker" className="text-sm font-semibold text-slate-700">Broker Name</label>
              <div className="mt-1.5">
                <SearchableSelect
                  id="hisaab-broker"
                  value={form.brokerName}
                  options={brokerOptions}
                  placeholder="Select or type broker name"
                  onChange={value => updateForm('brokerName', value)}
                  highlightFirstMatch
                  selectOnTab
                  allowCustomValue
                />
              </div>
            </div>
            <ReadOnlyValue label="Vehicle No." value={form.vehicleNumber} />
            <EditableText label="Party Bill No." value={form.partyBillNumber} onChange={value => updateForm('partyBillNumber', value)} />
            <EditableDate id="hisaab-bill-date" label="Bill Date (Loading Date)" value={form.billDate} onChange={value => updateForm('billDate', value)} />
            <EditableText label="Type" value={form.billType} onChange={value => updateForm('billType', value)} />
          </div>

          <div className="mt-5 overflow-x-auto">
            <table className="w-full min-w-[480px] border-collapse text-sm">
              <thead><tr className="bg-slate-50">
                <th className="border border-slate-300 px-3 py-2 text-left">Weight ({form.weightUnit || 'unit'})</th>
                <th className="border border-slate-300 px-3 py-2 text-right">Rate</th>
                <th className="border border-slate-300 px-3 py-2 text-right">Amount</th>
              </tr></thead>
              <tbody><tr>
                <td className="border border-slate-300 p-1.5"><DecimalField label="Weight" value={form.weight} onChange={updateWeight} maxFractionDigits={2} /></td>
                <td className="border border-slate-300 p-1.5"><DecimalField label="Rate" value={form.rate} onChange={value => updateForm('rate', value)} className="text-right" selectOnFocus /></td>
                <td className="border border-slate-300 px-3 py-2 text-right font-semibold">{displayNumber(totals.amount)}</td>
              </tr></tbody>
            </table>
          </div>
          <div className="mt-3">
            <div className="flex flex-wrap items-end gap-3">
              <ReadOnlyValue
                label={`Received Weight (${form.weightUnit || 'unit'})`}
                value={form.receivedWeight}
              />
              <label htmlFor="hisaab-include-received-weight" className="mb-2 inline-flex items-center gap-2 text-sm font-medium text-slate-700">
                <input
                  id="hisaab-include-received-weight"
                  type="checkbox"
                  checked={form.includeReceivedWeightInPrint}
                  onChange={event => updateForm('includeReceivedWeightInPrint', event.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                />
                Include in print
              </label>
            </div>
            <div className={`mt-1 text-sm font-medium ${receivedWeightDifference !== null && receivedWeightDifference < 0 ? 'text-red-600' : 'text-slate-700'}`}>
              Diff: {receivedWeightDifference === null
                ? '-'
                : `${displayNumber(receivedWeightDifference)} ${form.weightUnit || 'unit'}`}
            </div>
          </div>

          <div className="mt-6">
            <div className="mb-3">
              <h3 className="text-sm font-bold uppercase tracking-wide text-slate-700">Deductions</h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[480px] border-collapse text-sm">
                <thead><tr className="bg-slate-50">
                  <th className="border border-slate-300 px-3 py-2 text-left">Deduction</th>
                  <th className="border border-slate-300 px-3 py-2 text-right">Rate</th>
                  <th className="border border-slate-300 px-3 py-2 text-right">Amount</th>
                </tr></thead>
                <tbody>
                  {form.deductions.map(item => (
                    <React.Fragment key={item.id}>
                      {item.id === 'round-off' && (
                        <tr>
                          <td colSpan={3} className="border border-slate-300 px-3 py-2">
                            <button type="button" onClick={addDeduction} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-semibold text-slate-700 hover:bg-slate-50">
                              <Plus className="h-4 w-4" /> Add deduction
                            </button>
                          </td>
                        </tr>
                      )}
                      <tr>
                        <th className="border border-slate-300 px-3 py-2 text-left font-medium">
                          {item.custom ? (
                            <div className="flex items-center gap-2">
                              <input type="text" aria-label="Custom deduction name" value={item.label} onFocus={event => event.currentTarget.select()} onChange={event => updateDeduction(item.id, 'label', event.target.value)} className={`${decimalInputClass} min-w-0`} />
                              <button type="button" aria-label={`Remove ${item.label} deduction`} onClick={() => removeDeduction(item.id)} className="rounded p-1 text-slate-500 hover:bg-red-50 hover:text-red-600">
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </div>
                          ) : item.label}
                        </th>
                        <td className="border border-slate-300 p-1.5">
                          {item.rate !== undefined && <DecimalField label={`${item.label} rate`} value={item.rate} onChange={value => updateDeduction(item.id, 'rate', value)} className="text-right" />}
                        </td>
                        <td className="border border-slate-300 p-1.5"><DecimalField label={`${item.label} amount`} value={item.amount} onChange={value => updateDeduction(item.id, 'amount', value)} className="text-right" /></td>
                      </tr>
                    </React.Fragment>
                  ))}
                  <tr className="bg-slate-50 font-bold">
                    <th colSpan={2} className="border border-slate-300 px-3 py-2 text-left">Total Deductions</th>
                    <td className="border border-slate-300 px-3 py-2 text-right">{displayNumber(totals.totalDeductions)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          <div className="ml-auto mt-5 grid max-w-xl gap-3 sm:grid-cols-2">
            <label className="text-sm font-semibold text-slate-700">Extra
              <DecimalField label="Extra" value={form.extra} onChange={value => updateForm('extra', value)} className="mt-1.5" />
            </label>
            <ReadOnlyValue label="Total Payable" value={displayNumber(totals.totalPayable)} />
            <label className="text-sm font-semibold text-slate-700">Advance Paid
              <DecimalField label="Advance paid" value={form.advanceAmount} onChange={value => updateForm('advanceAmount', value)} className="mt-1.5" />
            </label>
            <EditableDate id="hisaab-advance-date" label="Advance Date" value={form.advanceDate} onChange={value => updateForm('advanceDate', value)} />
            <ReadOnlyValue label="Left to be Paid" value={displayNumber(totals.leftToBePaid)} />
            <label className="text-sm font-semibold text-slate-700">GST Amount
              <DecimalField label="GST amount" value={form.gstAmount} onChange={value => updateForm('gstAmount', value)} className="mt-1.5" />
            </label>
          </div>
        </section>
        </form>
      )}

      {showPreview && form && (
        createPortal(
          <BillHisaabPreview
            form={form}
            logo={selectedFirm?.profilePicture}
            billingFirmId={firmId}
            searchBillNumber={searchedBillNumber}
            onClose={() => setShowPreview(false)}
          />,
          document.body
        )
      )}
    </div>
  );
};

const ReadOnlyValue: React.FC<{ label: string; value: string }> = ({ label, value }) => (
  <div className="text-sm font-semibold text-slate-700">
    {label}
    <div className="mt-1.5 min-h-[38px] rounded border border-slate-200 bg-slate-50 px-2.5 py-2 font-normal text-slate-800">{value}</div>
  </div>
);

const EditableText: React.FC<{ label: string; value: string; onChange: (value: string) => void }> = ({ label, value, onChange }) => (
  <label className="text-sm font-semibold text-slate-700">{label}
    <input type="text" value={value} onChange={event => onChange(event.target.value)} className={`${decimalInputClass} mt-1.5`} />
  </label>
);

const EditableDate: React.FC<{ id: string; label: string; value: string; onChange: (value: string) => void }> = ({ id, label, value, onChange }) => (
  <div>
    <label htmlFor={id} className="text-sm font-semibold text-slate-700">{label}</label>
    <div className="mt-1.5"><DateInput id={id} value={value} onChange={onChange} /></div>
  </div>
);
