import React, { useCallback, useEffect, useState } from 'react';
import { Building2, Copy, Edit2, Home, Loader2, MapPin, Plus, Search, ShieldCheck, Trash2, Users, X } from 'lucide-react';
import { personalMasterApi, PersonalFamilyMember, PersonalProperty, PropertyManagementFilter } from '../../api/personalMaster';
import { useApp } from '../../context/AppContext';
import { ConfirmationModal } from '../common/ConfirmationModal';
import { PersonalInsuranceTab } from './PersonalInsuranceTab';

type PersonalTab = 'properties' | 'family' | 'insurance';

interface PropertyForm {
  name: string;
  address: string;
  city: string;
  pincode: string;
  contact_name: string;
  owner_name: string;
  ownership: string;
  location_url: string;
  is_rent: boolean;
  is_electricity: boolean;
  is_land: boolean;
  property_area: string;
  cost: string;
  cost_unit: string;
  status: string;
  namantran_coll: boolean;
  namantran_np: boolean;
  property_tax_id: string;
  ivrs: string;
  notes: string;
}

const emptyProperty: PropertyForm = {
  name: '',
  address: '',
  city: '',
  pincode: '',
  contact_name: '',
  owner_name: '',
  ownership: '',
  location_url: '',
  is_rent: false,
  is_electricity: false,
  is_land: false,
  property_area: '',
  cost: '',
  cost_unit: 'PSF',
  status: 'active',
  namantran_coll: false,
  namantran_np: false,
  property_tax_id: '',
  ivrs: '',
  notes: ''
};

const propertyFormFromRecord = (property: PersonalProperty): PropertyForm => ({
  ...emptyProperty,
  name: property.name || '',
  address: property.address || '',
  city: property.city || '',
  pincode: property.pincode || '',
  contact_name: property.contact_name || '',
  owner_name: property.owner_name || '',
  ownership: property.ownership == null ? '' : String(property.ownership),
  location_url: property.location_url || '',
  is_rent: Boolean(property.is_rent),
  is_electricity: Boolean(property.is_electricity),
  is_land: Boolean(property.is_land),
  property_area: property.property_area == null ? '' : String(property.property_area),
  cost: property.cost == null ? '' : String(property.cost),
  cost_unit: property.cost_unit || 'PSF',
  status: property.status || 'active',
  namantran_coll: Boolean(property.namantran_coll),
  namantran_np: Boolean(property.namantran_np),
  property_tax_id: property.property_tax_id || '',
  ivrs: property.ivrs || '',
  notes: property.notes || ''
});

const formatDecimalValue = (value: string | number | null | undefined): string | null => {
  if (value === undefined || value === null || value === '') return null;
  const numericValue = Number(value);
  return Number.isFinite(numericValue)
    ? Number.isInteger(numericValue)
      ? String(numericValue)
      : numericValue.toFixed(2).replace(/\.?0+$/, '')
    : String(value);
};

const formatDecimal = (value: string | number | null | undefined, suffix = ''): string => {
  const formattedValue = formatDecimalValue(value);
  return formattedValue === null ? '-' : `${formattedValue}${suffix}`;
};

const formatOwnership = (value: PersonalProperty['ownership']): string => {
  const formattedValue = formatDecimalValue(value);
  return formattedValue === null ? '' : ` (${formattedValue}%)`;
};

const propertyPayload = (form: PropertyForm): Omit<PersonalProperty, 'id'> => ({
  name: form.name.trim(),
  address: form.address.trim(),
  city: form.city.trim(),
  pincode: form.pincode.trim(),
  contact_name: form.contact_name.trim(),
  owner_name: form.owner_name.trim(),
  ownership: form.ownership ? Number(form.ownership) : undefined,
  location_url: form.location_url.trim(),
  is_rent: form.is_rent,
  is_electricity: form.is_electricity,
  is_land: form.is_land,
  property_area: form.property_area ? Number(form.property_area) : undefined,
  cost: form.cost ? Number(form.cost) : undefined,
  cost_unit: form.cost_unit.trim(),
  status: form.status.trim(),
  namantran_coll: form.namantran_coll,
  namantran_np: form.namantran_np,
  property_tax_id: form.property_tax_id.trim(),
  ivrs: form.ivrs.trim(),
  notes: form.notes.trim()
});

