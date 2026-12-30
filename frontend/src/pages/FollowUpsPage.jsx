import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  CalendarClock,
  CheckCircle2,
  List,
  CalendarDays,
  Plus,
  Trash2,
  Edit3,
  RotateCcw,
} from 'lucide-react';
import {
  createFollowUp,
  deleteFollowUp,
  listFollowUps,
  updateFollowUp,
} from '../api/followUpsApi';
import { listLeads } from '../api/leadsApi';
import { extractApiError } from '../api/client';
import StatusBadge from '../components/StatusBadge';
import ConfirmModal from '../components/ConfirmModal';
import { EmptyState, ErrorBanner, LoadingSkeleton } from '../components/UiStates';

function toLocalDateTimeInput(isoString) {
  const date = isoString ? new Date(isoString) : new Date(Date.now() + 24 * 60 * 60 * 1000);
  const offset = date.getTimezoneOffset();
  const local = new Date(date.getTime() - offset * 60000);
  return local.toISOString().slice(0, 16);
}

export default function FollowUpsPage() {
  const [searchParams] = useSearchParams();
  const initialLeadId = searchParams.get('leadId') || '';

  const [followUps, setFollowUps] = useState([]);
  const [counts, setCounts] = useState({ total: 0, upcoming: 0, overdue: 0, completed: 0 });
  const [leads, setLeads] = useState([]);

  const [filter, setFilter] = useState('all');
  const [viewMode, setViewMode] = useState('list');

  const [editingId, setEditingId] = useState('');
  const [leadId, setLeadId] = useState(initialLeadId);
  const [dueAt, setDueAt] = useState(() => toLocalDateTimeInput());
  const [notes, setNotes] = useState('');

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  async function loadData(activeFilter = filter) {
    setLoading(true);
    setError('');
    try {
      const [fuData, leadsData] = await Promise.all([
        listFollowUps({ filter: activeFilter, limit: 100 }),
        listLeads({ limit: 100 }),
      ]);
      setFollowUps(fuData.items || []);
      setCounts(fuData.counts || { total: 0, upcoming: 0, overdue: 0, completed: 0 });
      setLeads(leadsData.items || []);
      if (!leadId && leadsData.items?.length) {
        setLeadId(leadsData.items[0].id);
      }
    } catch (err) {
      setError(extractApiError(err, 'Failed to load follow-ups'));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadData(filter);
  }, [filter]);

  function resetForm() {
    setEditingId('');
    setDueAt(toLocalDateTimeInput());
    setNotes('');
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    setNotice('');
    try {
      const isoDue = new Date(dueAt).toISOString();
      if (editingId) {
        await updateFollowUp(editingId, { dueAt: isoDue, notes: notes.trim() });
        setNotice('Follow-up updated.');
      } else {
        if (!leadId) {
          setError('Select a CRM lead first.');
          setSubmitting(false);
          return;
        }
        await createFollowUp({ leadId, dueAt: isoDue, notes: notes.trim() });
        setNotice('Follow-up reminder scheduled.');
      }
      resetForm();
      await loadData(filter);
    } catch (err) {
      setError(extractApiError(err, 'Failed to save follow-up'));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleToggleComplete(fu) {
    setError('');
    setNotice('');
    const nextStatus = fu.status === 'COMPLETED' ? 'PENDING' : 'COMPLETED';
    try {
      await updateFollowUp(fu.id, { status: nextStatus });
      setNotice(
        nextStatus === 'COMPLETED' ? 'Follow-up marked completed.' : 'Follow-up reopened.'
      );
      await loadData(filter);
    } catch (err) {
      setError(extractApiError(err, 'Failed to update follow-up status'));
    }
  }

  function handleStartEdit(fu) {
    setEditingId(fu.id);
    setLeadId(fu.leadId);
    setDueAt(toLocalDateTimeInput(fu.dueAt));
    setNotes(fu.notes || '');
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    setError('');
    try {
      await deleteFollowUp(deleteTarget.id);
      setDeleteTarget(null);
      setNotice('Follow-up removed.');
      await loadData(filter);
    } catch (err) {
      setError(extractApiError(err, 'Failed to delete follow-up'));
    } finally {
      setDeleting(false);
    }
  }

  const groupedSchedule = useMemo(() => {
    const groups = new Map();
    for (const item of followUps) {
      const dateKey = new Date(item.dueAt).toLocaleDateString(undefined, {
        weekday: 'short',
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      });
      if (!groups.has(dateKey)) groups.set(dateKey, []);
      groups.get(dateKey).push(item);
    }
    return [...groups.entries()];
  }, [followUps]);

  const FILTER_TABS = [
    { key: 'all', label: `All (${counts.total})` },
    { key: 'upcoming', label: `Upcoming (${counts.upcoming})` },
    { key: 'overdue', label: `Overdue (${counts.overdue})` },
    { key: 'completed', label: `Completed (${counts.completed})` },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#0F172A] tracking-tight">
            Follow-up Management
          </h1>
          <p className="text-sm text-[#64748B] mt-1">
            Schedule reminders for qualified leads, monitor overdue tasks, and track communication history.
          </p>
        </div>

        <div className="inline-flex rounded-xl border border-[#E2E8F0] bg-white p-1 shadow-sm">
          <button
            type="button"
            onClick={() => setViewMode('list')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
              viewMode === 'list'
                ? 'bg-[#2563EB] text-white'
                : 'text-[#64748B] hover:bg-slate-50 hover:text-[#0F172A]'
            }`}
          >
            <List className="h-3.5 w-3.5" />
            List View
          </button>
          <button
            type="button"
            onClick={() => setViewMode('calendar')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
              viewMode === 'calendar'
                ? 'bg-[#2563EB] text-white'
                : 'text-[#64748B] hover:bg-slate-50 hover:text-[#0F172A]'
            }`}
          >
            <CalendarDays className="h-3.5 w-3.5" />
            Schedule View
          </button>
        </div>
      </div>

      <ErrorBanner message={error} />

      {notice && (
        <div className="rounded-xl border border-green-200 bg-green-50 px-4 py-3 flex items-center gap-2 text-sm text-[#16A34A]">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-[#16A34A]" />
          <span className="font-medium">{notice}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Schedule / Edit Form */}
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-4 saas-card p-5 space-y-4 h-fit"
        >
          <div className="flex items-center justify-between pb-3 border-b border-[#E2E8F0]">
            <h2 className="text-sm font-bold text-[#0F172A] flex items-center gap-2">
              <Plus className="h-4 w-4 text-[#2563EB]" />
              {editingId ? 'Edit Follow-up' : 'Schedule Follow-up'}
            </h2>
            {editingId && (
              <button
                type="button"
                onClick={resetForm}
                className="text-xs font-semibold text-[#64748B] hover:text-[#0F172A] hover:underline"
              >
                Cancel Edit
              </button>
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#64748B] mb-1.5">CRM Lead</label>
            <select
              disabled={Boolean(editingId)}
              required
              value={leadId}
              onChange={(e) => setLeadId(e.target.value)}
              className="saas-select py-2"
            >
              <option value="">Select a lead...</option>
              {leads.map((lead) => (
                <option key={lead.id} value={lead.id}>
                  {lead.business?.name} ({lead.business?.city || lead.business?.category})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#64748B] mb-1.5">
              Date &amp; Time
            </label>
            <input
              type="datetime-local"
              required
              value={dueAt}
              onChange={(e) => setDueAt(e.target.value)}
              className="saas-input py-2"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#64748B] mb-1.5">Notes</label>
            <textarea
              rows={4}
              required
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Call business owner to discuss website draft or table reservation demo..."
              className="saas-input"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="saas-btn-primary w-full"
          >
            {submitting
              ? 'Saving...'
              : editingId
                ? 'Update Follow-up'
                : 'Create Follow-up'}
          </button>
        </form>

        {/* Follow-up List / Schedule View */}
        <div className="lg:col-span-8 space-y-4">
          <div className="flex flex-wrap gap-2">
            {FILTER_TABS.map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setFilter(tab.key)}
                className={`rounded-xl px-3.5 py-2 text-xs font-semibold border transition-colors ${
                  filter === tab.key
                    ? 'bg-[#2563EB] text-white border-[#2563EB] shadow-sm'
                    : 'bg-white text-[#64748B] border-[#E2E8F0] hover:bg-slate-50 hover:text-[#0F172A]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {loading ? (
            <LoadingSkeleton rows={5} />
          ) : followUps.length === 0 ? (
            <EmptyState
              icon={CalendarClock}
              title="No follow-ups in this view"
              description="Schedule a follow-up reminder on the left to keep track of upcoming outreach actions."
            />
          ) : viewMode === 'list' ? (
            <div className="saas-card divide-y divide-[#E2E8F0]/70">
              {followUps.map((fu) => (
                <div key={fu.id} className="p-4 flex flex-wrap items-start justify-between gap-4 hover:bg-[#F8FAFC] transition-colors">
                  <div className="space-y-1 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-[#0F172A]">
                        {fu.lead?.business?.name || 'Lead'}
                      </span>
                      <StatusBadge status={fu.status} />
                      <span className="text-xs text-[#64748B]">
                        {fu.lead?.business?.category}
                        {fu.lead?.business?.city ? ` • ${fu.lead.business.city}` : ''}
                      </span>
                    </div>
                    <p className="text-sm text-[#0F172A]/85">{fu.notes}</p>
                    <p className="text-xs text-[#64748B]">
                      Due: {new Date(fu.dueAt).toLocaleString()}
                      {fu.completedAt
                        ? ` • Completed: ${new Date(fu.completedAt).toLocaleString()}`
                        : ''}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleToggleComplete(fu)}
                      className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                        fu.status === 'COMPLETED'
                          ? 'border-[#E2E8F0] bg-white text-[#0F172A] hover:bg-slate-50'
                          : 'border-green-200 bg-green-50 text-green-700 hover:bg-green-100'
                      }`}
                    >
                      {fu.status === 'COMPLETED' ? (
                        <>
                          <RotateCcw className="h-3.5 w-3.5" />
                          Reopen
                        </>
                      ) : (
                        <>
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Complete
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => handleStartEdit(fu)}
                      className="p-1.5 rounded-lg border border-[#E2E8F0] bg-white text-[#64748B] hover:bg-slate-50 hover:text-[#0F172A]"
                      title="Edit follow-up"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                    </button>

                    <button
                      type="button"
                      onClick={() => setDeleteTarget(fu)}
                      className="p-1.5 rounded-lg border border-red-200 bg-white text-[#DC2626] hover:bg-red-50"
                      title="Delete follow-up"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="space-y-4">
              {groupedSchedule.map(([dateLabel, items]) => (
                <div
                  key={dateLabel}
                  className="saas-card overflow-hidden"
                >
                  <div className="bg-[#EFF6FF]/60 px-4 py-2.5 border-b border-[#E2E8F0] flex items-center justify-between">
                    <span className="text-xs font-bold uppercase tracking-wide text-[#0F172A]">
                      {dateLabel}
                    </span>
                    <span className="text-xs font-medium text-[#2563EB]">
                      {items.length} reminder(s)
                    </span>
                  </div>
                  <div className="divide-y divide-[#E2E8F0]/70">
                    {items.map((fu) => (
                      <div key={fu.id} className="p-3.5 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-bold text-[#2563EB] tabular-nums">
                              {new Date(fu.dueAt).toLocaleTimeString([], {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </span>
                            <span className="text-sm font-semibold text-[#0F172A] truncate">
                              {fu.lead?.business?.name}
                            </span>
                            <StatusBadge status={fu.status} />
                          </div>
                          <p className="text-xs text-[#64748B] mt-1">{fu.notes}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleToggleComplete(fu)}
                          className="rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1 text-xs font-semibold text-[#0F172A] hover:bg-slate-50 shrink-0"
                        >
                          {fu.status === 'COMPLETED' ? 'Reopen' : 'Complete'}
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete Follow-up"
        message={`Delete the scheduled follow-up for ${deleteTarget?.lead?.business?.name || 'this lead'}?`}
        confirmLabel="Delete Follow-up"
        loading={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
}
