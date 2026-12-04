import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Printer, X } from 'lucide-react';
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
  const [generatedAt] = useState(() => new Date());
  const firmName = transport.billingFirmName || 'Billing Firm';
  const initials = firmName.split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0]).join('').toUpperCase();
  const imageSource = getImageSource(transport.billingFirmImageUrl);
  const generatedDate = generatedAt.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric'
  });
  const generatedTime = generatedAt.toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true
  });

  const printGatePass = () => {
    const printStyle = document.createElement('style');
    printStyle.textContent = '@page { size: 53.98mm 85.6mm; margin: 0; }';
    document.head.appendChild(printStyle);

    const cleanupPrintStyle = () => {
      printStyle.remove();
      window.removeEventListener('afterprint', cleanupPrintStyle);
    };
    window.addEventListener('afterprint', cleanupPrintStyle, { once: true });
    window.print();
  };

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
    setLogoSource('');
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
        if (!cancelled) setLogoSource('');
      });

    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [imageSource]);

  return createPortal(
    <div className="gate-pass-print-root fixed inset-0 z-50 overflow-y-auto bg-slate-950/50 p-4 sm:p-8">
      <div className="gate-pass-print-content mx-auto flex min-h-full w-full max-w-[300px] flex-col justify-center">
        <article className="gate-pass-paper flex flex-col border border-slate-200 bg-white shadow-2xl">
          <div className="no-print mb-2 flex items-center justify-end gap-2">
            <button type="button" onClick={printGatePass} className="inline-flex items-center gap-1.5 rounded bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500">
              <Printer className="h-4 w-4" /> Print
            </button>
            <button type="button" title="Close preview" aria-label="Close gate pass preview" onClick={onClose} className="rounded p-1 text-slate-800 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500">
              <X className="h-5 w-5" strokeWidth={2.5} />
            </button>
          </div>

          <header className="flex items-center gap-2 border-b-2 border-slate-900 pb-[2mm]">
            <div aria-label="Billing firm logo" className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden border border-slate-300 bg-slate-50 text-xs font-bold text-slate-500">
              {logoSource
                ? <img src={logoSource} alt={`${firmName} logo`} onError={() => setLogoSource('')} className="h-full w-full object-contain" />
                : initials || 'LOGO'}
            </div>
            <h1 className="min-w-0 break-words text-xs font-bold leading-tight text-slate-950">{firmName}</h1>
          </header>

          <h2 className="py-2 text-center text-base font-bold uppercase tracking-wider text-slate-900">Gate Pass</h2>

          <dl className="divide-y divide-slate-200 border-y border-slate-200">
            <div className="flex justify-between gap-4 py-2">
              <dt className="text-xs font-medium text-slate-600">S.No</dt>
              <dd className="text-right font-mono text-sm font-bold text-slate-950">{transport.billNumber || '-'}</dd>
            </div>
            <div className="flex justify-between gap-4 py-2">
              <dt className="text-xs font-medium text-slate-600">Vehicle Number</dt>
              <dd className="text-right font-mono text-sm font-bold text-slate-950">{transport.vehicleNumber || '-'}</dd>
            </div>
            <div className="flex justify-between gap-4 py-2">
              <dt className="text-xs font-medium text-slate-600">Bags</dt>
              <dd className="text-right text-sm font-bold text-slate-950">{transport.bagNumbers ?? 0}</dd>
            </div>
          </dl>

          <p className="mt-auto pt-2 text-xs text-slate-600">
            Generated by: <span className="font-semibold text-slate-900">{currentUser?.name || currentUser?.username || '-'}</span>
            {' '}<br/>{generatedDate} | {generatedTime}
          </p>
        </article>
      </div>
    </div>,
    document.body
  );
};
