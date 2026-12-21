import React, { useEffect, useRef } from 'react';
import { ChevronDown } from 'lucide-react';

export const PropertyFilter: React.FC<{
  sectionName: string;
  properties: { id: number; name: string }[];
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
