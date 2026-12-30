import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Mail,
  Sparkles,
  RefreshCw,
  Send,
  Save,
  CheckCircle2,
  Link2,
  Unlink,
  Search,
  ExternalLink,
  AlertTriangle,
} from 'lucide-react';
import {
  disconnectGmail,
  generateOutreachDraft,
  getEmailDraft,
  getGmailAuthUrl,
  getGmailStatus,
  listEmailDrafts,
  sendEmailDraft,
  updateEmailDraft,
  validateRecipientEmail,
} from '../api/outreachApi';
import { listLeads } from '../api/leadsApi';
import { extractApiError } from '../api/client';
import { useAuth } from '../context/AuthContext';
import StatusBadge from '../components/StatusBadge';
import ConfirmModal from '../components/ConfirmModal';
import { EmptyState, ErrorBanner, LoadingSkeleton } from '../components/UiStates';

export default function EmailDraftsPage() {
  const { user } = useAuth();
  const [searchParams] = useSearchParams();
  const initialLeadId = searchParams.get('leadId') || '';
  const initialDraftId = searchParams.get('draftId') || '';

  const [leads, setLeads] = useState([]);
  const [drafts, setDrafts] = useState([]);
  const [selectedDraft, setSelectedDraft] = useState(null);
  const [gmailStatus, setGmailStatus] = useState(null);

  const [selectedLeadId, setSelectedLeadId] = useState(initialLeadId);
  const [tone, setTone] = useState('consultative');
  const [customInstructions, setCustomInstructions] = useState('');

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [recipientEmail, setRecipientEmail] = useState('');
  const [recipientInfo, setRecipientInfo] = useState(null);

  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [validatingRecipient, setValidatingRecipient] = useState(false);
  const [sending, setSending] = useState(false);
  const [gmailBusy, setGmailBusy] = useState(false);
  const [confirmSendOpen, setConfirmSendOpen] = useState(false);

  const [error, setError] = useState('');
  const [oauthAccessDenied, setOauthAccessDenied] = useState(false);
  const [notice, setNotice] = useState('');

  async function loadInitial({ preserveError = false, gmailCallbackState = null } = {}) {
    setLoading(true);
    if (!preserveError) {
      setError('');
    }
    try {
      const [draftsData, leadsData, gmail] = await Promise.all([
        listEmailDrafts({ limit: 50 }),
        listLeads({ limit: 100 }),
        getGmailStatus(),
      ]);
      const items = draftsData.items || [];
      setDrafts(items);
      setLeads(leadsData.items || []);
      setGmailStatus(gmail);

      if (gmailCallbackState === 'connected') {
        if (gmail?.connected) {
          setNotice(
            `Gmail account connected successfully${gmail.gmailEmail ? ` (${gmail.gmailEmail})` : ''}.`
          );
        } else {
          setNotice('');
          setError(
            'Gmail OAuth redirected back, but the active user account still shows disconnected. Check backend logs and reload.'
          );
        }
      }

      if (!selectedLeadId && leadsData.items?.length) {
        setSelectedLeadId(leadsData.items[0].id);
      }

      if (items.length > 0) {
        const matchingDraft =
          (initialDraftId && items.find((d) => d.id === initialDraftId)) ||
          (initialLeadId && items.find((d) => d.leadId === initialLeadId)) ||
          items[0];
        await selectDraft(matchingDraft.id, { preserveError: preserveError || (gmailCallbackState === 'connected' && !gmail?.connected) });
      }
    } catch (err) {
      setError(extractApiError(err, 'Failed to load email outreach workspace'));
    } finally {
      setLoading(false);
    }
  }

  async function refreshDrafts(nextSearch = search, nextStatus = statusFilter) {
    try {
      const data = await listEmailDrafts({
        limit: 50,
        ...(nextSearch ? { search: nextSearch } : {}),
        ...(nextStatus ? { status: nextStatus } : {}),
      });
      setDrafts(data.items || []);
    } catch (err) {
      setError(extractApiError(err, 'Failed to refresh drafts'));
    }
  }

  async function selectDraft(draftId, { preserveError = false } = {}) {
    try {
      const isDifferentDraft = draftId !== selectedDraft?.id;
      const full = await getEmailDraft(draftId);
      setSelectedDraft(full);
      setSubject(full.subject || '');
      setBody(full.body || '');
      setRecipientInfo(full.recipientInfo || null);
      if (isDifferentDraft) {
        const autoEmail =
          full.recipientInfo?.savedRecipientEmail || full.recipientInfo?.discoveredEmail || '';
        setRecipientEmail(autoEmail);
      }
      if (!preserveError) {
        setError('');
      }
    } catch (err) {
      setError(extractApiError(err, 'Failed to load draft details'));
    }
  }

  async function refreshGmailConnection() {
    try {
      const next = await getGmailStatus();
      setGmailStatus(next);
    } catch {
      // Keep current state on transient failure
    }
  }

  useEffect(() => {
    const gmailCallbackState = searchParams.get('gmail');
    const errorCode = searchParams.get('errorCode') || '';
    const reason = searchParams.get('reason') || '';
    if (gmailCallbackState === 'error') {
      const isAccessDenied =
        errorCode === 'GMAIL_OAUTH_DENIED' ||
        /access_denied|403|test users|testing mode/i.test(reason);
      setOauthAccessDenied(isAccessDenied);
      setError(reason || 'Failed to authorize Gmail account.');
    }
    loadInitial({
      preserveError: gmailCallbackState === 'error',
      gmailCallbackState,
    });

    const onFocus = () => {
      refreshGmailConnection();
    };
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, []);

  async function handleConnectGmail() {
    setGmailBusy(true);
    setError('');
    setOauthAccessDenied(false);
    try {
      const { authUrl } = await getGmailAuthUrl();
      window.location.href = authUrl;
    } catch (err) {
      setError(extractApiError(err, 'Failed to initiate Gmail OAuth connection'));
      setGmailBusy(false);
    }
  }

  async function handleDisconnectGmail() {
    setGmailBusy(true);
    setError('');
    setNotice('');
    try {
      await disconnectGmail();
      const next = await getGmailStatus();
      setGmailStatus(next);
      setNotice('Gmail account disconnected.');
    } catch (err) {
      setError(extractApiError(err, 'Failed to disconnect Gmail account'));
    } finally {
      setGmailBusy(false);
    }
  }

  async function handleGenerate(regenerateExisting = false) {
    const targetLeadId = regenerateExisting ? selectedDraft?.leadId : selectedLeadId;
    if (!targetLeadId) {
      setError('Please select a qualified lead first.');
      return;
    }
    setGenerating(true);
    setError('');
    setNotice('');
    try {
      const result = await generateOutreachDraft({
        leadId: targetLeadId,
        ...(regenerateExisting && selectedDraft?.id ? { draftId: selectedDraft.id } : {}),
        tone,
        ...(customInstructions.trim() ? { customInstructions: customInstructions.trim() } : {}),
      });
      await refreshDrafts();
      await selectDraft(result.draft.id);
      setNotice(
        regenerateExisting
          ? 'Email draft regenerated using Gemini AI.'
          : 'New personalized AI outreach draft generated and saved.'
      );
    } catch (err) {
      setError(extractApiError(err, 'Failed to generate AI outreach draft'));
    } finally {
      setGenerating(false);
    }
  }

  async function handleSaveAndValidateRecipient() {
    if (!selectedDraft || !recipientEmail.trim()) return;
    setValidatingRecipient(true);
    setError('');
    setNotice('');
    try {
      const info = await validateRecipientEmail(selectedDraft.id, {
        recipientEmail: recipientEmail.trim(),
        checkDeliverability: true,
      });
      setRecipientInfo(info);
      setRecipientEmail(info.savedRecipientEmail || recipientEmail.trim());
      if (!info.formatValid) {
        setError(info.verificationNote || 'Invalid recipient email address.');
      } else if (info.domainMxValid === false) {
        setError(info.verificationNote || 'Domain has no MX records.');
      } else {
        setNotice(
          info.domainMxValid === true
            ? 'Recipient email saved. Format is valid and domain MX records exist (mailbox deliverability unverified).'
            : 'Recipient email saved. Format is valid (deliverability unverified).'
        );
      }
    } catch (err) {
      setError(extractApiError(err, 'Failed to validate recipient email'));
    } finally {
      setValidatingRecipient(false);
    }
  }

  async function handleSaveDraft(saveToGmail = false) {
    if (!selectedDraft) return;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const trimmed = recipientEmail.trim();
      const canPersistEmail = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(trimmed);
      await updateEmailDraft(selectedDraft.id, {
        subject,
        body,
        ...(saveToGmail
          ? { saveToGmail: true, recipientEmail: trimmed }
          : canPersistEmail
            ? { recipientEmail: trimmed }
            : {}),
      });
      await refreshDrafts();
      await selectDraft(selectedDraft.id);
      setNotice(
        saveToGmail
          ? 'Draft saved to PostgreSQL and synced to your Gmail Drafts folder.'
          : 'Email draft changes saved.'
      );
    } catch (err) {
      setError(extractApiError(err, 'Failed to save email draft'));
    } finally {
      setSaving(false);
    }
  }

  function handleRequestSend(e) {
    e.preventDefault();
    setError('');
    if (!selectedDraft || isSent || isActionBusy) {
      return;
    }
    if (sendBlockReasons.length > 0) {
      setError(sendBlockReasons[0]);
      return;
    }
    setConfirmSendOpen(true);
  }

  async function handleConfirmSend() {
    if (!selectedDraft || sending || isSent) return;
    setSending(true);
    setError('');
    setNotice('');
    try {
      // Save any pending edits first so Gmail receives the exact visible subject/body
      await updateEmailDraft(selectedDraft.id, {
        subject,
        body,
        approvedByUser: true,
      });
      const result = await sendEmailDraft(selectedDraft.id, {
        recipientEmail: recipientEmail.trim(),
        approveSend: true,
      });
      setConfirmSendOpen(false);
      await refreshDrafts();
      await selectDraft(selectedDraft.id);
      setNotice(
        `Email delivered via Gmail (Message ID: ${result.gmailMessageId}). Lead status updated.`
      );
    } catch (err) {
      setConfirmSendOpen(false);
      setError(extractApiError(err, 'Failed to send email via Gmail'));
      await refreshDrafts();
      if (selectedDraft?.id) await selectDraft(selectedDraft.id);
    } finally {
      setSending(false);
    }
  }

  const business = selectedDraft?.lead?.business;
  const analysis = business?.websiteAnalysis;
  const isSent = selectedDraft?.status === 'SENT';
  const trimmedRecipient = recipientEmail.trim();
  const isRecipientValid = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(trimmedRecipient);
  const isSubjectValid = subject.trim().length >= 3;
  const isBodyValid = body.trim().length >= 10;
  const isGmailConnected = Boolean(gmailStatus?.connected);
  const matchesCheckedRecipient =
    Boolean(trimmedRecipient) &&
    recipientInfo?.savedRecipientEmail?.toLowerCase() === trimmedRecipient.toLowerCase();
  const hasKnownUnreachableMx =
    matchesCheckedRecipient && recipientInfo?.domainMxValid === false;

  const sendBlockReasons = [];
  if (gmailStatus === null) {
    sendBlockReasons.push(
      'Unable to verify Gmail connection status. Reload the page and ensure the backend server is running.'
    );
  } else if (!gmailStatus.appConfigured) {
    sendBlockReasons.push(
      'Gmail OAuth credentials are not configured in backend/.env.'
    );
  } else if (gmailStatus.needsReconnect) {
    sendBlockReasons.push(
      'Gmail OAuth token expired or invalid. Click "Connect Gmail OAuth" above to reconnect.'
    );
  } else if (!isGmailConnected) {
    sendBlockReasons.push(
      `Connect your Gmail account above (or in Settings)${user?.email ? ` for ${user.email}` : ''} to enable sending emails.`
    );
  }
  if (!trimmedRecipient) {
    sendBlockReasons.push('Enter a recipient email address.');
  } else if (!isRecipientValid) {
    sendBlockReasons.push('Enter a valid recipient email format (for example, name@business.com).');
  } else if (hasKnownUnreachableMx) {
    sendBlockReasons.push('The entered email domain has no valid MX mail records.');
  }
  if (!isSubjectValid) {
    sendBlockReasons.push('Email subject must be at least 3 characters.');
  }
  if (!isBodyValid) {
    sendBlockReasons.push('Email body must be at least 10 characters.');
  }

  const isActionBusy = sending || saving || generating || validatingRecipient;
  const canSendEmail = Boolean(selectedDraft && !isSent && !isActionBusy && sendBlockReasons.length === 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#0F172A] tracking-tight">
            AI Outreach &amp; Email Drafts
          </h1>
          <p className="text-sm text-[#64748B] mt-1">
            Generate personalized outreach with Gemini AI, edit drafts, and send only after explicit Gmail approval.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {gmailStatus?.connected ? (
            <div className="inline-flex items-center gap-2.5 rounded-xl border border-green-200 bg-green-50 px-3.5 py-2 text-xs font-semibold text-[#16A34A]">
              <CheckCircle2 className="h-4 w-4 text-[#16A34A]" />
              <span>Gmail Connected: {gmailStatus.gmailEmail || 'Authorized'}</span>
              <button
                type="button"
                disabled={gmailBusy}
                onClick={handleDisconnectGmail}
                className="inline-flex items-center gap-1 rounded-lg border border-green-300 bg-white px-2.5 py-1 text-[#0F172A] hover:bg-slate-50"
              >
                <Unlink className="h-3 w-3" />
                Disconnect
              </button>
            </div>
          ) : (
            <button
              type="button"
              disabled={gmailBusy || !gmailStatus?.appConfigured}
              onClick={handleConnectGmail}
              title={
                gmailStatus?.appConfigured
                  ? 'Connect your Gmail account via OAuth 2.0'
                  : 'Configure GOOGLE_OAUTH_CLIENT_ID and GOOGLE_OAUTH_CLIENT_SECRET in backend/.env'
              }
              className="saas-btn-secondary py-2"
            >
              <Link2 className="h-4 w-4 text-[#2563EB]" />
              {gmailStatus?.appConfigured ? 'Connect Gmail OAuth' : 'Gmail OAuth Not Configured'}
            </button>
          )}
        </div>
      </div>

      <ErrorBanner message={error} />

      {oauthAccessDenied && !gmailStatus?.connected && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 space-y-2.5 text-xs text-amber-900">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-bold text-sm">
              <AlertTriangle className="h-4 w-4 text-[#F59E0B] shrink-0" />
              <span>Gmail Tester Authorization Required (Error 403: access_denied)</span>
            </div>
            <button
              type="button"
              disabled={gmailBusy || !gmailStatus?.appConfigured}
              onClick={handleConnectGmail}
              className="saas-btn-primary px-3 py-1.5 text-xs"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${gmailBusy ? 'animate-spin' : ''}`} />
              {gmailBusy ? 'Redirecting...' : 'Retry Gmail Authorization'}
            </button>
          </div>
          <p className="leading-relaxed text-amber-800">
            This app is currently in Google OAuth <strong>Testing</strong> mode, so only developer-approved test users can authorize Gmail access.
          </p>
          <ol className="list-decimal list-inside space-y-1 text-amber-800">
            <li>Open Google Cloud Console and select the project linked to your OAuth Client ID.</li>
            <li>Go to <strong>Google Auth Platform → Audience → Test users</strong>.</li>
            <li>Add the Gmail address you want to connect and click <strong>Save</strong>.</li>
            <li>Click <strong>Retry Gmail Authorization</strong> above to sign in again.</li>
          </ol>
        </div>
      )}

      {notice && (
        <div className="rounded-xl border border-green-200 bg-green-50 px-4 py-3 flex items-center gap-2 text-sm text-[#16A34A]">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-[#16A34A]" />
          <span className="font-medium">{notice}</span>
        </div>
      )}

      {/* AI Draft Generator Bar */}
      <div className="saas-card p-5 space-y-3.5">
        <div className="flex items-center gap-2 text-sm font-bold text-[#0F172A]">
          <Sparkles className="h-4 w-4 text-[#2563EB]" />
          Generate Personalized AI Outreach Draft
        </div>
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-5">
            <select
              value={selectedLeadId}
              onChange={(e) => setSelectedLeadId(e.target.value)}
              className="saas-select py-2"
            >
              <option value="">Select a qualified CRM lead...</option>
              {leads.map((lead) => (
                <option key={lead.id} value={lead.id}>
                  {lead.business?.name} — {lead.business?.category} ({lead.priority}, Score {lead.leadScore})
                </option>
              ))}
            </select>
          </div>
          <div className="md:col-span-2">
            <select
              value={tone}
              onChange={(e) => setTone(e.target.value)}
              className="saas-select py-2"
            >
              <option value="consultative">Consultative</option>
              <option value="friendly">Friendly</option>
              <option value="direct">Direct</option>
            </select>
          </div>
          <div className="md:col-span-3">
            <input
              type="text"
              value={customInstructions}
              onChange={(e) => setCustomInstructions(e.target.value)}
              placeholder="Optional angle (e.g. mention booking)"
              className="saas-input py-2"
            />
          </div>
          <div className="md:col-span-2">
            <button
              type="button"
              disabled={generating || !selectedLeadId}
              onClick={() => handleGenerate(false)}
              className="saas-btn-primary w-full py-2"
            >
              <Sparkles className="h-4 w-4" />
              {generating ? 'Drafting...' : 'Generate Draft'}
            </button>
          </div>
        </div>
      </div>

      {loading ? (
        <LoadingSkeleton rows={6} />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Draft History Sidebar List */}
          <div className="lg:col-span-4 saas-card overflow-hidden flex flex-col">
            <div className="p-4 border-b border-[#E2E8F0] space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-[#0F172A]">
                  Draft History ({drafts.length})
                </h2>
                <button
                  type="button"
                  onClick={() => refreshDrafts()}
                  className="p-1.5 rounded-lg text-[#64748B] hover:bg-slate-100 hover:text-[#0F172A]"
                  title="Refresh drafts"
                >
                  <RefreshCw className="h-4 w-4" />
                </button>
              </div>
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <Search className="h-3.5 w-3.5 text-[#64748B] absolute left-3 top-2.5" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => {
                      setSearch(e.target.value);
                      refreshDrafts(e.target.value, statusFilter);
                    }}
                    placeholder="Search drafts..."
                    className="saas-input pl-8 pr-3 py-1.5 text-xs"
                  />
                </div>
                <select
                  value={statusFilter}
                  onChange={(e) => {
                    setStatusFilter(e.target.value);
                    refreshDrafts(search, e.target.value);
                  }}
                  className="saas-select w-auto px-2.5 py-1.5 text-xs"
                >
                  <option value="">All</option>
                  <option value="DRAFT">DRAFT</option>
                  <option value="APPROVED">APPROVED</option>
                  <option value="SENT">SENT</option>
                  <option value="FAILED">FAILED</option>
                </select>
              </div>
            </div>

            <div className="divide-y divide-[#E2E8F0]/70 max-h-[620px] overflow-y-auto">
              {drafts.length === 0 ? (
                <div className="p-6 text-center text-xs text-[#64748B]">
                  No email drafts yet. Select a lead above and click Generate Draft.
                </div>
              ) : (
                drafts.map((d) => {
                  const active = selectedDraft?.id === d.id;
                  return (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => selectDraft(d.id)}
                      className={`w-full text-left p-4 transition-colors ${
                        active
                          ? 'bg-[#EFF6FF]/80 border-l-4 border-[#2563EB]'
                          : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-[#0F172A] truncate">
                          {d.lead?.business?.name || 'Business'}
                        </span>
                        <StatusBadge status={d.status} />
                      </div>
                      <p className="text-xs font-medium text-[#0F172A]/80 mt-1 truncate">
                        {d.subject}
                      </p>
                      <p className="text-[11px] text-[#64748B] mt-1">
                        {new Date(d.updatedAt).toLocaleString()}
                      </p>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Draft Details & Email Editor */}
          <div className="lg:col-span-8">
            {!selectedDraft ? (
              <EmptyState
                icon={Mail}
                title="Select or generate an outreach draft"
                description="Choose an existing draft on the left or generate a personalized email for any qualified lead."
              />
            ) : (
              <div className="saas-card p-6 space-y-5">
                {/* Business / Lead Details Header */}
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#E2E8F0] pb-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-lg font-bold text-[#0F172A]">{business?.name}</h2>
                      <StatusBadge status={selectedDraft.status} />
                      {selectedDraft.lead?.priority && (
                        <StatusBadge status={selectedDraft.lead.priority} />
                      )}
                    </div>
                    <p className="text-xs text-[#64748B] mt-1">
                      {business?.category} • {business?.city || business?.address || 'Location unavailable'} •
                      Website: {analysis?.websiteStatus || 'UNKNOWN'}
                      {business?.websiteUrl && (
                        <>
                          {' '}
                          •{' '}
                          <a
                            href={business.websiteUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-[#2563EB] font-medium hover:underline"
                          >
                            Visit <ExternalLink className="h-3 w-3" />
                          </a>
                        </>
                      )}
                    </p>
                  </div>

                  {!isSent && (
                    <button
                      type="button"
                      disabled={generating}
                      onClick={() => handleGenerate(true)}
                      className="saas-btn-secondary px-3 py-1.5 text-xs"
                    >
                      <RefreshCw className={`h-3.5 w-3.5 ${generating ? 'animate-spin' : ''}`} />
                      Regenerate AI Draft
                    </button>
                  )}
                </div>

                {/* Opportunities & Safety Notice */}
                {selectedDraft.lead?.opportunities?.length > 0 && (
                  <div className="bg-[#EFF6FF]/60 border border-blue-100 rounded-xl p-3.5 space-y-2">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-[#2563EB]">
                      Identified Opportunities Used in Draft
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {selectedDraft.lead.opportunities.map((opp) => (
                        <span
                          key={opp.id}
                          className="inline-flex items-center rounded-lg bg-white border border-[#E2E8F0] px-2.5 py-1 text-xs font-medium text-[#0F172A]"
                        >
                          {opp.title}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {selectedDraft.errorMessage && (
                  <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 flex items-start gap-2 text-xs text-amber-800">
                    <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-[#F59E0B]" />
                    <span>Last delivery error: {selectedDraft.errorMessage}</span>
                  </div>
                )}

                {isSent && (
                  <div className="rounded-xl border border-green-200 bg-green-50 p-3.5 text-xs text-green-800 space-y-1">
                    <p className="font-semibold">
                      Sent &amp; Confirmed via Gmail on{' '}
                      {selectedDraft.sentAt ? new Date(selectedDraft.sentAt).toLocaleString() : 'N/A'}
                    </p>
                    {selectedDraft.gmailMessageId && (
                      <p>Gmail Message ID: {selectedDraft.gmailMessageId}</p>
                    )}
                  </div>
                )}

                {/* Email Editor Form */}
                <form onSubmit={handleRequestSend} className="space-y-4">
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                      <label className="block text-xs font-semibold text-[#64748B]">
                        Recipient Email Address
                      </label>
                      {!isSent && trimmedRecipient && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                              isRecipientValid
                                ? 'bg-green-50 text-[#16A34A] border-green-200'
                                : 'bg-red-50 text-[#DC2626] border-red-200'
                            }`}
                          >
                            {isRecipientValid ? 'Format: Valid' : 'Format: Invalid'}
                          </span>
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                              hasKnownUnreachableMx
                                ? 'bg-red-50 text-[#DC2626] border-red-200'
                                : matchesCheckedRecipient && recipientInfo?.domainMxValid === true
                                  ? 'bg-[#EFF6FF] text-[#2563EB] border-blue-200'
                                  : 'bg-amber-50 text-amber-700 border-amber-200'
                            }`}
                          >
                            {hasKnownUnreachableMx
                              ? 'Deliverability: No MX Records'
                              : matchesCheckedRecipient && recipientInfo?.domainMxValid === true
                                ? 'Domain MX Verified • Mailbox Unverified'
                                : recipientInfo?.discoveredEmail?.toLowerCase() === trimmedRecipient.toLowerCase()
                                  ? 'Auto-Retrieved • Deliverability Unverified'
                                  : 'Deliverability: Unverified'}
                          </span>
                        </div>
                      )}
                    </div>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="email"
                        disabled={isSent}
                        value={recipientEmail}
                        onChange={(e) => setRecipientEmail(e.target.value)}
                        placeholder="owner@business-example.com"
                        className="saas-input py-2 flex-1"
                      />
                      {!isSent && (
                        <button
                          type="button"
                          disabled={validatingRecipient || !trimmedRecipient}
                          onClick={handleSaveAndValidateRecipient}
                          className="saas-btn-secondary py-2 px-3.5 text-xs shrink-0"
                        >
                          {validatingRecipient ? 'Checking...' : 'Save & Validate'}
                        </button>
                      )}
                    </div>
                    {!isSent && (
                      <p className="text-[11px] text-[#64748B] mt-1.5">
                        {matchesCheckedRecipient && recipientInfo?.verificationNote
                          ? recipientInfo.verificationNote
                          : recipientInfo?.discoveredEmail
                            ? `Auto-detected public website contact email (${recipientInfo.discoveredEmail}). Verify domain/ownership before sending.`
                            : 'Google Maps does not provide owner emails. Enter a recipient email manually and click Save & Validate.'}
                      </p>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#64748B] mb-1.5">
                      Email Subject
                    </label>
                    <input
                      type="text"
                      disabled={isSent}
                      required
                      value={subject}
                      onChange={(e) => setSubject(e.target.value)}
                      className="saas-input py-2 font-medium"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#64748B] mb-1.5">
                      Email Body
                    </label>
                    <textarea
                      rows={11}
                      disabled={isSent}
                      required
                      value={body}
                      onChange={(e) => setBody(e.target.value)}
                      className="saas-input leading-relaxed"
                    />
                  </div>

                  {!isSent && (
                    <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[#E2E8F0]">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => handleSaveDraft(false)}
                          className="saas-btn-secondary py-2"
                        >
                          <Save className="h-4 w-4" />
                          {saving ? 'Saving...' : 'Save Draft'}
                        </button>

                        {gmailStatus?.connected && (
                          <button
                            type="button"
                            disabled={saving || !recipientEmail.trim()}
                            onClick={() => handleSaveDraft(true)}
                            title={
                              recipientEmail.trim()
                                ? 'Save copy into your Gmail Drafts folder'
                                : 'Enter recipient email first'
                            }
                            className="saas-btn-secondary py-2"
                          >
                            <Mail className="h-4 w-4 text-[#2563EB]" />
                            Save to Gmail Drafts
                          </button>
                        )}
                      </div>

                      <button
                        type="submit"
                        disabled={!canSendEmail}
                        title={
                          !canSendEmail
                            ? sendBlockReasons[0] || 'Please wait for the current action to finish'
                            : 'Review and approve sending via Gmail'
                        }
                        className="saas-btn-primary px-5 py-2"
                      >
                        <Send className="h-4 w-4" />
                        {sending ? 'Sending...' : 'Approve & Send via Gmail'}
                      </button>
                    </div>
                  )}
                  {!isSent && sendBlockReasons.length > 0 && (
                    <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-xs text-amber-800 space-y-1">
                      <p className="font-semibold">
                        Send Email is disabled until the following condition
                        {sendBlockReasons.length > 1 ? 's are' : ' is'} met:
                      </p>
                      <ul className="list-disc list-inside space-y-0.5 text-amber-700">
                        {sendBlockReasons.map((reason) => (
                          <li key={reason}>{reason}</li>
                        ))}
                      </ul>
                      {!isGmailConnected && gmailStatus?.appConfigured && (
                        <div className="pt-1.5">
                          <button
                            type="button"
                            disabled={gmailBusy}
                            onClick={handleConnectGmail}
                            className="saas-btn-primary px-3 py-1.5 text-xs"
                          >
                            <Link2 className="h-3.5 w-3.5" />
                            {gmailBusy ? 'Redirecting to Google...' : 'Connect Gmail Now'}
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </form>

                {selectedDraft.communicationHistories?.length > 0 && (
                  <div className="border-t border-[#E2E8F0] pt-4 space-y-2.5">
                    <p className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                      Communication &amp; Draft History
                    </p>
                    <div className="space-y-1.5">
                      {selectedDraft.communicationHistories.map((entry) => (
                        <div
                          key={entry.id}
                          className="flex items-center justify-between gap-3 bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl px-3.5 py-2.5 text-xs text-[#334155]"
                        >
                          <span>{entry.summary}</span>
                          <span className="text-[#64748B] shrink-0">
                            {new Date(entry.occurredAt).toLocaleString()}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      <ConfirmModal
        open={confirmSendOpen}
        title="Confirm Email Delivery via Gmail"
        message={`Approve sending "${subject}" to ${recipientEmail} from your connected Gmail account (${gmailStatus?.gmailEmail || 'authorized account'})? Emails are never sent automatically without this confirmation.`}
        confirmLabel="Approve & Send Email"
        confirmingLabel="Sending..."
        confirming={sending}
        tone="primary"
        onCancel={() => {
          if (!sending) setConfirmSendOpen(false);
        }}
        onConfirm={handleConfirmSend}
      />
    </div>
  );
}
