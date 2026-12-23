import React, { useEffect, useState } from 'react';
import { Copy, Edit2, Loader2, Plus, Search, Trash2, X } from 'lucide-react';
import { personalMasterApi, PersonalFamilyMember, PersonalInsurance, PersonalInsuranceInput } from '../../api/personalMaster';
import { useApp } from '../../context/AppContext';
import { formatDate } from '../../utils/formatters';
import { ConfirmationModal } from '../common/ConfirmationModal';
import { DateInput } from '../common/DateInput';

type MemberOption = Pick<PersonalFamilyMember, 'id' | 'name'>;
type InsuranceForm = Omit<PersonalInsuranceInput, 'member_id' | 'dob' | 'start_date' | 'maturity_date' | 'insured_amount' | 'premium_amount'> & {
  member_id: string;
  dob: string;
  start_date: string;
  maturity_date: string;
  insured_amount: string;
  premium_amount: string;
};

const emptyForm: InsuranceForm = {
  member_id: '', dob: '', policy_number: '', insurer: '', start_date: '', maturity_date: '',
  insured_amount: '', premium_amount: '', notes: ''
};

const inputClass = 'w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600';
const labelClass = 'mb-1 block text-xs font-medium text-slate-600';

function wholeAmount(value: string | null): string {
  return (value ?? '').replace(/^(\d+)\.0+$/, '$1');
}

function displayAmount(value: string | null): string {
  if (!value) return '-';
  const amount = wholeAmount(value);
  return /^\d+$/.test(amount) ? amount : 'Non-integer amount';
}

