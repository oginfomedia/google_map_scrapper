import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Search,
  AlertCircle,
  ExternalLink,
  X,
  Building2,
  Cpu,
  Eye,
} from 'lucide-react';
import { getBusiness, listBusinesses } from '../api/businessesApi';
import { extractApiError } from '../api/client';
import StatusBadge from '../components/StatusBadge';
import { EmptyState, ErrorBanner, LoadingSkeleton, Pagination } from '../components/UiStates';

const STAGE_PROGRESS = {
  DISCOVERED: 25,
  COLLECTED: 50,
  ANALYZED: 75,
  QUALIFIED: 100,
  FAILED: 100,
};

function StageProgressBar({ status }) {
  const pct = STAGE_PROGRESS[status] ?? 20;
  const isFailed = status === 'FAILED';
  const isDone = status === 'QUALIFIED';

  return (
    <div className="min-w-[130px] space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <StatusBadge status={status} />
        <span
          className={`text-[11px] font-semibold tabular-nums ${
            isFailed ? 'text-[#DC2626]' : isDone ? 'text-[#16A34A]' : 'text-[#2563EB]'
          }`}
        >
          {isFailed ? 'Halted' : `${pct}%`}
        </span>
      </div>
      <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
        <div
          className={`h-full rounded-full transition-all duration-300 ${
            isFailed ? 'bg-[#DC2626]' : isDone ? 'bg-[#16A34A]' : 'bg-[#2563EB]'
          }`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

export default function BusinessesPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialJobId = searchParams.get('searchJobId') || '';

  const [businesses, setBusinesses] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, totalPages: 1, total: 0 });
  const [filters, setFilters] = useState({
    search: '',
    category: '',
    city: '',
    hasWebsite: '',
    processingStatus: '',
    searchJobId: initialJobId,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedBusiness, setSelectedBusiness] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);

  async function loadBusinesses(page = 1, currentFilters = filters) {
    setLoading(true);
    setError('');
    try {
      const params = { page, limit: 25 };
      if (currentFilters.search) params.search = currentFilters.search;
      if (currentFilters.category) params.category = currentFilters.category;
      if (currentFilters.city) params.city = currentFilters.city;
      if (currentFilters.hasWebsite) params.hasWebsite = currentFilters.hasWebsite;
      if (currentFilters.processingStatus) params.processingStatus = currentFilters.processingStatus;
      if (currentFilters.searchJobId) params.searchJobId = currentFilters.searchJobId;

      const data = await listBusinesses(params);
      setBusinesses(data.items || []);
      setPagination(data.pagination || { page: 1, totalPages: 1, total: 0 });
    } catch (err) {
      setError(extractApiError(err, 'Failed to load businesses'));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadBusinesses(1, filters);
  }, []);

  function handleFilterSubmit(e) {
    e.preventDefault();
    loadBusinesses(1, filters);
  }

  function clearJobFilter() {
    const next = { ...filters, searchJobId: '' };
    setFilters(next);
    setSearchParams({});
    loadBusinesses(1, next);
  }

  async function openDetails(id) {
    setDetailLoading(true);
    setError('');
    try {
      const detail = await getBusiness(id);
      setSelectedBusiness(detail);
    } catch (err) {
      setError(extractApiError(err, 'Failed to load business details'));
    } finally {
      setDetailLoading(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#0F172A] tracking-tight">
            All Businesses &amp; Agent Pipeline
          </h1>
          <p className="text-sm text-[#64748B] mt-1">
            Monitor Google Maps business records, stage progress across AI agents, and execution errors.
          </p>
        </div>

        {filters.searchJobId && (
          <button
            type="button"
            onClick={clearJobFilter}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#EFF6FF] border border-blue-200 px-3.5 py-1.5 text-xs font-semibold text-[#2563EB] hover:bg-blue-100/70 transition-colors"
          >
            Search Job Filter: {filters.searchJobId}
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {/* Filter Bar with Stages Filter Dropdown */}
      <form
        onSubmit={handleFilterSubmit}
        className="saas-card p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3"
      >
        <input
          type="text"
          value={filters.search}
          onChange={(e) => setFilters({ ...filters, search: e.target.value })}
          placeholder="Search name, address, city"
          className="lg:col-span-2 saas-input py-2"
        />
        <input
          type="text"
          value={filters.category}
          onChange={(e) => setFilters({ ...filters, category: e.target.value })}
          placeholder="Category"
          className="saas-input py-2"
        />
        <select
          value={filters.hasWebsite}
          onChange={(e) => setFilters({ ...filters, hasWebsite: e.target.value })}
          className="saas-select py-2"
        >
          <option value="">All Websites</option>
          <option value="true">Has Website</option>
          <option value="false">No Website</option>
        </select>
        <select
          value={filters.processingStatus}
          onChange={(e) => setFilters({ ...filters, processingStatus: e.target.value })}
          className="saas-select py-2 font-medium"
          aria-label="Filter by agent stage"
        >
          <option value="">All Stages</option>
          <option value="DISCOVERED">DISCOVERED (25%)</option>
          <option value="COLLECTED">COLLECTED (50%)</option>
          <option value="ANALYZED">ANALYZED (75%)</option>
          <option value="QUALIFIED">QUALIFIED (100%)</option>
          <option value="FAILED">FAILED</option>
        </select>
        <button type="submit" className="saas-btn-primary py-2">
          <Search className="h-4 w-4" />
          Filter
        </button>
      </form>

      <ErrorBanner message={error} />

      {loading ? (
        <LoadingSkeleton rows={6} />
      ) : businesses.length === 0 ? (
        <EmptyState
          icon={Building2}
          title="No businesses match the current filters"
          description="Adjust your stage or website filters, or launch a new discovery job in Find Leads."
        />
      ) : (
        <div className="saas-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="saas-table-head">
                <tr>
                  <th className="px-5 py-3.5">Business</th>
                  <th className="px-5 py-3.5">Category / City</th>
                  <th className="px-5 py-3.5">Phone</th>
                  <th className="px-5 py-3.5">Website</th>
                  <th className="px-5 py-3.5">Data Status</th>
                  <th className="px-5 py-3.5">Agent Stage Progress</th>
                  <th className="px-5 py-3.5 text-right">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]/70">
                {businesses.map((biz) => (
                  <tr key={biz.id} className="hover:bg-[#F8FAFC] transition-colors">
                    <td className="px-5 py-3.5">
                      <p className="font-semibold text-[#0F172A]">{biz.name}</p>
                      <p className="text-xs text-[#64748B] max-w-xs truncate mt-0.5">
                        {biz.address || 'Address unavailable'}
                      </p>
                    </td>
                    <td className="px-5 py-3.5 text-xs">
                      <p className="font-medium text-[#0F172A]">{biz.category}</p>
                      <p className="text-[#64748B]">{biz.city || '—'}</p>
                    </td>
                    <td className="px-5 py-3.5 text-xs text-[#0F172A] whitespace-nowrap">
                      {biz.phone || '—'}
                    </td>
                    <td className="px-5 py-3.5 text-xs">
                      {biz.websiteUrl ? (
                        <a
                          href={biz.websiteUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-[#2563EB] font-medium hover:text-[#1D4ED8] hover:underline max-w-[180px] truncate"
                        >
                          {biz.websiteUrl}
                          <ExternalLink className="h-3 w-3 shrink-0" />
                        </a>
                      ) : (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-700 border border-amber-200">
                          No Website
                        </span>
                      )}
                    </td>
                    <td className="px-5 py-3.5">
                      <StatusBadge status={biz.dataStatus} />
                    </td>
                    <td className="px-5 py-3.5">
                      <StageProgressBar status={biz.processingStatus} />
                      {biz.processingStatus === 'FAILED' && biz.lastError && (
                        <p
                          className="text-[11px] text-[#DC2626] mt-1.5 max-w-[240px] truncate font-medium"
                          title={biz.lastError}
                        >
                          {biz.lastError}
                        </p>
                      )}
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <button
                        type="button"
                        onClick={() => openDetails(biz.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#E2E8F0] bg-white hover:bg-[#EFF6FF] hover:border-blue-200 hover:text-[#2563EB] px-2.5 py-1.5 text-xs font-semibold text-[#0F172A] transition-colors"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        Inspect
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <Pagination
            page={pagination.page}
            totalPages={pagination.totalPages}
            total={pagination.total}
            label="businesses"
            onPageChange={(nextPage) => loadBusinesses(nextPage, filters)}
          />
        </div>
      )}

      {(detailLoading || selectedBusiness) && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex justify-end">
          <div className="bg-white border-l border-[#E2E8F0] shadow-2xl max-w-2xl w-full h-full overflow-y-auto flex flex-col">
            <div className="sticky top-0 z-10 bg-white/95 backdrop-blur border-b border-[#E2E8F0] px-6 py-4 flex items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-[#0F172A]">
                  {selectedBusiness?.name || 'Loading business...'}
                </h2>
                {selectedBusiness && (
                  <p className="text-xs text-[#64748B] mt-0.5">
                    Place ID: {selectedBusiness.googlePlaceId}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setSelectedBusiness(null)}
                className="p-2 rounded-xl text-[#64748B] hover:bg-slate-100 hover:text-[#0F172A]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {selectedBusiness && (
              <div className="p-6 space-y-5 text-sm">
                <StageProgressBar status={selectedBusiness.processingStatus} />

                {selectedBusiness.lastError && (
                  <div className="rounded-xl border border-red-200 bg-red-50 p-3.5 flex items-start gap-2.5 text-xs text-[#DC2626]">
                    <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-[#DC2626]" />
                    <div>
                      <p className="font-semibold">Latest Stage Error</p>
                      <p className="mt-0.5 leading-relaxed">{selectedBusiness.lastError}</p>
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-3.5 bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl p-4">
                  <div>
                    <p className="text-xs text-[#64748B]">Rating</p>
                    <p className="font-semibold text-[#0F172A] mt-0.5">
                      {selectedBusiness.rating ?? '—'} ({selectedBusiness.reviewCount ?? 0} reviews)
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-[#64748B]">Missing Fields</p>
                    <p className="font-semibold text-[#0F172A] mt-0.5">
                      {selectedBusiness.missingFields?.length
                        ? selectedBusiness.missingFields.join(', ')
                        : 'None'}
                    </p>
                  </div>
                </div>

                {selectedBusiness.workflowExecutions?.length > 0 && (
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-[#64748B] mb-2.5 flex items-center gap-1.5">
                      <Cpu className="h-3.5 w-3.5 text-[#2563EB]" />
                      Agent Execution History
                    </p>
                    <div className="space-y-2">
                      {selectedBusiness.workflowExecutions.map((wf) => (
                        <div
                          key={wf.id}
                          className="rounded-xl border border-[#E2E8F0] p-3 text-xs flex items-start justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <p className="font-semibold text-[#0F172A]">{wf.stage}</p>
                            {wf.createdAt && (
                              <p className="text-[11px] text-[#64748B] mt-0.5">
                                {new Date(wf.createdAt).toLocaleString()}
                              </p>
                            )}
                            {wf.errorMessage && (
                              <p className="text-[#DC2626] mt-1 break-words font-medium">
                                {wf.errorMessage}
                              </p>
                            )}
                          </div>
                          <StatusBadge status={wf.status} />
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-[#64748B] mb-1.5">
                    Verified Data
                  </p>
                  <pre className="rounded-xl bg-[#0F172A] text-slate-100 p-3.5 text-xs overflow-x-auto">
                    {JSON.stringify(selectedBusiness.verifiedData, null, 2)}
                  </pre>
                </div>

                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-[#64748B] mb-1.5">
                    Unverified Data
                  </p>
                  <pre className="rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] text-[#334155] p-3.5 text-xs overflow-x-auto">
                    {JSON.stringify(selectedBusiness.unverifiedData, null, 2)}
                  </pre>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
