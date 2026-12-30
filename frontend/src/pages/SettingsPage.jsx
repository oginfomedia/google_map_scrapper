import { useEffect, useState } from 'react';
import {
  Cpu,
  MapPin,
  Mail,
  Database,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';
import { getIntegrationsStatus } from '../api/settingsApi';
import { disconnectGmail, getGmailAuthUrl } from '../api/outreachApi';
import { extractApiError } from '../api/client';
import { ErrorBanner, LoadingSkeleton } from '../components/UiStates';

function IntegrationCard({ icon: Icon, title, description, ok, statusText, meta, action }) {
  return (
    <div className="saas-card-interactive p-5 flex items-start justify-between gap-4">
      <div className="flex items-start gap-3.5">
        <div
          className={`h-11 w-11 rounded-xl border flex items-center justify-center shrink-0 ${
            ok
              ? 'bg-green-50 border-green-100 text-[#16A34A]'
              : 'bg-amber-50 border-amber-100 text-[#F59E0B]'
          }`}
        >
          <Icon className="h-5 w-5" />
        </div>
        <div>
          <h3 className="text-sm font-bold text-[#0F172A]">{title}</h3>
          <p className="text-xs text-[#64748B] mt-0.5 leading-relaxed">{description}</p>
          {meta && <p className="text-xs text-[#334155] mt-2 font-medium">{meta}</p>}
          {action && <div className="mt-3">{action}</div>}
        </div>
      </div>

      <span
        className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold border shrink-0 ${
          ok
            ? 'bg-green-50 border-green-200 text-[#16A34A]'
            : 'bg-amber-50 border-amber-200 text-amber-700'
        }`}
      >
        {ok ? (
          <CheckCircle2 className="h-3.5 w-3.5 text-[#16A34A]" />
        ) : (
          <AlertTriangle className="h-3.5 w-3.5 text-[#F59E0B]" />
        )}
        {statusText}
      </span>
    </div>
  );
}

export default function SettingsPage() {
  const [status, setStatus] = useState(null);
  const [loading, setLoading] = useState(true);
  const [gmailBusy, setGmailBusy] = useState(false);
  const [error, setError] = useState('');

  async function handleConnectGmail() {
    setGmailBusy(true);
    setError('');
    try {
      const { authUrl } = await getGmailAuthUrl();
      window.location.href = authUrl;
    } catch (err) {
      setError(extractApiError(err, 'Failed to start Gmail OAuth'));
      setGmailBusy(false);
    }
  }

  async function handleDisconnectGmail() {
    setGmailBusy(true);
    setError('');
    try {
      await disconnectGmail();
      await loadSettings();
    } catch (err) {
      setError(extractApiError(err, 'Failed to disconnect Gmail'));
    } finally {
      setGmailBusy(false);
    }
  }

  async function loadSettings() {
    setLoading(true);
    setError('');
    try {
      const data = await getIntegrationsStatus();
      setStatus(data);
    } catch (err) {
      setError(extractApiError(err, 'Failed to load integration settings'));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadSettings();
  }, []);

  return (
    <div className="max-w-4xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#0F172A] tracking-tight">
            Settings &amp; Integrations
          </h1>
          <p className="text-sm text-[#64748B] mt-1">
            Connection status for external APIs and core services. Secret keys remain strictly on the server.
          </p>
        </div>

        <button
          type="button"
          onClick={loadSettings}
          disabled={loading}
          className="saas-btn-secondary py-2"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          Refresh Status
        </button>
      </div>

      <ErrorBanner message={error} />

      {loading && !status ? (
        <LoadingSkeleton rows={4} />
      ) : (
        status && (
          <div className="space-y-4">
            <IntegrationCard
              icon={Cpu}
              title="Google Gemini AI Engine"
              description="Shared Gemini configuration used for semantic website checks, lead qualification, and outreach."
              ok={status.gemini?.serviceStatus === 'connected' && status.gemini?.configured}
              statusText={
                status.gemini?.configured
                  ? `Connected (${status.gemini?.serviceStatus})`
                  : 'API Key Missing'
              }
              meta={`Configured Model: ${status.gemini?.model || 'Not set'} • Configure GEMINI_API_KEY in ai-engine/.env`}
            />

            <IntegrationCard
              icon={MapPin}
              title="Google Maps Platform Places API"
              description="Used by Business Discovery and Data Collection agents to retrieve real business records."
              ok={Boolean(status.googleMaps?.configured)}
              statusText={status.googleMaps?.configured ? 'Configured' : 'Not Configured'}
              meta="Configure GOOGLE_MAPS_API_KEY in backend/.env"
            />

            <IntegrationCard
              icon={Mail}
              title="Gmail API OAuth 2.0"
              description="Authorized account connection for saving drafts and sending user-approved outreach emails."
              ok={Boolean(status.gmailOAuth?.userConnected)}
              statusText={
                status.gmailOAuth?.userConnected
                  ? 'Connected'
                  : status.gmailOAuth?.appConfigured
                    ? 'Ready to Connect'
                    : 'Not Configured'
              }
              meta={
                status.gmailOAuth?.gmailEmail
                  ? `Connected Account: ${status.gmailOAuth.gmailEmail}`
                  : 'Configure GOOGLE_OAUTH_CLIENT_ID and GOOGLE_OAUTH_CLIENT_SECRET in backend/.env'
              }
              action={
                status.gmailOAuth?.userConnected ? (
                  <button
                    type="button"
                    disabled={gmailBusy}
                    onClick={handleDisconnectGmail}
                    className="saas-btn-secondary px-3 py-1.5 text-xs"
                  >
                    Disconnect Gmail
                  </button>
                ) : (
                  status.gmailOAuth?.appConfigured && (
                    <button
                      type="button"
                      disabled={gmailBusy}
                      onClick={handleConnectGmail}
                      className="saas-btn-primary px-3 py-1.5 text-xs"
                    >
                      Connect Gmail Account
                    </button>
                  )
                )
              }
            />

            <IntegrationCard
              icon={Database}
              title="PostgreSQL, Redis & Runtime Mode"
              description="Core persistence and BullMQ background job queue health."
              ok={
                status.infrastructure?.database === 'connected' &&
                status.infrastructure?.redis === 'connected'
              }
              statusText={`DB: ${status.infrastructure?.database} • Redis: ${status.infrastructure?.redis}`}
              meta={`Environment: ${status.infrastructure?.nodeEnv} • Testing Mode Bypass: ${
                status.infrastructure?.testingMode ? 'ENABLED (Dev Only)' : 'DISABLED'
              }`}
            />
          </div>
        )
      )}
    </div>
  );
}