const inputClass = 'w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600';
const labelClass = 'mb-1 block text-xs font-medium text-slate-600';

const propertyManagementFilters: {
  value: PropertyManagementFilter | 'all';
  label: string;
  activeClass: string;
  inactiveClass: string;
  indicatorClass?: string;
}[] = [
  {
    value: 'all',
    label: 'All',
    activeClass: 'bg-white text-slate-900 border-slate-400 ring-2 ring-slate-400/30',
    inactiveClass: 'bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200/60'
  },
  {
    value: 'is_rent',
    label: 'Rent',
    activeClass: 'bg-blue-100 text-blue-900 border-blue-300 ring-2 ring-blue-400/30',
    inactiveClass: 'bg-blue-50 text-blue-800 border-blue-200 hover:bg-blue-100/60',
    indicatorClass: 'bg-blue-500 border-blue-600'
  },
  {
    value: 'is_electricity',
    label: 'Electricity',
    activeClass: 'bg-amber-100 text-amber-900 border-amber-300 ring-2 ring-amber-400/30',
    inactiveClass: 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100/60',
    indicatorClass: 'bg-amber-500 border-amber-600'
  },
  {
    value: 'is_land',
    label: 'Land',
    activeClass: 'bg-emerald-100 text-emerald-900 border-emerald-300 ring-2 ring-emerald-400/30',
    inactiveClass: 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100/60',
    indicatorClass: 'bg-emerald-500 border-emerald-600'
  }
];

