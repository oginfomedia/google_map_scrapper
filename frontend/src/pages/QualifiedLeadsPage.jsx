import { useEffect, useState } from 'react';
import {
  Download,
  Search,
  Trash2,
  Eye,
  RefreshCw,
  Users,
} from 'lucide-react';
import {
  deleteLead,
  exportLeadsCsv,
  getLead,
  listLeads,
  updateLead,
} from '../api/leadsApi';
import { extractApiError } from '../api/client';
import StatusBadge from '../components/StatusBadge';
import ConfirmModal from '../components/ConfirmModal';
import LeadDetailModal from '../components/LeadDetailModal';
import {
  EmptyState,
  ErrorBanner,
  LoadingSkeleton,
  Pagination,
} from '../components/UiStates';

const CRM_STATUSES = [
  'NEW',
  'QUALIFIED',
  'CONTACTED',
  'INTERESTED',
  'NOT_INTERESTED',
  'CONVERTED',
  'LOST',
];

export default function QualifiedLeadsPage() {
  const [leads, setLeads] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, totalPages: 1, total: 0 });
  const [filters, setFilters] = useState({
    search: '',
    category: '',
    location: '',
    minScore: '',
    priority: '',
    websiteStatus: '',
    qualificationStatus: '',
    crmStatus: '',
    sortBy: 'leadScore',
    sortOrder: 'desc',
  });
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState('');
  const [selectedLead, setSelectedLead] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  function buildQueryParams(page = 1, activeFilters = filters) {
    const params = {
      page,
      limit: 25,
      sortBy: activeFilters.sortBy,
      sortOrder: activeFilters.sortOrder,
    };
    if (activeFilters.search) params.search = activeFilters.search;
    if (activeFilters.category) params.category = activeFilters.category;
    if (activeFilters.location) params.location = activeFilters.location;
    if (activeFilters.minScore !== '') params.minScore = Number(activeFilters.minScore);
    if (activeFilters.priority) params.priority = activeFilters.priority;
    if (activeFilters.websiteStatus) params.websiteStatus = activeFilters.websiteStatus;
    if (activeFilters.qualificationStatus) {
      params.qualificationStatus = activeFilters.qualificationStatus;
    }
    if (activeFilters.crmStatus) params.crmStatus = activeFilters.crmStatus;
    return params;
  }

  async function loadLeads(page = 1, activeFilters = filters) {
    setLoading(true);
    setError('');
    try {
      const data = await listLeads(buildQueryParams(page, activeFilters));
      setLeads(data.items || []);
      setPagination(data.pagination || { page: 1, totalPages: 1, total: 0 });
    } catch (err) {
      setError(extractApiError(err, 'Failed to load qualified leads'));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadLeads(1, filters);
  }, []);

  function handleSearchSubmit(e) {
    e.preventDefault();
    loadLeads(1, filters);
  }

  async function handleExport() {
    setExporting(true);
    setError('');
    try {
      const params = buildQueryParams(1, filters);
      delete params.page;
      delete params.limit;
      await exportLeadsCsv(params);
    } catch (err) {
      setError(extractApiError(err, 'Failed to export leads CSV'));
    } finally {
      setExporting(false);
    }
  }

  async function handleQuickStatusChange(leadId, nextStatus) {
    setError('');
    try {
      const updated = await updateLead(leadId, { crmStatus: nextStatus });
      setLeads((prev) =>
        prev.map((item) => (item.id === leadId ? { ...item, crmStatus: updated.crmStatus } : item))
      );
    } catch (err) {
      setError(extractApiError(err, 'Failed to update lead CRM status'));
    }
  }

  async function handleOpenDetail(leadId) {
    setError('');
    try {
      const fullLead = await getLead(leadId);
      setSelectedLead(fullLead);
    } catch (err) {
      setError(extractApiError(err, 'Failed to load lead details'));
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    setError('');
    try {
      await deleteLead(deleteTarget.id);
      setDeleteTarget(null);
      await loadLeads(pagination.page, filters);
    } catch (err) {
      setError(extractApiError(err, 'Failed to delete lead'));
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#0F172A] tracking-tight">
            Qualified Leads (CRM)
          </h1>
          <p className="text-sm text-[#64748B] mt-1">
            Search, filter, prioritize, update CRM stages, inspect website analysis, and export qualified leads.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => loadLeads(pagination.page, filters)}
            className="saas-btn-secondary py-2"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button
            type="button"
            disabled={exporting}
            onClick={handleExport}
            className="saas-btn-primary py-2"
          >
            <Download className="h-4 w-4" />
            {exporting ? 'Exporting...' : 'Export CSV'}
          </button>
        </div>
      </div>

      <form
        onSubmit={handleSearchSubmit}
        className="saas-card p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3"
      >
        <input
          type="text"
          value={filters.search}
          onChange={(e) => setFilters({ ...filters, search: e.target.value })}
          placeholder="Search business, notes, reason"
          className="lg:col-span-2 saas-input py-2"
        />
        <input
          type="text"
          value={filters.category}
          onChange={(e) => setFilters({ ...filters, category: e.target.value })}
          placeholder="Category"
          className="saas-input py-2"
        />
        <input
          type="text"
          value={filters.location}
          onChange={(e) => setFilters({ ...filters, location: e.target.value })}
          placeholder="Location / City"
          className="saas-input py-2"
        />
        <input
          type="number"
          min={0}
          max={100}
          value={filters.minScore}
          onChange={(e) => setFilters({ ...filters, minScore: e.target.value })}
          placeholder="Min Score (0-100)"
          className="saas-input py-2"
        />

        <select
          value={filters.priority}
          onChange={(e) => setFilters({ ...filters, priority: e.target.value })}
          className="saas-select py-2"
        >
          <option value="">All Priorities</option>
          <option value="HIGH">HIGH</option>
          <option value="MEDIUM">MEDIUM</option>
          <option value="LOW">LOW</option>
        </select>

        <select
          value={filters.websiteStatus}
          onChange={(e) => setFilters({ ...filters, websiteStatus: e.target.value })}
          className="saas-select py-2"
        >
          <option value="">All Website Statuses</option>
          <option value="NO_WEBSITE">NO_WEBSITE</option>
          <option value="ACCESSIBLE">ACCESSIBLE</option>
          <option value="NOT_ACCESSIBLE">NOT_ACCESSIBLE</option>
          <option value="ERROR">ERROR</option>
          <option value="TIMEOUT">TIMEOUT</option>
          <option value="INVALID_URL">INVALID_URL</option>
        </select>

        <select
          value={filters.qualificationStatus}
          onChange={(e) => setFilters({ ...filters, qualificationStatus: e.target.value })}
          className="saas-select py-2"
        >
          <option value="">All Qualification Statuses</option>
          <option value="QUALIFIED">QUALIFIED</option>
          <option value="NEEDS_REVIEW">NEEDS_REVIEW</option>
          <option value="NOT_QUALIFIED">NOT_QUALIFIED</option>
        </select>

        <select
          value={filters.crmStatus}
          onChange={(e) => setFilters({ ...filters, crmStatus: e.target.value })}
          className="saas-select py-2"
        >
          <option value="">All CRM Statuses</option>
          {CRM_STATUSES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>

        <div className="flex gap-2">
          <select
            value={`${filters.sortBy}:${filters.sortOrder}`}
            onChange={(e) => {
              const [sortBy, sortOrder] = e.target.value.split(':');
              setFilters({ ...filters, sortBy, sortOrder });
            }}
            className="saas-select py-2 flex-1"
          >
            <option value="leadScore:desc">Score (High → Low)</option>
            <option value="leadScore:asc">Score (Low → High)</option>
            <option value="createdAt:desc">Newest First</option>
            <option value="name:asc">Name (A → Z)</option>
          </select>
          <button type="submit" className="saas-btn-primary py-2 px-4 shrink-0">
            <Search className="h-4 w-4" />
            Apply
          </button>
        </div>
      </form>

      <ErrorBanner message={error} />

      {loading ? (
        <LoadingSkeleton rows={5} />
      ) : leads.length === 0 ? (
        <EmptyState
          icon={Users}
          title="No qualified leads found"
          description="Adjust your CRM filters or run a business discovery search to qualify new leads."
        />
      ) : (
        <div className="saas-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="saas-table-head">
                <tr>
                  <th className="px-5 py-3.5">Business Name</th>
                  <th className="px-5 py-3.5">Category / Location</th>
                  <th className="px-5 py-3.5">Website Status</th>
                  <th className="px-5 py-3.5">Opportunity</th>
                  <th className="px-5 py-3.5">Score</th>
                  <th className="px-5 py-3.5">Priority</th>
                  <th className="px-5 py-3.5">CRM Status</th>
                  <th className="px-5 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]/70">
                {leads.map((lead) => {
                  const score = Math.max(0, Math.min(100, Number(lead.leadScore) || 0));
                  return (
                    <tr key={lead.id} className="hover:bg-[#F8FAFC] transition-colors">
                      <td className="px-5 py-3.5">
                        <p className="font-semibold text-[#0F172A]">{lead.business?.name}</p>
                        <p className="text-xs text-[#64748B] mt-0.5">{lead.qualificationStatus}</p>
                      </td>
                      <td className="px-5 py-3.5 text-xs">
                        <p className="font-medium text-[#0F172A]">{lead.business?.category}</p>
                        <p className="text-[#64748B]">{lead.business?.city || '—'}</p>
                      </td>
                      <td className="px-5 py-3.5">
                        <StatusBadge
                          status={lead.business?.websiteAnalysis?.websiteStatus || 'UNKNOWN'}
                        />
                      </td>
                      <td className="px-5 py-3.5 text-xs text-[#64748B] max-w-xs truncate">
                        {lead.opportunities?.[0]?.title || lead.qualificationReason}
                      </td>
                      <td className="px-5 py-3.5">
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-[#0F172A] tabular-nums w-7">
                            {score}
                          </span>
                          <div className="h-1.5 w-14 rounded-full bg-slate-100 overflow-hidden">
                            <div
                              className={`h-full rounded-full ${
                                score >= 75
                                  ? 'bg-[#16A34A]'
                                  : score >= 40
                                    ? 'bg-[#2563EB]'
                                    : 'bg-[#F59E0B]'
                              }`}
                              style={{ width: `${score}%` }}
                            />
                          </div>
                        </div>
                      </td>
                      <td className="px-5 py-3.5">
                        <StatusBadge status={lead.priority} />
                      </td>
                      <td className="px-5 py-3.5">
                        <select
                          value={lead.crmStatus}
                          onChange={(e) => handleQuickStatusChange(lead.id, e.target.value)}
                          className="rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#0F172A] focus:border-[#2563EB] focus:outline-none"
                        >
                          {CRM_STATUSES.map((s) => (
                            <option key={s} value={s}>
                              {s}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="px-5 py-3.5 text-right whitespace-nowrap space-x-2">
                        <button
                          type="button"
                          onClick={() => handleOpenDetail(lead.id)}
                          className="inline-flex items-center gap-1 rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#2563EB] hover:bg-[#EFF6FF] hover:border-blue-200 transition-colors"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          View
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(lead)}
                          className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-[#DC2626] hover:bg-red-50 transition-colors"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Delete
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <Pagination
            page={pagination.page}
            totalPages={pagination.totalPages}
            total={pagination.total}
            label="leads"
            onPageChange={(nextPage) => loadLeads(nextPage, filters)}
          />
        </div>
      )}

      <LeadDetailModal
        lead={selectedLead}
        onClose={() => setSelectedLead(null)}
        onUpdated={(updated) => {
          setSelectedLead(updated);
          loadLeads(pagination.page, filters);
        }}
      />

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete Lead"
        message={`Are you sure you want to delete "${deleteTarget?.business?.name || 'this lead'}" from your CRM? This action cannot be undone.`}
        confirmLabel="Delete Lead"
        confirming={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
}
