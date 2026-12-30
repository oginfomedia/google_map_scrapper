import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Building2,
  Users,
  CheckCircle2,
  Flame,
  Globe,
  AlertTriangle,
  Sparkles,
  Mail,
  CalendarClock,
  RefreshCw,
  Activity,
  ArrowUpRight,
  Cpu,
} from 'lucide-react';
import {
  getLeadsAnalytics,
  getOverviewAnalytics,
  getWebsitesAnalytics,
} from '../api/analyticsApi';
import { extractApiError } from '../api/client';
import { useAuth } from '../context/AuthContext';
import StatCard from '../components/StatCard';
import StatusBadge from '../components/StatusBadge';
import AnalyticsCharts from '../components/AnalyticsCharts';
import QuickActivitySection from '../components/QuickActivitySection';
import { EmptyState, ErrorBanner, LoadingSkeleton } from '../components/UiStates';

function Panel({ title, subtitle, linkTo, linkLabel, icon: Icon, children }) {
  return (
    <div className="saas-card p-5 flex flex-col">
      <div className="flex items-start justify-between gap-3 mb-4">
        <div className="flex items-center gap-2.5 min-w-0">
          {Icon && (
            <div className="h-8 w-8 rounded-lg bg-[#EFF6FF] text-[#2563EB] flex items-center justify-center shrink-0">
              <Icon className="h-4 w-4" />
            </div>
          )}
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-[#0F172A] truncate">{title}</h3>
            {subtitle && <p className="text-[11px] text-[#64748B] truncate">{subtitle}</p>}
          </div>
        </div>
        {linkTo && (
          <Link
            to={linkTo}
            className="inline-flex items-center gap-1 text-xs font-semibold text-[#2563EB] hover:text-[#1D4ED8] shrink-0"
          >
            {linkLabel || 'View all'}
            <ArrowUpRight className="h-3.5 w-3.5" />
          </Link>
        )}
      </div>
      <div className="flex-1">{children}</div>
    </div>
  );
}

export default function DashboardPage() {
  const { user, loading: authLoading } = useAuth();
  const [overview, setOverview] = useState(null);
  const [leadsChart, setLeadsChart] = useState(null);
  const [websitesChart, setWebsitesChart] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  async function loadDashboard() {
    if (authLoading || !user) return;
    setLoading(true);
    setError('');
    try {
      const [ov, leads, websites] = await Promise.all([
        getOverviewAnalytics(),
        getLeadsAnalytics(),
        getWebsitesAnalytics(),
      ]);
      setOverview(ov);
      setLeadsChart(leads);
      setWebsitesChart(websites);
    } catch (err) {
      setError(extractApiError(err, 'Failed to load dashboard analytics'));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (authLoading || !user) return;
    loadDashboard();
  }, [authLoading, user?.id]);

  const kpis = overview?.kpis || {};
  const activeAgentCount = (overview?.recentWorkflowExecutions || []).filter(
    (wf) => wf.status === 'RUNNING' || wf.status === 'QUEUED'
  ).length;
  const topOpportunities = websitesChart?.topOpportunities || [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#0F172A] tracking-tight">
            Lead Management Dashboard
          </h1>
          <p className="text-sm text-[#64748B] mt-1">
            Live database metrics across Google Maps discovery, AI website analysis, and CRM qualification.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <Link to="/find-leads" className="saas-btn-primary">
            <Sparkles className="h-4 w-4" />
            Find New Leads
          </Link>
          <button
            type="button"
            onClick={loadDashboard}
            disabled={loading}
            className="saas-btn-secondary"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      <ErrorBanner message={error} />

      {loading && !overview ? (
        <LoadingSkeleton rows={6} />
      ) : (
        <>
          {/* Primary 4 Hero SaaS Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <StatCard
              label="Total Leads"
              value={kpis.totalLeads}
              icon={Users}
              tone="brand"
              helper={`${kpis.totalBusinessesDiscovered ?? 0} businesses discovered`}
            />
            <StatCard
              label="High Quality Leads"
              value={kpis.qualifiedLeads}
              icon={CheckCircle2}
              tone="emerald"
              helper={`${kpis.highPriorityLeads ?? 0} high priority`}
            />
            <StatCard
              label="Active Agents"
              value={activeAgentCount}
              icon={Cpu}
              tone="brand"
              helper={`${overview?.recentWorkflowExecutions?.length ?? 0} recent stage runs`}
            />
            <StatCard
              label="Emails Generated"
              value={kpis.emailDrafts}
              icon={Mail}
              tone="slate"
              helper={`${kpis.pendingFollowUps ?? 0} pending follow-ups`}
            />
          </div>

          {/* Secondary Operational Metrics */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
            <StatCard
              label="Businesses Discovered"
              value={kpis.totalBusinessesDiscovered}
              icon={Building2}
              tone="brand"
            />
            <StatCard
              label="High Priority Leads"
              value={kpis.highPriorityLeads}
              icon={Flame}
              tone="rose"
            />
            <StatCard
              label="Without Websites"
              value={kpis.businessesWithoutWebsites}
              icon={Globe}
              tone="amber"
            />
            <StatCard
              label="Websites With Errors"
              value={kpis.websitesWithErrors}
              icon={AlertTriangle}
              tone="rose"
            />
            <StatCard
              label="Opportunities"
              value={kpis.improvementOpportunities}
              icon={Sparkles}
              tone="emerald"
            />
          </div>

          {/* AI Insights Banner */}
          <div className="saas-card p-5 bg-gradient-to-r from-[#EFF6FF]/70 via-white to-white">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <div className="flex items-center gap-2.5">
                <div className="h-9 w-9 rounded-xl bg-[#2563EB] text-white flex items-center justify-center">
                  <Sparkles className="h-4 w-4" />
                </div>
                <div>
                  <h2 className="text-sm font-bold text-[#0F172A]">AI Pipeline Insights</h2>
                  <p className="text-xs text-[#64748B]">
                    Real-time opportunity signals extracted from your discovered businesses
                  </p>
                </div>
              </div>
              <Link
                to="/analytics"
                className="text-xs font-semibold text-[#2563EB] hover:text-[#1D4ED8]"
              >
                Explore full analytics →
              </Link>
            </div>

            {kpis.totalBusinessesDiscovered > 0 || topOpportunities.length > 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5 text-xs">
                <div className="rounded-xl border border-[#E2E8F0] bg-white p-3.5">
                  <p className="font-semibold text-[#0F172A]">No-Website &amp; Error Leads</p>
                  <p className="text-[#64748B] mt-1 leading-relaxed">
                    <span className="font-bold text-[#2563EB]">
                      {(kpis.businessesWithoutWebsites ?? 0) + (kpis.websitesWithErrors ?? 0)}
                    </span>{' '}
                    discovered businesses currently have no website or technical website errors.
                  </p>
                </div>
                <div className="rounded-xl border border-[#E2E8F0] bg-white p-3.5">
                  <p className="font-semibold text-[#0F172A]">Improvement Opportunities</p>
                  <p className="text-[#64748B] mt-1 leading-relaxed">
                    <span className="font-bold text-[#16A34A]">
                      {kpis.improvementOpportunities ?? 0}
                    </span>{' '}
                    actionable website and digital feature gaps identified across records.
                  </p>
                </div>
                <div className="rounded-xl border border-[#E2E8F0] bg-white p-3.5">
                  <p className="font-semibold text-[#0F172A]">Top Opportunity Signal</p>
                  <p className="text-[#64748B] mt-1 leading-relaxed">
                    {topOpportunities.length > 0 ? (
                      <>
                        <span className="font-bold text-[#0F172A]">{topOpportunities[0].name}</span>{' '}
                        ({topOpportunities[0].count} occurrences)
                      </>
                    ) : (
                      'Run website analysis on discovered businesses to surface top gaps.'
                    )}
                  </p>
                </div>
              </div>
            ) : (
              <EmptyState
                icon={Sparkles}
                title="No AI insights yet"
                description="Start a business discovery search from Find Leads to populate real AI insights."
              />
            )}
          </div>

          <AnalyticsCharts leadsData={leadsChart} websitesData={websitesChart} />

          {/* Recent Business Leads Table */}
          <div className="saas-card overflow-hidden">
            <div className="px-5 py-4 border-b border-[#E2E8F0] flex items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-[#0F172A]">Recent Business Leads</h2>
                <p className="text-xs text-[#64748B]">
                  Latest AI-qualified leads synced to your CRM
                </p>
              </div>
              <Link
                to="/leads"
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#2563EB] hover:text-[#1D4ED8]"
              >
                Open CRM Table
                <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
            </div>

            {overview?.recentQualifiedLeads?.length ? (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="saas-table-head">
                    <tr>
                      <th className="px-5 py-3">Business</th>
                      <th className="px-5 py-3">Category / City</th>
                      <th className="px-5 py-3">Score</th>
                      <th className="px-5 py-3">Priority</th>
                      <th className="px-5 py-3">CRM Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8F0]/70">
                    {overview.recentQualifiedLeads.map((lead) => (
                      <tr key={lead.id} className="hover:bg-[#F8FAFC] transition-colors">
                        <td className="px-5 py-3.5 font-semibold text-[#0F172A]">
                          {lead.business?.name}
                        </td>
                        <td className="px-5 py-3.5 text-xs text-[#64748B]">
                          {lead.business?.category} • {lead.business?.city || '—'}
                        </td>
                        <td className="px-5 py-3.5">
                          <span className="inline-flex items-center font-bold text-[#2563EB] tabular-nums">
                            {lead.leadScore}/100
                          </span>
                        </td>
                        <td className="px-5 py-3.5">
                          <StatusBadge status={lead.priority} />
                        </td>
                        <td className="px-5 py-3.5">
                          <StatusBadge status={lead.crmStatus} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="p-6">
                <EmptyState
                  icon={Users}
                  title="No qualified leads recorded yet"
                  description="Once businesses finish analysis and qualification, top leads will appear here."
                />
              </div>
            )}
          </div>

          <QuickActivitySection refreshTrigger={overview} />

          {/* Recent Activity & Pipeline Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <Panel
              title="Recent Businesses"
              subtitle="Latest records entering the pipeline"
              linkTo="/businesses"
              icon={Building2}
            >
              {overview?.recentBusinesses?.length ? (
                <div className="divide-y divide-[#E2E8F0]/70 text-sm">
                  {overview.recentBusinesses.map((biz) => (
                    <div key={biz.id} className="py-2.5 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-medium text-[#0F172A] truncate">{biz.name}</p>
                        <p className="text-xs text-[#64748B] truncate">
                          {biz.category} • {biz.city || '—'}
                        </p>
                      </div>
                      <StatusBadge status={biz.processingStatus} />
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-[#64748B] py-4">No businesses discovered yet.</p>
              )}
            </Panel>

            <Panel
              title="Recent Search Jobs"
              subtitle="Google Maps discovery runs"
              linkTo="/search-history"
              icon={Activity}
            >
              {overview?.recentSearchJobs?.length ? (
                <div className="divide-y divide-[#E2E8F0]/70 text-sm">
                  {overview.recentSearchJobs.map((job) => (
                    <div key={job.id} className="py-2.5 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-medium text-[#0F172A] truncate">
                          {job.category} in {job.location}
                        </p>
                        <p className="text-xs text-[#64748B]">
                          Discovered: {job.discoveredCount} • Qualified: {job.qualifiedCount}
                        </p>
                      </div>
                      <StatusBadge status={job.status} />
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-[#64748B] py-4">No search jobs started yet.</p>
              )}
            </Panel>

            <Panel
              title="Agent Execution Status"
              subtitle="Recent activity across pipeline stages"
              linkTo="/businesses"
              linkLabel="Inspect stages"
              icon={Cpu}
            >
              {overview?.recentWorkflowExecutions?.length ? (
                <div className="divide-y divide-[#E2E8F0]/70 text-sm">
                  {overview.recentWorkflowExecutions.map((wf) => (
                    <div key={wf.id} className="py-2.5 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-[#0F172A]">{wf.stage}</p>
                        <p className="text-[11px] text-[#64748B] truncate">
                          {new Date(wf.createdAt).toLocaleString()}
                          {wf.errorMessage ? ` • ${wf.errorMessage}` : ''}
                        </p>
                      </div>
                      <StatusBadge status={wf.status} />
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-[#64748B] py-4">No agent workflow logs yet.</p>
              )}
            </Panel>

            <Panel
              title="Recent Email Drafts & Follow-ups"
              subtitle="Outreach and scheduled reminders"
              linkTo="/outreach"
              icon={Mail}
            >
              <div className="space-y-4">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B] mb-1.5">
                    Outreach Drafts
                  </p>
                  {overview?.recentEmailDrafts?.length ? (
                    <div className="divide-y divide-[#E2E8F0]/70 text-sm">
                      {overview.recentEmailDrafts.slice(0, 3).map((draft) => (
                        <div key={draft.id} className="py-2 flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <p className="font-medium text-[#0F172A] truncate">{draft.subject}</p>
                            <p className="text-xs text-[#64748B] truncate">
                              {draft.lead?.business?.name || 'Lead'}
                            </p>
                          </div>
                          <StatusBadge status={draft.status} />
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-[#64748B] py-2">No outreach drafts created yet.</p>
                  )}
                </div>

                <div className="pt-2 border-t border-[#E2E8F0]">
                  <div className="flex items-center justify-between mb-1.5">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B] flex items-center gap-1">
                      <CalendarClock className="h-3.5 w-3.5 text-[#F59E0B]" />
                      Pending Follow-ups
                    </p>
                    <Link
                      to="/follow-ups"
                      className="text-[11px] font-semibold text-[#2563EB] hover:underline"
                    >
                      Manage
                    </Link>
                  </div>
                  {overview?.pendingFollowUpsList?.length ? (
                    <div className="divide-y divide-[#E2E8F0]/70 text-sm">
                      {overview.pendingFollowUpsList.slice(0, 3).map((fu) => (
                        <div key={fu.id} className="py-2 flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <p className="font-medium text-[#0F172A] truncate">
                              {fu.lead?.business?.name || 'Lead'}
                            </p>
                            <p className="text-xs text-[#64748B] truncate">
                              Due: {new Date(fu.dueAt).toLocaleString()} • {fu.notes}
                            </p>
                          </div>
                          <StatusBadge status={fu.status} />
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-[#64748B] py-2">No pending follow-ups scheduled.</p>
                  )}
                </div>
              </div>
            </Panel>
          </div>
        </>
      )}
    </div>
  );
}
