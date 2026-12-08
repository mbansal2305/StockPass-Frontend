import React, { useEffect, useRef, useState } from 'react';
import { Copy, ExternalLink, MapPin, X } from 'lucide-react';
import { masterApi } from '../../api/master';
import { getClientFlagBadge, getClientTypeBadge, getClientTypeLabel } from '../../utils/formatters';

interface ClientDetails {
  id: number | string;
  name: string;
  address: string | null;
  city: string | null;
  pincode: string | null;
  maan_no: string | null;
  contact_name: string | null;
  pri_contact: string | null;
  sec_contact: string | null;
  type: string | null;
  flag: string | null;
  location_url: string | null;
  notes: string | null;
}

interface RouteClientButtonProps {
  clientId: string;
  name: string;
  onSelect: (id: string, name: string) => void;
  disabled?: boolean;
}

export const RouteClientButton: React.FC<RouteClientButtonProps> = ({ clientId, name, onSelect, disabled = false }) => {
  if (disabled || !/^\d+$/.test(clientId) || !Number.isSafeInteger(Number(clientId)) || Number(clientId) <= 0) {
    return <span className="truncate text-slate-900 font-semibold">{name}</span>;
  }

  return (
    <button
      type="button"
      onClick={() => onSelect(clientId, name)}
      className="truncate text-left font-semibold text-blue-700 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600"
      aria-label={`View client details for ${name}`}
    >
      {name}
    </button>
  );
};

interface RouteClientDetailsProps {
  id: string;
  name: string;
  onClose: () => void;
  showToast: (text: string, type?: 'success' | 'error' | 'info') => void;
}

export const RouteClientDetails: React.FC<RouteClientDetailsProps> = ({ id, name, onClose, showToast }) => {
  const [client, setClient] = useState<ClientDetails | null>(null);
  const [error, setError] = useState('');
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    let active = true;
    setClient(null);
    setError('');
    void masterApi.get<ClientDetails>('businessclient', id).then(result => {
      if (!result || typeof result.name !== 'string' || !result.name.trim()) {
        throw new Error('Invalid client details response');
      }
      if (active) setClient(result);
    }).catch((err: unknown) => {
      if (active) setError(err instanceof Error && err.message ? err.message : 'Failed to load client details.');
    });
    return () => { active = false; };
  }, [id]);

  useEffect(() => {
    const previousFocus = document.activeElement;
    closeRef.current?.focus();
    return () => {
      if (previousFocus instanceof HTMLElement) previousFocus.focus();
    };
  }, []);

  const copyDetail = async (value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      showToast(`${label} copied`, 'success');
    } catch (error) {
      showToast(error instanceof Error ? `Could not copy ${label.toLowerCase()}: ${error.message}` : `Could not copy ${label.toLowerCase()}`, 'error');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
      onClick={onClose}
      onKeyDown={event => {
        if (event.key === 'Escape') {
          event.stopPropagation();
          onClose();
        } else if (event.key === 'Tab') {
          event.preventDefault();
          closeRef.current?.focus();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="route-client-details-title"
        className="w-full max-w-lg max-h-[85vh] overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-xl"
        onClick={event => event.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 p-4">
          <div>
            <h2 id="route-client-details-title" className="text-lg font-bold text-slate-900">Client details</h2>
            <p className="mt-1 text-base text-slate-600">{client?.name || name}</p>
          </div>
          <button ref={closeRef} type="button" onClick={onClose} aria-label="Close client details" className="rounded-lg p-1 text-slate-500 hover:text-slate-900">
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="p-4 text-sm">
          {error ? (
            <p role="alert" className="text-red-700">Could not load client details: {error}</p>
          ) : !client ? (
            <p role="status" className="text-slate-500">Loading client details...</p>
          ) : (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                {(() => {
                  const typeBadge = getClientTypeBadge(client.type || '');
                  return (
                    <span className={`inline-flex items-center rounded border px-2.5 py-1 text-xs font-medium ${typeBadge.bg} ${typeBadge.text} ${typeBadge.border}`}>
                      {getClientTypeLabel(client.type || '')}
                    </span>
                  );
                })()}
                {(() => {
                  const flagBadge = getClientFlagBadge(client.flag || '');
                  return (
                    <span className={`inline-flex items-center rounded border px-2.5 py-1 text-xs font-medium ${flagBadge.bg} ${flagBadge.text} ${flagBadge.border}`}>
                      {flagBadge.label}
                    </span>
                  );
                })()}
              </div>

              <section className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm">
                <h3 className="mb-2 text-sm font-semibold text-slate-700">Address</h3>
                <div className="flex items-start gap-2 text-slate-600">
                  <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
                  <div className="min-w-0">
                    <p className="break-words">{client.address || '—'}</p>
                    <p className="mt-1 text-xs text-slate-500">
                      {[client.city, client.pincode].filter(Boolean).join(' · ') || '—'}
                    </p>
                  </div>
                </div>
                {client.location_url && (
                  <div className="mt-3 flex flex-wrap items-center gap-3 border-t border-slate-200/70 pt-2">
                    <a
                      href={client.location_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-medium text-blue-600 hover:underline"
                    >
                      Open location <ExternalLink className="h-3 w-3" aria-hidden="true" />
                    </a>
                    <button
                      type="button"
                      onClick={() => void copyDetail(client.location_url!, 'Location URL')}
                      className="inline-flex items-center gap-1 font-medium text-slate-600 hover:text-blue-700"
                      aria-label="Copy location URL"
                    >
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" /> Copy URL
                    </button>
                  </div>
                )}
              </section>

              <section className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm">
                <h3 className="mb-2 text-sm font-semibold text-slate-700">Contact</h3>
                <dl className="space-y-2">
                  <div className="grid grid-cols-[7rem_1fr] gap-3">
                    <dt className="font-medium text-slate-500">Name</dt>
                    <dd className="break-words text-slate-900">{client.contact_name || '—'}</dd>
                  </div>
                  {([
                    ['Primary', client.pri_contact],
                    ['Secondary', client.sec_contact]
                  ] as const).map(([label, value]) => (
                    <div key={label} className="grid grid-cols-[7rem_1fr] items-center gap-3">
                      <dt className="font-medium text-slate-500">{label}</dt>
                      <dd className="flex min-w-0 items-center justify-between gap-2 text-slate-900">
                        <span className="break-all">{value || '—'}</span>
                        {value && (
                          <button
                            type="button"
                            onClick={() => void copyDetail(value, `${label} contact`)}
                            className="shrink-0 rounded p-1 text-slate-500 hover:bg-white hover:text-blue-700"
                            aria-label={`Copy ${label.toLowerCase()} contact`}
                          >
                            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        )}
                      </dd>
                    </div>
                  ))}
                </dl>
              </section>

              {client.maan_no && (
                <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm">
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-500">Maan No.</p>
                    <p className="mt-1 break-all text-slate-900">{client.maan_no}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void copyDetail(client.maan_no!, 'Maan No.')}
                    className="shrink-0 rounded p-1 text-slate-500 hover:bg-white hover:text-blue-700"
                    aria-label="Copy Maan No."
                  >
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              )}

              {client.notes && (
                <section className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm">
                  <h3 className="mb-1 font-semibold text-slate-700">Notes</h3>
                  <p className="whitespace-pre-wrap text-slate-600">{client.notes}</p>
                </section>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
