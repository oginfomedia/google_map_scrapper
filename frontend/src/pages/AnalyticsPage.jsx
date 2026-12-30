import { useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { getLeadsAnalytics, getWebsitesAnalytics } from '../api/analyticsApi';
import { extractApiError } from '../api/client';
import AnalyticsCharts from '../components/AnalyticsCharts';
import { ErrorBanner, LoadingSkeleton } from '../components/UiStates';

export default function AnalyticsPage() {
  const [leadsData, setLeadsData] = useState(null);
  const [websitesData, setWebsitesData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  async function loadAnalytics() {
    setLoading(true);
    setError('');
    try {
      const [leads, websites] = await Promise.all([
        getLeadsAnalytics(),
        getWebsitesAnalytics(),
      ]);
      setLeadsData(leads);
      setWebsitesData(websites);
    } catch (err) {
      setError(extractApiError(err, 'Failed to load analytics'));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAnalytics();
  }, []);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#0F172A] tracking-tight">Analytics</h1>
          <p className="text-sm text-[#64748B] mt-1">
            Lead qualification performance, category/location distribution, and website health insights.
          </p>
        </div>

        <button
          type="button"
          onClick={loadAnalytics}
          disabled={loading}
          className="saas-btn-secondary py-2"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      <ErrorBanner message={error} />

      {loading && !leadsData ? (
        <LoadingSkeleton rows={6} />
      ) : (
        <>
          <AnalyticsCharts leadsData={leadsData} websitesData={websitesData} />

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            <div className="saas-card p-5">
              <h3 className="text-sm font-bold text-[#0F172A] mb-3.5 pb-2 border-b border-[#E2E8F0]">
                SSL Certificate Status
              </h3>
              <div className="space-y-2.5 text-sm">
                {(websitesData?.sslBreakdown || []).map((item) => (
                  <div key={item.name} className="flex justify-between text-[#64748B]">
                    <span>{item.name}</span>
                    <span className="font-bold text-[#0F172A] tabular-nums">{item.count}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="saas-card p-5">
              <h3 className="text-sm font-bold text-[#0F172A] mb-3.5 pb-2 border-b border-[#E2E8F0]">
                Mobile Responsiveness
              </h3>
              <div className="space-y-2.5 text-sm">
                {(websitesData?.mobileFriendlyBreakdown || []).map((item) => (
                  <div key={item.name} className="flex justify-between text-[#64748B]">
                    <span>{item.name}</span>
                    <span className="font-bold text-[#0F172A] tabular-nums">{item.count}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="saas-card p-5">
              <h3 className="text-sm font-bold text-[#0F172A] mb-3.5 pb-2 border-b border-[#E2E8F0]">
                Top Opportunities
              </h3>
              {websitesData?.topOpportunities?.length ? (
                <div className="space-y-2.5 text-sm">
                  {websitesData.topOpportunities.slice(0, 5).map((item) => (
                    <div key={item.name} className="flex justify-between gap-2 text-[#64748B]">
                      <span className="truncate">{item.name}</span>
                      <span className="font-bold text-[#2563EB] shrink-0 tabular-nums">
                        {item.count}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-[#64748B]">No opportunities detected yet.</p>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