export const PersonalMasterScreen: React.FC = () => {
  const { currentUser, showToast } = useApp();
  const [tab, setTab] = useState<PersonalTab>('properties');
  const [propertyManagementFilter, setPropertyManagementFilter] = useState<PropertyManagementFilter | 'all'>('all');
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [page, setPage] = useState(1);
  const [properties, setProperties] = useState<PersonalProperty[]>([]);
  const [familyMembers, setFamilyMembers] = useState<PersonalFamilyMember[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [propertyModalOpen, setPropertyModalOpen] = useState(false);
  const [memberModalOpen, setMemberModalOpen] = useState(false);
  const [editingProperty, setEditingProperty] = useState<PersonalProperty | null>(null);
  const [editingMember, setEditingMember] = useState<PersonalFamilyMember | null>(null);
  const [propertyForm, setPropertyForm] = useState<PropertyForm>(emptyProperty);
  const [memberForm, setMemberForm] = useState({ name: '', phone_number: '' });
  const [deleteTarget, setDeleteTarget] = useState<
    { type: 'property'; item: PersonalProperty } | { type: 'member'; item: PersonalFamilyMember } | null
  >(null);

  useEffect(() => {
    const timeout = window.setTimeout(() => {
      setDebouncedSearch(search.trim());
      setPage(1);
    }, 250);
    return () => window.clearTimeout(timeout);
  }, [search]);

  const loadData = useCallback(async () => {
    setIsLoading(true);
    try {
      const result = tab === 'properties'
        ? await personalMasterApi.listProperties(
          debouncedSearch,
          page,
          10,
          propertyManagementFilter === 'all' ? undefined : propertyManagementFilter
        )
        : await personalMasterApi.listFamilyMembers(debouncedSearch, page);
      if (tab === 'properties') setProperties(result.results as PersonalProperty[]);
      else setFamilyMembers(result.results as PersonalFamilyMember[]);
      setTotal(result.total);
      setTotalPages(result.totalPages);
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Unable to load personal records', 'error');
    } finally {
      setIsLoading(false);
    }
  }, [tab, debouncedSearch, page, propertyManagementFilter, showToast]);

  useEffect(() => {
    if (currentUser?.role === 'OWNER' && tab !== 'insurance') void loadData();
  }, [currentUser?.role, loadData]);

  if (currentUser?.role !== 'OWNER') {
    return (
      <div className="flex flex-1 items-center justify-center rounded-xl border border-amber-200 bg-amber-50 p-8 text-sm text-amber-800">
        Only owners can access personal records.
      </div>
    );
  }

  const openPropertyForm = (property?: PersonalProperty) => {
    setEditingProperty(property || null);
    setPropertyForm(property ? propertyFormFromRecord(property) : emptyProperty);
    setPropertyModalOpen(true);
  };

  const openMemberForm = (member?: PersonalFamilyMember) => {
    setEditingMember(member || null);
    setMemberForm({ name: member?.name || '', phone_number: member?.phone_number || '' });
    setMemberModalOpen(true);
  };

  const copyPropertyValue = async (value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      showToast(`${label} copied`, 'success');
    } catch (error) {
      showToast(error instanceof Error ? `Could not copy ${label.toLowerCase()}: ${error.message}` : `Could not copy ${label.toLowerCase()}`, 'error');
    }
  };

  const saveProperty = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!propertyForm.name.trim()) {
      showToast('Property name is required', 'error');
      return;
    }
    if ([propertyForm.ownership, propertyForm.property_area, propertyForm.cost]
      .some(value => value.trim() !== '' && !Number.isFinite(Number(value)))) {
      showToast('Enter valid numbers for ownership, area, and cost', 'error');
      return;
    }
    if (!propertyForm.is_rent && !propertyForm.is_electricity && !propertyForm.is_land) {
      showToast('Select at least one property management type', 'error');
      return;
    }

    setIsSubmitting(true);
    try {
      if (editingProperty) await personalMasterApi.updateProperty(editingProperty.id, propertyPayload(propertyForm));
      else await personalMasterApi.addProperty(propertyPayload(propertyForm));
      showToast(editingProperty ? 'Property updated successfully' : 'Property created successfully', 'success');
      setPropertyModalOpen(false);
      await loadData();
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Unable to save property', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  const saveMember = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!memberForm.name.trim()) {
      showToast('Family member name is required', 'error');
      return;
    }

    setIsSubmitting(true);
    try {
      const payload = {
        name: memberForm.name.trim(),
        ...(memberForm.phone_number.trim() ? { phone_number: memberForm.phone_number.trim() } : {})
      };
      if (editingMember) await personalMasterApi.updateFamilyMember(editingMember.id, payload);
      else await personalMasterApi.addFamilyMember(payload);
      showToast(editingMember ? 'Family member updated successfully' : 'Family member created successfully', 'success');
      setMemberModalOpen(false);
      await loadData();
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Unable to save family member', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setIsSubmitting(true);
    try {
      if (deleteTarget.type === 'property') await personalMasterApi.deleteProperty(deleteTarget.item.id);
      else await personalMasterApi.deleteFamilyMember(deleteTarget.item.id);
      showToast('Record deleted successfully', 'success');
      setDeleteTarget(null);
      await loadData();
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Unable to delete record', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  const propertiesTab = tab === 'properties';
  const rows = propertiesTab ? properties : familyMembers;

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-5">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-bold tracking-tight text-slate-900">
            <Home className="h-5 w-5 text-blue-600" /> Personal Master Data
          </h1>
          <p className="mt-0.5 text-xs text-slate-500">Manage properties, family members, and insurance policies.</p>
        </div>
        <div className="inline-flex flex-wrap self-start rounded-xl bg-slate-200/80 p-1 sm:self-auto">
          <button type="button" onClick={() => { setTab('properties'); setPropertyManagementFilter('all'); setPage(1); setSearch(''); }}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold ${propertiesTab ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'}`}>
            <Building2 className="h-3.5 w-3.5" /> Properties
          </button>
          <button type="button" onClick={() => { setTab('family'); setPropertyManagementFilter('all'); setPage(1); setSearch(''); }}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold ${tab === 'family' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'}`}>
            <Users className="h-3.5 w-3.5" /> Family Members
          </button>
          <button type="button" onClick={() => { setTab('insurance'); setPropertyManagementFilter('all'); setPage(1); setSearch(''); }}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold ${tab === 'insurance' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'}`}>
            <ShieldCheck className="h-3.5 w-3.5" /> Insurance
          </button>
        </div>
      </div>

      {tab === 'insurance' ? <PersonalInsuranceTab /> : <section className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xs">
        <div className="flex flex-col justify-between gap-3 border-b border-slate-100 p-3.5 sm:flex-row sm:items-center">
          <div className="relative min-w-[220px] flex-1 sm:max-w-md">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input value={search} onChange={event => setSearch(event.target.value)} placeholder={`Search ${propertiesTab ? 'properties' : 'family members'}...`}
              className={`${inputClass} py-1.5 pl-9 pr-9 text-xs`} />
            {search && <button type="button" aria-label="Clear search" onClick={() => setSearch('')} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"><X className="h-4 w-4" /></button>}
          </div>
          <button type="button" onClick={() => propertiesTab ? openPropertyForm() : openMemberForm()}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800">
            <Plus className="h-3.5 w-3.5" /> Add {propertiesTab ? 'Property' : 'Family Member'}
          </button>
        </div>

        {propertiesTab && <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 px-3.5 py-2.5" aria-label="Filter properties by management type">
          <span className="mr-1 text-[11px] font-medium text-slate-500">Management type:</span>
          {propertyManagementFilters.map(filter => {
            const isSelected = propertyManagementFilter === filter.value;
            return (
              <button key={filter.value} type="button"
                onClick={() => {
                  setPropertyManagementFilter(current => current === filter.value && filter.value !== 'all' ? 'all' : filter.value);
                  setPage(1);
                }}
                aria-pressed={isSelected}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold transition-all ${isSelected ? filter.activeClass : filter.inactiveClass}`}>
                {filter.indicatorClass && <span className={`h-2.5 w-2.5 rounded-full border ${filter.indicatorClass}`} />}
                {filter.label}
              </button>
            );
          })}
        </div>}

        <div className="min-h-0 flex-1 overflow-auto">
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 z-10 border-b border-slate-200 bg-slate-50 font-semibold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-4 py-3">Name</th>
                {propertiesTab ? <>
                <th className="px-4 py-3">Address</th>
                <th className="px-4 py-3">Area / Cost</th>
                <th className="px-4 py-3">Contact / Owner</th>
                  <th className="px-4 py-3">Management</th>
                <th className="px-4 py-3">Namantran</th>
                <th className="px-4 py-3">Property Tax ID</th>
                <th className="px-4 py-3">IVRS</th>
                  <th className="px-4 py-3">Status</th>
                </> : <th className="px-4 py-3">Phone Number</th>}
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {isLoading ? <tr><td colSpan={propertiesTab ? 10 : 3} className="py-10 text-center text-slate-500"><Loader2 className="mr-2 inline h-4 w-4 animate-spin" />Loading records...</td></tr>
              : rows.length === 0 ? <tr><td colSpan={propertiesTab ? 10 : 3} className="py-10 text-center text-slate-500">No records found.</td></tr>
                : propertiesTab ? properties.map(property => (
                  <tr key={property.id} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3 font-semibold text-slate-900">{property.name}</td>
                  <td className="max-w-xs px-4 py-3 text-slate-600">
                    <div className="flex items-center gap-2">
                      {property.location_url && <a href={property.location_url} target="_blank" rel="noopener noreferrer"
                        aria-label={`Open location for ${property.name}`} title="Open location"
                        className="inline-flex shrink-0 items-center rounded-full border border-blue-200 bg-blue-50 p-1.5 text-blue-600 shadow-sm transition-colors hover:border-blue-300 hover:bg-blue-100 hover:text-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-1">
                        <MapPin className="h-3.5 w-3.5" />
                      </a>}
                      <div className="min-w-0">
                        <span className="block whitespace-normal break-words" title={property.address || undefined}>{property.address || '-'}</span>
                        {(property.city || property.pincode) && <div className="mt-1 whitespace-nowrap text-[11px] text-slate-500">
                          {property.city}{property.pincode && ` · ${property.pincode}`}
                        </div>}
                      </div>
                    </div>
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-slate-600">
                    <div>Area: {formatDecimal(property.property_area, ' Sq Feet')}</div>
                    <div className="mt-1">Cost: {formatDecimal(property.cost, property.cost_unit ? ` ${property.cost_unit}` : '')}</div>
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-slate-600">
                    <div>Contact: {property.contact_name || '-'}</div>
                    <div className="mt-1">Owner: {property.owner_name || '-'}{formatOwnership(property.ownership)}</div>
                  </td>
                    <td className="px-4 py-3"><div className="flex flex-wrap gap-1">
                      {property.is_rent && <span className="rounded bg-blue-50 px-1.5 py-0.5 text-blue-700">Rent</span>}
                      {property.is_electricity && <span className="rounded bg-amber-50 px-1.5 py-0.5 text-amber-700">Electricity</span>}
                      {property.is_land && <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-emerald-700">Land</span>}
                    </div></td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap gap-1">
                      <span className={`rounded px-1.5 py-0.5 ${property.namantran_coll ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'}`}>Collectry</span>
                      <span className={`rounded px-1.5 py-0.5 ${property.namantran_np ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'}`}>Nagar Palika</span>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-slate-600">
                    <div className="flex items-center gap-1.5">
                      <span>{property.property_tax_id || '-'}</span>
                      {property.property_tax_id && <button type="button" aria-label={`Copy property tax ID for ${property.name}`}
                        title="Copy property tax ID" onClick={() => void copyPropertyValue(property.property_tax_id || '', 'Property tax ID')}
                        className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700">
                        <Copy className="h-3.5 w-3.5" />
                      </button>}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-slate-600">
                  <div className="flex items-center gap-1.5">
                    <span>{property.ivrs || '-'}</span>
                    {property.ivrs && <button type="button" aria-label={`Copy IVRS for ${property.name}`}
                      title="Copy IVRS" onClick={() => void copyPropertyValue(property.ivrs || '', 'IVRS')}
                      className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700">
                      <Copy className="h-3.5 w-3.5" />
                    </button>}
                  </div>
                  </td>
                    <td className="px-4 py-3 capitalize text-slate-600">{property.status || 'active'}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-right">
                      <button type="button" aria-label={`Edit ${property.name}`} onClick={() => openPropertyForm(property)} className="rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"><Edit2 className="h-4 w-4" /></button>
                      <button type="button" aria-label={`Delete ${property.name}`} onClick={() => setDeleteTarget({ type: 'property', item: property })} className="rounded p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-600"><Trash2 className="h-4 w-4" /></button>
                    </td>
                  </tr>
                )) : familyMembers.map(member => (
                  <tr key={member.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-semibold text-slate-900">{member.name}</td>
                    <td className="px-4 py-3 text-slate-600">{member.phone_number || '-'}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-right">
                      <button type="button" aria-label={`Edit ${member.name}`} onClick={() => openMemberForm(member)} className="rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"><Edit2 className="h-4 w-4" /></button>
                      <button type="button" aria-label={`Delete ${member.name}`} onClick={() => setDeleteTarget({ type: 'member', item: member })} className="rounded p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-600"><Trash2 className="h-4 w-4" /></button>
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
        <div className="flex items-center justify-between border-t border-slate-100 px-4 py-2.5 text-xs text-slate-500">
          <span>{total} record{total === 1 ? '' : 's'}</span>
          <div className="flex items-center gap-2">
            <button type="button" disabled={page <= 1 || isLoading} onClick={() => setPage(current => current - 1)} className="rounded border border-slate-200 px-2.5 py-1 disabled:opacity-40">Previous</button>
            <span>Page {page} of {totalPages}</span>
            <button type="button" disabled={page >= totalPages || isLoading} onClick={() => setPage(current => current + 1)} className="rounded border border-slate-200 px-2.5 py-1 disabled:opacity-40">Next</button>
          </div>
        </div>
      </section>}

      {propertyModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form onSubmit={saveProperty} className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
              <h2 className="text-base font-semibold text-slate-900">{editingProperty ? 'Edit Property' : 'Add Property'}</h2>
              <button type="button" onClick={() => setPropertyModalOpen(false)} className="text-slate-400 hover:text-slate-700"><X className="h-5 w-5" /></button>
            </div>
            <div className="grid gap-4 overflow-auto p-5 sm:grid-cols-2">
              <label className="sm:col-span-2"><span className={labelClass}>Property name *</span><input required autoFocus value={propertyForm.name} onChange={e => setPropertyForm({ ...propertyForm, name: e.target.value })} className={inputClass} /></label>
              <fieldset className="sm:col-span-2">
                <legend className={labelClass}>Management types (select at least one) *</legend>
                <div className="flex flex-wrap gap-4">
                  {([
                    ['is_rent', 'Rental income'],
                    ['is_electricity', 'Electricity bills'],
                    ['is_land', 'Land management']
                  ] as const).map(([field, label]) => <label key={field} className="inline-flex items-center gap-2 text-sm text-slate-700">
                    <input type="checkbox" checked={propertyForm[field]} onChange={e => setPropertyForm({ ...propertyForm, [field]: e.target.checked })} className="h-4 w-4 rounded border-slate-300 text-blue-600" />{label}
                  </label>)}
                </div>
              </fieldset>
              <label><span className={labelClass}>Address</span><input value={propertyForm.address} onChange={e => setPropertyForm({ ...propertyForm, address: e.target.value })} className={inputClass} /></label>
              <label><span className={labelClass}>City</span><input value={propertyForm.city} onChange={e => setPropertyForm({ ...propertyForm, city: e.target.value })} className={inputClass} /></label>
              <label><span className={labelClass}>Pincode</span><input value={propertyForm.pincode} onChange={e => setPropertyForm({ ...propertyForm, pincode: e.target.value })} className={inputClass} /></label>
              <label><span className={labelClass}>Contact name</span><input value={propertyForm.contact_name} onChange={e => setPropertyForm({ ...propertyForm, contact_name: e.target.value })} className={inputClass} /></label>
              <label><span className={labelClass}>Owner name</span><input value={propertyForm.owner_name} onChange={e => setPropertyForm({ ...propertyForm, owner_name: e.target.value })} className={inputClass} /></label>
              <label><span className={labelClass}>Ownership (%)</span><input type="text" inputMode="decimal" value={propertyForm.ownership} onChange={e => {
                if (/^-?\d*(?:\.\d*)?$/.test(e.target.value)) setPropertyForm({ ...propertyForm, ownership: e.target.value });
              }} className={inputClass} /></label>
              <label><span className={labelClass}>Location URL</span><input type="url" value={propertyForm.location_url} onChange={e => setPropertyForm({ ...propertyForm, location_url: e.target.value })} className={inputClass} /></label>
              <label><span className={labelClass}>Property area (Sq Ft.)</span><input type="text" inputMode="decimal" value={propertyForm.property_area} onChange={e => {
                if (/^-?\d*(?:\.\d*)?$/.test(e.target.value)) setPropertyForm({ ...propertyForm, property_area: e.target.value });
              }} className={inputClass} /></label>
              <label><span className={labelClass}>Cost</span><input type="text" inputMode="decimal" value={propertyForm.cost} onChange={e => {
                if (/^-?\d*(?:\.\d*)?$/.test(e.target.value)) setPropertyForm({ ...propertyForm, cost: e.target.value });
              }} className={inputClass} /></label>
              <label><span className={labelClass}>Cost unit</span><input value={propertyForm.cost_unit} onChange={e => setPropertyForm({ ...propertyForm, cost_unit: e.target.value })} className={inputClass} /></label>
              <label><span className={labelClass}>Status</span><select value={propertyForm.status} onChange={e => setPropertyForm({ ...propertyForm, status: e.target.value })} className={inputClass}><option value="active">Active</option><option value="inactive">Inactive</option></select></label>
              <label><span className={labelClass}>Property tax ID</span><input value={propertyForm.property_tax_id} onChange={e => setPropertyForm({ ...propertyForm, property_tax_id: e.target.value })} className={inputClass} /></label>
              <label><span className={labelClass}>IVRS</span><input value={propertyForm.ivrs} onChange={e => setPropertyForm({ ...propertyForm, ivrs: e.target.value })} className={inputClass} /></label>
              <fieldset className="sm:col-span-2">
                <legend className={labelClass}>Namantran tracking</legend>
                <div className="flex gap-5">
                  <label className="inline-flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" checked={propertyForm.namantran_coll} onChange={e => setPropertyForm({ ...propertyForm, namantran_coll: e.target.checked })} className="h-4 w-4 rounded border-slate-300 text-blue-600" />Collectry</label>
                  <label className="inline-flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" checked={propertyForm.namantran_np} onChange={e => setPropertyForm({ ...propertyForm, namantran_np: e.target.checked })} className="h-4 w-4 rounded border-slate-300 text-blue-600" />Nagar Palika</label>
                </div>
              </fieldset>
              <label className="sm:col-span-2"><span className={labelClass}>Notes</span><textarea rows={3} value={propertyForm.notes} onChange={e => setPropertyForm({ ...propertyForm, notes: e.target.value })} className={inputClass} /></label>
            </div>
            <div className="flex justify-end gap-2 border-t border-slate-100 bg-slate-50 px-5 py-3">
              <button type="button" disabled={isSubmitting} onClick={() => setPropertyModalOpen(false)} className="rounded-lg px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-200/60">Cancel</button>
              <button type="submit" disabled={isSubmitting} className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50">{isSubmitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}{editingProperty ? 'Save Changes' : 'Create Property'}</button>
            </div>
          </form>
        </div>
      )}

      {memberModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form onSubmit={saveMember} className="w-full max-w-md overflow-hidden rounded-xl bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
              <h2 className="text-base font-semibold text-slate-900">{editingMember ? 'Edit Family Member' : 'Add Family Member'}</h2>
              <button type="button" onClick={() => setMemberModalOpen(false)} className="text-slate-400 hover:text-slate-700"><X className="h-5 w-5" /></button>
            </div>
            <div className="space-y-4 p-5">
              <label className="block"><span className={labelClass}>Name *</span><input required autoFocus value={memberForm.name} onChange={e => setMemberForm({ ...memberForm, name: e.target.value })} className={inputClass} /></label>
              <label className="block"><span className={labelClass}>Phone number (optional)</span><input type="tel" value={memberForm.phone_number} onChange={e => setMemberForm({ ...memberForm, phone_number: e.target.value })} className={inputClass} /></label>
            </div>
            <div className="flex justify-end gap-2 border-t border-slate-100 bg-slate-50 px-5 py-3">
              <button type="button" disabled={isSubmitting} onClick={() => setMemberModalOpen(false)} className="rounded-lg px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-200/60">Cancel</button>
              <button type="submit" disabled={isSubmitting} className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50">{isSubmitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}{editingMember ? 'Save Changes' : 'Create Member'}</button>
            </div>
          </form>
        </div>
      )}

      <ConfirmationModal isOpen={Boolean(deleteTarget)} title="Delete record"
        message={`Delete ${deleteTarget?.type === 'property' ? 'property' : 'family member'} "${deleteTarget?.item.name}"? This record will be deactivated.`}
        confirmLabel="Delete" disabled={isSubmitting} onCancel={() => setDeleteTarget(null)} onConfirm={() => void confirmDelete()} />
    </div>
  );
};
