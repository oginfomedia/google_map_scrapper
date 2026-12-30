import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { RefreshCw, RotateCcw, History, ArrowRight } from 'lucide-react';
import { listSearchJobs, retrySearchJob } from '../api/searchJobsApi';
import { extractApiError } from '../api/client';
import StatusBadge from '../components/StatusBadge';
import { EmptyState, ErrorBanner, LoadingSkeleton, Pagination } from '../components/UiStates';

export default function SearchHistoryPage() {
  const [jobs, setJobs] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, totalPages: 1, total: 0 });
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [retryingId, setRetryingId] = useState('');

  async function loadJobs(page = 1, status = statusFilter) {
    setLoading(true);
    setError('');
    try {
      const data = await listSearchJobs({
        page,
        limit: 15,
        ...(status ? { status } : {}),
      });
      setJobs(data.items || []);
      setPagination(data.pagination || { page: 1, totalPages: 1, total: 0 });
    } catch (err) {
      setError(extractApiError(err, 'Failed to load search history'));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadJobs(1, statusFilter);
  }, [statusFilter]);

  async function handleRetry(jobId) {
    setRetryingId(jobId);
    setError('');
    try {
      await retrySearchJob(jobId);
      await loadJobs(pagination.page, statusFilter);
    } catch (err) {
      setError(extractApiError(err, 'Failed to retry search job'));
    } finally {
      setRetryingId('');
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#0F172A] tracking-tight">Search History</h1>
          <p className="text-sm text-[#64748B] mt-1">
            Monitor past Google Maps search jobs, progress counts, and stage errors.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="saas-select w-auto py-2"
          >
            <option value="">All Statuses</option>
            <option value="PENDING">PENDING</option>
            <option value="DISCOVERING">DISCOVERING</option>
            <option value="PROCESSING">PROCESSING</option>
            <option value="COMPLETED">COMPLETED</option>
            <option value="PARTIAL">PARTIAL</option>
            <option value="FAILED">FAILED</option>
          </select>

          <button
            type="button"
            onClick={() => loadJobs(pagination.page, statusFilter)}
            className="saas-btn-secondary py-2"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      <ErrorBanner message={error} />

      {loading ? (
        <LoadingSkeleton rows={5} />
      ) : jobs.length === 0 ? (
        <EmptyState
          icon={History}
          title="No search jobs found"
          description="Start a new Google Maps lead search from Find Leads to track discovery runs here."
          action={
            <Link to="/find-leads" className="saas-btn-primary">
              Start Lead Search
            </Link>
          }
        />
      ) : (
        <div className="saas-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="saas-table-head">
                <tr>
                  <th className="px-5 py-3.5">Search Criteria</th>
                  <th className="px-5 py-3.5">Date</th>
                  <th className="px-5 py-3.5">Discovered</th>
                  <th className="px-5 py-3.5">Failed</th>
                  <th className="px-5 py-3.5">Status</th>
                  <th className="px-5 py-3.5">Error Info</th>
                  <th className="px-5 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]/70">
                {jobs.map((job) => (
                  <tr key={job.id} className="hover:bg-[#F8FAFC] transition-colors">
                    <td className="px-5 py-3.5">
                      <p className="font-semibold text-[#0F172A]">
                        {job.category} — {job.location}
                      </p>
                      <p className="text-xs text-[#64748B]">Max businesses: {job.maxBusinesses}</p>
                    </td>
                    <td className="px-5 py-3.5 text-xs text-[#64748B] whitespace-nowrap">
                      {new Date(job.createdAt).toLocaleString()}
                    </td>
                    <td className="px-5 py-3.5 font-semibold text-[#0F172A] tabular-nums">
                      {job.discoveredCount}
                    </td>
                    <td className="px-5 py-3.5 text-[#DC2626] font-semibold tabular-nums">
                      {job.failedCount}
                    </td>
                    <td className="px-5 py-3.5">
                      <StatusBadge status={job.status} />
                    </td>
                    <td
                      className="px-5 py-3.5 text-xs text-[#64748B] max-w-xs truncate"
                      title={job.errorMessage || ''}
                    >
                      {job.errorMessage ? (
                        <span className="text-[#DC2626] font-medium">{job.errorMessage}</span>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="px-5 py-3.5 text-right whitespace-nowrap space-x-2">
                      <Link
                        to={`/businesses?searchJobId=${job.id}`}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#E2E8F0] bg-white hover:bg-[#EFF6FF] hover:border-blue-200 px-2.5 py-1.5 text-xs font-semibold text-[#2563EB] transition-colors"
                      >
                        Businesses
                        <ArrowRight className="h-3 w-3" />
                      </Link>
                      {(job.status === 'FAILED' || job.status === 'PARTIAL') && (
                        <button
                          type="button"
                          disabled={retryingId === job.id}
                          onClick={() => handleRetry(job.id)}
                          className="inline-flex items-center gap-1 rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#0F172A] hover:bg-slate-50 disabled:opacity-50"
                        >
                          <RotateCcw className="h-3 w-3" />
                          {retryingId === job.id ? 'Retrying...' : 'Retry'}
                        </button>
                      )}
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
            label="jobs"
            onPageChange={(nextPage) => loadJobs(nextPage, statusFilter)}
          />
        </div>
      )}
    </div>
  );
}