export function InsuranceAmountInput({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  const invalid = value !== '' && !/^\d+$/.test(value);
  return (
    <label>
      <span className={labelClass}>{label}</span>
      <input type="text" inputMode="numeric" pattern="[0-9]*" title="Enter a non-negative whole number"
        value={value} onChange={event => {
          if (/^\d*$/.test(event.target.value)) onChange(event.target.value);
        }} aria-invalid={invalid || undefined} className={inputClass} />
      {invalid && <span className="mt-1 block text-xs text-red-600">Enter a non-negative whole number.</span>}
    </label>
  );
}

export function formFromPolicy(policy: PersonalInsurance): InsuranceForm {
  return {
    member_id: String(policy.member_id),
    dob: policy.dob ?? '',
    policy_number: policy.policy_number ?? '',
    insurer: policy.insurer ?? '',
    start_date: policy.start_date ?? '',
    maturity_date: policy.maturity_date ?? '',
    insured_amount: wholeAmount(policy.insured_amount),
    premium_amount: wholeAmount(policy.premium_amount),
    notes: policy.notes ?? ''
  };
}

export function payloadFromForm(form: InsuranceForm): PersonalInsuranceInput {
  return {
    member_id: Number(form.member_id),
    dob: form.dob || null,
    policy_number: form.policy_number.trim(),
    insurer: form.insurer.trim(),
    start_date: form.start_date || null,
    maturity_date: form.maturity_date || null,
    insured_amount: form.insured_amount || null,
    premium_amount: form.premium_amount || null,
    notes: form.notes.trim()
  };
}

export function changedFields(original: PersonalInsuranceInput, updated: PersonalInsuranceInput): Partial<PersonalInsuranceInput> {
  const changes: Partial<PersonalInsuranceInput> = {};
  if (original.member_id !== updated.member_id) changes.member_id = updated.member_id;
  if (original.dob !== updated.dob) changes.dob = updated.dob;
  if (original.policy_number !== updated.policy_number) changes.policy_number = updated.policy_number;
  if (original.insurer !== updated.insurer) changes.insurer = updated.insurer;
  if (original.start_date !== updated.start_date) changes.start_date = updated.start_date;
  if (original.maturity_date !== updated.maturity_date) changes.maturity_date = updated.maturity_date;
  if (original.insured_amount !== updated.insured_amount) changes.insured_amount = updated.insured_amount;
  if (original.premium_amount !== updated.premium_amount) changes.premium_amount = updated.premium_amount;
  if (original.notes !== updated.notes) changes.notes = updated.notes;
  return changes;
}

export function InsurancePolicyRow({ policy, memberName, onCopy, onEdit, onDelete }: {
  policy: PersonalInsurance;
  memberName: string;
  onCopy: (policyNumber: string) => void;
  onEdit: (policy: PersonalInsurance) => void;
  onDelete: (policy: PersonalInsurance) => void;
}) {
  return (
  <tr className="hover:bg-slate-50/70">
    <td className="whitespace-nowrap px-4 py-3">
      <div className="font-semibold text-slate-900">{memberName}</div>
      <div className="mt-1 text-slate-500">{formatDate(policy.dob)}</div>
    </td>
    <td className="px-4 py-3">
      <div className="flex items-center gap-1.5">
        <span className="font-semibold text-slate-900">{policy.policy_number}</span>
        {policy.policy_number && <button type="button" aria-label={`Copy policy number ${policy.policy_number}`} title="Copy policy number"
          onClick={() => onCopy(policy.policy_number)} className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"><Copy className="h-3.5 w-3.5" /></button>}
      </div>
      <div className="mt-1 text-slate-500">{policy.insurer || '-'}</div>
    </td>
    <td className="whitespace-nowrap px-4 py-3 text-slate-600"><div>{formatDate(policy.start_date)}</div><div className="mt-1">{formatDate(policy.maturity_date)}</div></td>
    <td className="whitespace-nowrap px-4 py-3"><span className="inline-block rounded-md bg-emerald-50 px-2 py-1 font-semibold text-emerald-700">{displayAmount(policy.insured_amount)}</span></td>
    <td className="whitespace-nowrap px-4 py-3"><span className="inline-block rounded-md bg-blue-50 px-2 py-1 font-semibold text-blue-700">{displayAmount(policy.premium_amount)}</span></td>
    <td className="max-w-xs whitespace-pre-wrap break-words px-4 py-3 text-slate-600">{policy.notes || '-'}</td>
    <td className="whitespace-nowrap px-4 py-3 text-right">
      <button type="button" aria-label={`Edit policy ${policy.policy_number}`} onClick={() => onEdit(policy)} className="rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"><Edit2 className="h-4 w-4" /></button>
      <button type="button" aria-label={`Delete policy ${policy.policy_number}`} onClick={() => onDelete(policy)} className="rounded p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-600"><Trash2 className="h-4 w-4" /></button>
    </td>
  </tr>
  );
}

export const PersonalInsuranceTab: React.FC = () => {
  const { showToast } = useApp();
  const [members, setMembers] = useState<MemberOption[]>([]);
  const [memberError, setMemberError] = useState('');
  const [memberReload, setMemberReload] = useState(0);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [memberFilter, setMemberFilter] = useState('');
  const [page, setPage] = useState(1);
  const [policies, setPolicies] = useState<PersonalInsurance[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [isLoading, setIsLoading] = useState(true);
  const [listError, setListError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [reload, setReload] = useState(0);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<PersonalInsurance | null>(null);
  const [form, setForm] = useState<InsuranceForm>(emptyForm);
  const [deleteTarget, setDeleteTarget] = useState<PersonalInsurance | null>(null);

  useEffect(() => {
    let active = true;
    setMemberError('');
    personalMasterApi.listMemberOptions().then(result => {
      if (active) setMembers(result);
    }).catch(error => {
      if (active) setMemberError(error instanceof Error ? error.message : 'Unable to load family members');
    });
    return () => { active = false; };
  }, [memberReload]);

  useEffect(() => {
    const timeout = window.setTimeout(() => {
      setDebouncedSearch(search.trim());
      setPage(1);
    }, 250);
    return () => window.clearTimeout(timeout);
  }, [search]);

  useEffect(() => {
    let active = true;
    setIsLoading(true);
    setListError('');
    personalMasterApi.listInsurance(debouncedSearch, page, 10, memberFilter ? Number(memberFilter) : undefined)
      .then(result => {
        if (!active) return;
        setPolicies(result.results);
        setTotal(result.total);
        setTotalPages(Math.max(1, result.totalPages));
      })
      .catch(error => {
        if (!active) return;
        setPolicies([]);
        setTotal(0);
        setTotalPages(1);
        const message = error instanceof Error ? error.message : 'Unable to load insurance policies';
        setListError(message);
        showToast(message, 'error');
      })
      .finally(() => { if (active) setIsLoading(false); });
    return () => { active = false; };
  }, [debouncedSearch, page, memberFilter, reload, showToast]);

  const openForm = (policy?: PersonalInsurance) => {
    setEditing(policy || null);
    setForm(policy ? formFromPolicy(policy) : emptyForm);
    setModalOpen(true);
  };

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!form.member_id || !form.policy_number.trim()) {
      showToast('Member and policy number are required', 'error');
      return;
    }
    if ([form.insured_amount, form.premium_amount].some(value => value !== '' && !/^\d+$/.test(value))) {
      showToast('Insurance amounts must be non-negative whole numbers', 'error');
      return;
    }
    const payload = payloadFromForm(form);
    setIsSubmitting(true);
    try {
      if (editing) {
        const changes = changedFields(payloadFromForm(formFromPolicy(editing)), payload);
        if (Object.keys(changes).length) await personalMasterApi.updateInsurance(editing.id, changes);
      } else {
        await personalMasterApi.addInsurance(payload);
      }
      showToast(editing ? 'Insurance policy updated successfully' : 'Insurance policy created successfully', 'success');
      setModalOpen(false);
      setReload(value => value + 1);
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Unable to save insurance policy', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setIsSubmitting(true);
    try {
      await personalMasterApi.deleteInsurance(deleteTarget.id);
      showToast('Insurance policy deleted successfully', 'success');
      setDeleteTarget(null);
      if (page > 1 && policies.length === 1) setPage(value => value - 1);
      else setReload(value => value + 1);
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Unable to delete insurance policy', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  const memberName = (id: number) => members.find(member => String(member.id) === String(id))?.name || `Member #${id}`;

  const copyPolicyNumber = async (policyNumber: string) => {
    try {
      await navigator.clipboard.writeText(policyNumber);
      showToast('Policy number copied', 'success');
    } catch (error) {
      showToast(error instanceof Error ? `Could not copy policy number: ${error.message}` : 'Could not copy policy number', 'error');
    }
  };

  return (
    <section className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xs">
      <div className="flex flex-col justify-between gap-3 border-b border-slate-100 p-3.5 sm:flex-row sm:items-center">
        <div className="relative min-w-0 flex-1 sm:max-w-md">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input aria-label="Search insurance policies" value={search} onChange={event => setSearch(event.target.value)} placeholder="Search insurance policies..." className={`${inputClass} py-1.5 pl-9 text-xs`} />
        </div>
        <button type="button" onClick={() => openForm()} className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800">
          <Plus className="h-3.5 w-3.5" /> Add Insurance
        </button>
      </div>
      <div className="border-b border-slate-100 px-3.5 py-2.5">
        <select aria-label="Filter by family member" value={memberFilter} onChange={event => { setMemberFilter(event.target.value); setPage(1); }} className={`${inputClass} sm:w-auto text-xs`}>
          <option value="">All family members</option>
          {members.map(member => <option key={member.id} value={member.id}>{member.name}</option>)}
        </select>
      </div>
      {memberError && <div role="alert" className="border-b border-red-100 bg-red-50 px-4 py-2 text-xs text-red-700">
        Could not load family members: {memberError}. <button type="button" onClick={() => setMemberReload(value => value + 1)} className="font-semibold underline">Retry</button>
      </div>}
      <div className="min-h-0 flex-1 overflow-auto">
        <table className="w-full text-left text-xs">
          <thead className="sticky top-0 border-b border-slate-200 bg-slate-50 font-semibold uppercase tracking-wider text-slate-500">
            <tr><th className="px-4 py-3">Member</th><th className="px-4 py-3">Policy</th><th className="px-4 py-3">Start / Maturity</th><th className="px-4 py-3">Insured Amt</th><th className="px-4 py-3">Premium</th><th className="px-4 py-3">Notes</th><th className="px-4 py-3 text-right">Actions</th></tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {isLoading ? <tr><td colSpan={7} className="py-10 text-center text-slate-500"><Loader2 className="mr-2 inline h-4 w-4 animate-spin" />Loading policies...</td></tr>
              : listError ? <tr><td colSpan={7} role="alert" className="py-10 text-center text-red-700">Could not load insurance policies: {listError}. <button type="button" onClick={() => setReload(value => value + 1)} className="font-semibold underline">Retry</button></td></tr>
                : policies.length === 0 ? <tr><td colSpan={7} className="py-10 text-center text-slate-500">No insurance policies found.</td></tr>
                : policies.map(policy => <InsurancePolicyRow key={policy.id} policy={policy} memberName={memberName(policy.member_id)}
                  onCopy={value => void copyPolicyNumber(value)} onEdit={openForm} onDelete={setDeleteTarget} />)}
          </tbody>
        </table>
      </div>
      <div className="flex items-center justify-between border-t border-slate-100 px-4 py-2.5 text-xs text-slate-500">
        <span>{total} record{total === 1 ? '' : 's'}</span>
        <div className="flex items-center gap-2">
          <button type="button" disabled={page <= 1 || isLoading} onClick={() => setPage(value => value - 1)} className="rounded border border-slate-200 px-2.5 py-1 disabled:opacity-40">Previous</button>
          <span>Page {page} of {totalPages}</span>
          <button type="button" disabled={page >= totalPages || isLoading} onClick={() => setPage(value => value + 1)} className="rounded border border-slate-200 px-2.5 py-1 disabled:opacity-40">Next</button>
        </div>
      </div>

      {modalOpen && <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
        <form onSubmit={save} className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl bg-white shadow-xl">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
            <h2 className="text-base font-semibold text-slate-900">{editing ? 'Edit Insurance Policy' : 'Add Insurance Policy'}</h2>
            <button type="button" aria-label="Close" disabled={isSubmitting} onClick={() => setModalOpen(false)} className="text-slate-400 hover:text-slate-700"><X className="h-5 w-5" /></button>
          </div>
          <div className="grid gap-4 overflow-auto p-5 sm:grid-cols-2">
            <label><span className={labelClass}>Family member *</span><select required value={form.member_id} onChange={e => setForm({ ...form, member_id: e.target.value })} className={inputClass}>
              <option value="">Select a member</option>
              {form.member_id && !members.some(member => String(member.id) === form.member_id) && <option value={form.member_id}>Member #{form.member_id}</option>}
              {members.map(member => <option key={member.id} value={member.id}>{member.name}</option>)}
            </select></label>
            <div><label htmlFor="insurance-dob" className={labelClass}>Date of birth</label><DateInput id="insurance-dob" value={form.dob} onChange={value => setForm({ ...form, dob: value })} /></div>
            <label><span className={labelClass}>Policy number *</span><input required value={form.policy_number} onChange={e => setForm({ ...form, policy_number: e.target.value })} className={inputClass} /></label>
            <label><span className={labelClass}>Insurer</span><input value={form.insurer} onChange={e => setForm({ ...form, insurer: e.target.value })} className={inputClass} /></label>
            <div><label htmlFor="insurance-start-date" className={labelClass}>Start date</label><DateInput id="insurance-start-date" value={form.start_date} onChange={value => setForm({ ...form, start_date: value })} /></div>
            <div><label htmlFor="insurance-maturity-date" className={labelClass}>Maturity date</label><DateInput id="insurance-maturity-date" value={form.maturity_date} onChange={value => setForm({ ...form, maturity_date: value })} /></div>
            <InsuranceAmountInput label="Insured amount" value={form.insured_amount} onChange={value => setForm({ ...form, insured_amount: value })} />
            <InsuranceAmountInput label="Premium amount" value={form.premium_amount} onChange={value => setForm({ ...form, premium_amount: value })} />
            <label className="sm:col-span-2"><span className={labelClass}>Notes</span><textarea rows={3} value={form.notes} onChange={e => setForm({ ...form, notes: e.target.value })} className={inputClass} /></label>
          </div>
          <div className="flex justify-end gap-2 border-t border-slate-100 bg-slate-50 px-5 py-3">
            <button type="button" disabled={isSubmitting} onClick={() => setModalOpen(false)} className="rounded-lg px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-200/60">Cancel</button>
            <button type="submit" disabled={isSubmitting} className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50">{isSubmitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}{editing ? 'Save Changes' : 'Create Policy'}</button>
          </div>
        </form>
      </div>}
      <ConfirmationModal isOpen={Boolean(deleteTarget)} title="Delete insurance policy"
        message={`Delete insurance policy "${deleteTarget?.policy_number}"? This record will be deactivated.`}
        confirmLabel="Delete" disabled={isSubmitting} onCancel={() => setDeleteTarget(null)} onConfirm={() => void confirmDelete()} />
    </section>
  );
};
