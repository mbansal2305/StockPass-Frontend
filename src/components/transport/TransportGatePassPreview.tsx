import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Download, Printer, X } from 'lucide-react';
import { apiClient } from '../../api';
import { Transport, User } from '../../types';
import { getImageSource } from '../../utils/images';

interface TransportGatePassPreviewProps {
  transport: Transport;
  currentUser: User | null;
  onClose: () => void;
}

export const TransportGatePassPreview: React.FC<TransportGatePassPreviewProps> = ({
  transport,
  currentUser,
  onClose
}) => {
  const [logoSource, setLogoSource] = useState('');
  const [bagCount, setBagCount] = useState(String(transport.bagNumbers ?? 0));
  const [remarks, setRemarks] = useState(transport.notes ?? '');
  const [isSavingPdf, setIsSavingPdf] = useState(false);
  const [savePdfError, setSavePdfError] = useState('');
  const [savedPdfPath, setSavedPdfPath] = useState('');
  const [savePdfStatus, setSavePdfStatus] = useState('');
  const [generatedAt] = useState(() => new Date());
  const paperRef = useRef<HTMLElement | null>(null);
  const firmName = transport.billingFirmName || 'Billing Firm';
  const imageSource = getImageSource(transport.billingFirmImageUrl);
  const generatedDate = generatedAt.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric'
  });

  useEffect(() => {
    setBagCount(String(transport.bagNumbers ?? 0));
    setRemarks(transport.notes ?? '');
  }, [transport.id, transport.bagNumbers, transport.notes]);

  useEffect(() => {
    if (!imageSource) {
      setLogoSource('');
      return;
    }
    if (!/^https?:\/\//i.test(imageSource)) {
      setLogoSource(imageSource);
      return;
    }

    let cancelled = false;
    let objectUrl = '';
    setLogoSource(imageSource);
    const headers = new Headers({ 'ngrok-skip-browser-warning': 'true' });
    const accessToken = apiClient.getAccessToken();
    if (accessToken) headers.set('Authorization', `Bearer ${accessToken}`);

    fetch(imageSource, { headers })
      .then(async response => {
        if (!response.ok) throw new Error(`Logo request failed (${response.status})`);
        const blob = await response.blob();
        if (blob.type.includes('text/html')) throw new Error('Logo request returned an HTML page');
        return new Blob([blob], { type: blob.type.startsWith('image/') ? blob.type : 'image/jpeg' });
      })
      .then(blob => {
        if (cancelled) return;
        objectUrl = URL.createObjectURL(blob);
        setLogoSource(objectUrl);
      })
      .catch(() => {
        if (!cancelled) setLogoSource(imageSource);
      });

    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [imageSource]);

  const printGatePass = () => {
    const printStyle = document.createElement('style');
    printStyle.textContent = '@page { size: 85.6mm 53.98mm; margin: 0; }';
    document.head.appendChild(printStyle);

    const cleanupPrintStyle = () => {
      printStyle.remove();
      window.removeEventListener('afterprint', cleanupPrintStyle);
    };
    window.addEventListener('afterprint', cleanupPrintStyle, { once: true });
    window.print();
  };

  const savePdf = async () => {
    if (!paperRef.current) {
      setSavePdfError('Unable to generate the gate pass PDF.');
      return;
    }

    setIsSavingPdf(true);
    setSavePdfError('');
    setSavedPdfPath('');
    setSavePdfStatus('Saving PDF...');

    try {
      const sourceId = Number(transport.id);
      if (!Number.isSafeInteger(sourceId) || sourceId <= 0) {
        throw new Error('Unable to save the PDF: invalid transport ID.');
      }
      const billingFirmId = transport.billingFirmId ? Number(transport.billingFirmId) : null;
      if (billingFirmId !== null && (!Number.isSafeInteger(billingFirmId) || billingFirmId <= 0)) {
        throw new Error('Unable to save the PDF: invalid billing firm ID.');
      }

      const paper = paperRef.current.cloneNode(true);
      if (!(paper instanceof HTMLElement)) throw new Error('Unable to prepare the gate pass.');
      paper.querySelectorAll('.no-print').forEach(element => element.remove());
      const supportedPaper = document.createElement('div');
      supportedPaper.className = paper.className;
      supportedPaper.innerHTML = paper.innerHTML;
      Array.from(supportedPaper.querySelectorAll('*')).forEach(element => {
        if (['DIV', 'P', 'SPAN', 'IMG'].includes(element.tagName)) return;
        const replacement = document.createElement(['H1', 'H2', 'DT', 'DD'].includes(element.tagName) ? 'p' : 'div');
        replacement.className = element.getAttribute('class') || '';
        while (element.firstChild) replacement.appendChild(element.firstChild);
        element.replaceWith(replacement);
      });
      const logo = paperRef.current.querySelector('img');
      const clonedLogo = supportedPaper.querySelector('img');
      if (logo && clonedLogo) {
        await logo.decode();
        if (logoSource !== imageSource) {
          const canvas = document.createElement('canvas');
          const scale = Math.min(1, 256 / Math.max(logo.naturalWidth, logo.naturalHeight));
          canvas.width = Math.max(1, Math.round(logo.naturalWidth * scale));
          canvas.height = Math.max(1, Math.round(logo.naturalHeight * scale));
          const context = canvas.getContext('2d');
          if (!context) throw new Error('Unable to prepare the firm logo for the PDF.');
          context.drawImage(logo, 0, 0, canvas.width, canvas.height);
          clonedLogo.src = canvas.toDataURL('image/png');
        }
      }
      const styles = Array.from(document.styleSheets)
        .filter(sheet => !sheet.disabled && (!sheet.href || new URL(sheet.href).origin === window.location.origin))
        .flatMap(sheet => Array.from(sheet.cssRules, rule => rule.cssText))
        .join('\n');
      if (!styles) throw new Error('Unable to load the gate pass print styles.');
      const printStyles = `${styles}\n@page { size: 85.6mm 53.98mm; margin: 0; }`;

      const now = new Date();
      const date = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
      const uploadController = new AbortController();
      const uploadTimeout = window.setTimeout(() => uploadController.abort(), 45000);
      let result: {
        success?: boolean;
        message?: string;
        data?: { file_path?: string };
      };
      try {
        result = await apiClient.post('/documents/', {
          document_type: 'GatePass',
          source_type: 'transport',
          source_id: sourceId,
          billing_firm_id: billingFirmId,
          date,
          file_name: `${transport.billNumber}-${transport.vehicleNumber}.pdf`,
          markup: supportedPaper.outerHTML,
          styles: printStyles,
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
        throw new Error(result?.message || 'The server did not confirm that the gate pass PDF was saved.');
      }
      setSavedPdfPath(result.data.file_path);
    } catch (error) {
      setSavePdfError(error instanceof Error ? error.message : 'Failed to save the gate pass PDF.');
    } finally {
      setIsSavingPdf(false);
      setSavePdfStatus('');
    }
  };

  return createPortal(
    <div className="gate-pass-print-root fixed inset-0 z-50 overflow-y-auto bg-slate-950/50 p-4 sm:p-8">
      <div className="gate-pass-print-content mx-auto flex min-h-full w-full flex-col justify-center">
        <article ref={paperRef} className="gate-pass-paper mx-auto flex flex-col border border-slate-300 bg-white shadow-2xl">
          <div className="no-print mb-2 flex items-center justify-end gap-2">
            <button type="button" onClick={printGatePass} className="inline-flex items-center gap-1.5 rounded bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500">
              <Printer className="h-4 w-4" /> Print
            </button>
            <button type="button" onClick={() => void savePdf()} disabled={isSavingPdf} className="inline-flex items-center gap-1.5 rounded bg-blue-600 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500">
              <Download className="h-4 w-4" /> {isSavingPdf ? savePdfStatus : 'Save PDF'}
            </button>
            <button type="button" title="Close preview" aria-label="Close gate pass preview" onClick={onClose} className="rounded p-1 text-slate-800 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500">
              <X className="h-5 w-5" strokeWidth={2.5} />
            </button>
          </div>
          {(savePdfError || savedPdfPath || savePdfStatus) && (
            <p role={savePdfError ? 'alert' : 'status'} className={`no-print mb-2 text-xs ${savePdfError ? 'text-red-700' : 'text-emerald-700'}`}>
              {savePdfError || savedPdfPath || savePdfStatus}
            </p>
          )}

          <div className="gate-pass-firm-header flex shrink-0 items-center justify-center gap-2">
            {logoSource && <img src={logoSource} alt={`${firmName} logo`} onError={() => setLogoSource('')} className="gate-pass-firm-logo h-8 w-8 shrink-0 object-contain" />}
            <div className="gate-pass-firm-name min-w-0 text-left text-base font-bold uppercase leading-tight text-slate-950">
              {firmName}
              {transport.billingFirmCity && <span className="gate-pass-firm-city mt-0.5 block text-xs font-medium">{transport.billingFirmCity}</span>}
            </div>
          </div>
          <div className="gate-pass-banner mt-2 shrink-0 rounded bg-slate-950 py-1.5 text-center text-sm font-bold uppercase tracking-wide text-white">Gate Pass</div>
          <div className="gate-pass-pass-info mt-2 flex shrink-0 items-center justify-between gap-2 text-xs text-slate-900">
            <p>Pass No.: <span className="font-mono font-bold">000{transport.billNumber || '-'}</span></p>
            <p className="font-medium">{generatedDate}</p>
          </div>
          <div className="gate-pass-vehicle mt-1 shrink-0 border-b border-dashed border-slate-400 pb-2">
            <p className="text-xs text-slate-700">Vehicle No.</p>
            <p className="gate-pass-vehicle-number truncate text-2xl font-bold leading-none text-slate-950">{transport.vehicleNumber || '-'}</p>
          </div>
          <div className="gate-pass-details flex shrink-0 items-center justify-between gap-2 py-2 text-xs text-slate-900">
            <p className="min-w-0 truncate">Commodity: <span className="font-semibold">{transport.commodityName || '-'}</span></p>
            <p className="flex shrink-0 items-center gap-1">
              <span>Bags:</span>
              <input
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                aria-label="Number of bags"
                value={bagCount}
                onChange={event => setBagCount(event.target.value.replace(/\D/g, ''))}
                className="no-print w-14 rounded border border-slate-300 px-1 py-0.5 text-right text-xs font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
              />
              <span className="hidden print-only font-bold">{bagCount || '0'}</span>
            </p>
          </div>
          <div className="gate-pass-remarks shrink-0 border-t border-slate-200 pt-1.5">
            <p className="text-xs font-medium text-slate-700">Remarks</p>
            <textarea
              aria-label="Remarks"
              rows={1}
              maxLength={100}
              value={remarks}
              onChange={event => setRemarks(event.target.value)}
              className="no-print mt-0.5 w-full resize-none rounded border border-slate-300 px-1.5 py-1 text-xs leading-tight text-slate-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
            />
            <p className="gate-pass-remarks-text hidden print-only whitespace-pre-wrap break-words text-xs leading-tight text-slate-950">{remarks}</p>
          </div>
          <div className="gate-pass-footer mt-auto flex shrink-0 items-end justify-between gap-4 pt-2 text-[9px] font-semibold text-slate-700">
            <span className="uppercase">Security Copy</span>
            <div className="min-w-[34%] border-t border-slate-400 pt-1 text-center font-normal">Authorised Signatory</div>
          </div>
        </article>
      </div>
    </div>,
    document.body
  );
};
