import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { X, ExternalLink, CheckCircle2, Mail, CalendarClock, Phone, Globe, Sparkles } from 'lucide-react';
import StatusBadge from './StatusBadge';
import { ErrorBanner } from './UiStates';
import { updateLead } from '../api/leadsApi';
import { extractApiError } from '../api/client';

const CRM_STATUSES = [
  'NEW',
  'QUALIFIED',
  'CONTACTED',
  'INTERESTED',
  'NOT_INTERESTED',
  'CONVERTED',
  'LOST',
];

const PRIORITIES = ['HIGH', 'MEDIUM', 'LOW'];

export default function LeadDetailModal({ lead, onClose, onUpdated }) {
  const [crmStatus, setCrmStatus] = useState('NEW');
  const [priority, setPriority] = useState('MEDIUM');
  const [leadScore, setLeadScore] = useState(50);
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [savedNotice, setSavedNotice] = useState('');

  useEffect(() => {
    if (lead) {
      setCrmStatus(lead.crmStatus || 'NEW');
      setPriority(lead.priority || 'MEDIUM');
      setLeadScore(lead.leadScore ?? 50);
      setNotes(lead.notes || '');
      setError('');
      setSavedNotice('');
    }
  }, [lead]);

  if (!lead) return null;

  const business = lead.business || {};
  const analysis = business.websiteAnalysis;
  const featureStatus = analysis?.featureStatus || {};

  async function handleSave(e) {
    e.preventDefault();
    setSaving(true);
    setError('');
    setSavedNotice('');
    try {
      const updated = await updateLead(lead.id, {
        crmStatus,
        priority,
        leadScore: Number(leadScore),
        notes: notes.trim() ? notes : null,
      });
      setSavedNotice('Lead updated successfully.');
      if (onUpdated) onUpdated(updated);
    } catch (err) {
      setError(extractApiError(err, 'Failed to update lead'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex justify-end">
      <div className="bg-white border-l border-[#E2E8F0] shadow-2xl max-w-2xl w-full h-full overflow-y-auto flex flex-col">
        <div className="sticky top-0 z-10 bg-white/95 backdrop-blur border-b border-[#E2E8F0] px-6 py-4 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-bold text-[#0F172A] truncate">{business.name}</h2>
              <StatusBadge status={lead.priority} />
              <StatusBadge status={lead.crmStatus} />
            </div>
            <p className="text-xs text-[#64748B] mt-1">
              {business.category} • {business.city || business.address || 'Location unavailable'} •
              Lead Score: <span className="font-semibold text-[#2563EB]">{lead.leadScore}/100</span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-[#64748B] hover:bg-slate-100 hover:text-[#0F172A] shrink-0"
            aria-label="Close lead details"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-6 space-y-6 flex-1">
          <ErrorBanner message={error} />

          {savedNotice && (
            <div className="rounded-xl border border-green-200 bg-green-50 px-4 py-3 flex items-center gap-2 text-sm text-[#16A34A]">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-[#16A34A]" />
              <span>{savedNotice}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-sm">
            <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5">
              <p className="text-xs font-medium text-[#64748B] flex items-center gap-1.5">
                <Phone className="h-3.5 w-3.5 text-[#2563EB]" />
                Phone
              </p>
              <p className="font-semibold text-[#0F172A] mt-1">{business.phone || 'Unavailable'}</p>
            </div>

            <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5">
              <p className="text-xs font-medium text-[#64748B] flex items-center gap-1.5">
                <Globe className="h-3.5 w-3.5 text-[#2563EB]" />
                Website
              </p>
              {business.websiteUrl ? (
                <a
                  href={business.websiteUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-1 inline-flex items-center gap-1 text-[#2563EB] font-semibold hover:text-[#1D4ED8] hover:underline break-all"
                >
                  {business.websiteUrl}
                  <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                </a>
              ) : (
                <p className="font-semibold text-[#F59E0B] mt-1">No Website</p>
              )}
            </div>

            <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5">
              <p className="text-xs font-medium text-[#64748B]">Website Status</p>
              <div className="mt-1.5">
                <StatusBadge status={analysis?.websiteStatus || 'UNKNOWN'} />
              </div>
            </div>

            <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5">
              <p className="text-xs font-medium text-[#64748B] flex items-center gap-1.5">
                <Sparkles className="h-3.5 w-3.5 text-[#2563EB]" />
                AI Qualification Confidence
              </p>
              <p className="font-semibold text-[#0F172A] mt-1">
                {Math.round((lead.confidence || 0) * 100)}% ({lead.qualificationStatus})
              </p>
            </div>
          </div>

          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-[#64748B] mb-2">
              Qualification Reason
            </p>
            <div className="text-sm text-[#334155] bg-[#EFF6FF]/60 border border-blue-100 rounded-xl p-4 leading-relaxed">
              {lead.qualificationReason}
            </div>
          </div>

          {analysis && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
              <div className="rounded-xl border border-[#E2E8F0] p-4">
                <p className="font-semibold text-[#0F172A] mb-1.5">Detected Features</p>
                <p className="text-[#64748B] leading-relaxed">
                  {featureStatus.detectedFeatures?.length
                    ? featureStatus.detectedFeatures.join(', ')
                    : 'None detected'}
                </p>
              </div>
              <div className="rounded-xl border border-[#E2E8F0] p-4">
                <p className="font-semibold text-[#0F172A] mb-1.5">Missing Features</p>
                <p className="text-[#64748B] leading-relaxed">
                  {featureStatus.missingFeatures?.length
                    ? featureStatus.missingFeatures.join(', ')
                    : 'None flagged'}
                </p>
              </div>
            </div>
          )}

          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-[#64748B] mb-2">
              Detected Opportunities ({lead.opportunities?.length || 0})
            </p>
            {lead.opportunities?.length ? (
              <div className="space-y-2">
                {lead.opportunities.map((opp) => (
                  <div
                    key={opp.id}
                    className="rounded-xl border border-[#E2E8F0] p-3.5 flex items-start justify-between gap-3 hover:border-blue-200 transition-colors"
                  >
                    <div>
                      <p className="text-sm font-semibold text-[#0F172A]">{opp.title}</p>
                      <p className="text-xs text-[#64748B] mt-0.5 leading-relaxed">
                        {opp.description}
                      </p>
                    </div>
                    <StatusBadge status={opp.severity} />
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-[#64748B]">No discrete opportunities recorded.</p>
            )}
          </div>

          <form onSubmit={handleSave} className="border-t border-[#E2E8F0] pt-5 space-y-4">
            <p className="text-sm font-semibold text-[#0F172A]">Update CRM Lead</p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#64748B] mb-1.5">
                  CRM Status
                </label>
                <select
                  value={crmStatus}
                  onChange={(e) => setCrmStatus(e.target.value)}
                  className="saas-select py-2"
                >
                  {CRM_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#64748B] mb-1.5">Priority</label>
                <select
                  value={priority}
                  onChange={(e) => setPriority(e.target.value)}
                  className="saas-select py-2"
                >
                  {PRIORITIES.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#64748B] mb-1.5">
                  Lead Score (0–100)
                </label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={leadScore}
                  onChange={(e) => setLeadScore(e.target.value)}
                  className="saas-input py-2"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#64748B] mb-1.5">CRM Notes</label>
              <textarea
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Add call notes, decision-maker info, or next actions..."
                className="saas-input"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="flex flex-wrap items-center gap-2">
                <Link
                  to={`/outreach?leadId=${lead.id}`}
                  onClick={onClose}
                  className="saas-btn-secondary px-3.5 py-2 text-xs"
                >
                  <Mail className="h-3.5 w-3.5 text-[#2563EB]" />
                  Draft Outreach Email
                </Link>
                <Link
                  to={`/follow-ups?leadId=${lead.id}`}
                  onClick={onClose}
                  className="saas-btn-secondary px-3.5 py-2 text-xs"
                >
                  <CalendarClock className="h-3.5 w-3.5 text-[#2563EB]" />
                  Schedule Follow-up
                </Link>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="saas-btn-secondary py-2"
                >
                  Close
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="saas-btn-primary px-5 py-2"
                >
                  {saving ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </div>
          </form>

          {lead.communicationHistories?.length > 0 && (
            <div className="border-t border-[#E2E8F0] pt-5">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#64748B] mb-2.5">
                Activity &amp; Communication History
              </p>
              <div className="space-y-2 text-xs text-[#0F172A]">
                {lead.communicationHistories.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-3 bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl px-3.5 py-2.5 text-[#334155]"
                  >
                    <span>{item.summary}</span>
                    <span className="text-[#64748B] shrink-0">
                      {new Date(item.occurredAt).toLocaleString()}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
