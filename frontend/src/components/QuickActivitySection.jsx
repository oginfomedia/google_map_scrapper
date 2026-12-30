import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Activity,
  ArrowUpRight,
  Award,
  Bell,
  BellRing,
  CalendarClock,
  Check,
  CheckCheck,
  CheckCircle2,
  Clock,
  Flame,
  Mail,
  RefreshCw,
  User,
  X,
  XCircle,
} from 'lucide-react';
import {
  getActivities,
  markActivityAsRead,
  markAllActivitiesAsRead,
} from '../api/activitiesApi';
import { extractApiError } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { EmptyState, LoadingSkeleton } from './UiStates';

const CATEGORY_TABS = [
  { key: 'ALL', label: 'All Notifications' },
  { key: 'OUTREACH', label: 'Email Drafts' },
  { key: 'FOLLOW_UP', label: 'Follow-ups' },
  { key: 'LEAD', label: 'Qualified Leads' },
];

const STATUS_TABS = [
  { key: 'ALL', label: 'All Status' },
  { key: 'WARNING', label: 'Attention / Due' },
  { key: 'IN_PROGRESS', label: 'Upcoming' },
  { key: 'SUCCESS', label: 'Completed / Approved' },
  { key: 'FAILED', label: 'Overdue / Rejected' },
];

const STATUS_BADGES = {
  SUCCESS: {
    label: 'Completed',
    className: 'bg-green-50 text-[#16A34A] border-green-200',
  },
  FAILED: {
    label: 'Attention',
    className: 'bg-red-50 text-[#DC2626] border-red-200',
  },
  WARNING: {
    label: 'Pending / Due',
    className: 'bg-amber-50 text-amber-700 border-amber-200',
  },
  IN_PROGRESS: {
    label: 'Scheduled',
    className: 'bg-[#EFF6FF] text-[#2563EB] border-blue-200',
  },
};

function formatDateTime(isoDate) {
  if (!isoDate) return '';
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
}

function formatFollowUpDateParts(isoDate) {
  if (!isoDate) return { dateStr: '', timeStr: '' };
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return { dateStr: '', timeStr: '' };
  return {
    dateStr: date.toLocaleDateString('en-GB', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }),
    timeStr: date.toLocaleTimeString('en-US', {
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    }),
  };
}

function formatDurationMs(absMs) {
  const totalMinutes = Math.max(1, Math.round(absMs / 60000));
  if (totalMinutes < 60) {
    return `${totalMinutes} minute${totalMinutes === 1 ? '' : 's'}`;
  }
  const totalHours = Math.floor(totalMinutes / 60);
  const remMinutes = totalMinutes % 60;
  if (totalHours < 24) {
    if (remMinutes === 0 || totalHours >= 6) {
      return `${totalHours} hour${totalHours === 1 ? '' : 's'}`;
    }
    return `${totalHours} hour${totalHours === 1 ? '' : 's'} ${remMinutes} min`;
  }
  const days = Math.floor(totalHours / 24);
  const remHours = totalHours % 24;
  if (remHours === 0) {
    return `${days} day${days === 1 ? '' : 's'}`;
  }
  return `${days} day${days === 1 ? '' : 's'} ${remHours} hour${remHours === 1 ? '' : 's'}`;
}

function getLiveRemainingText(meta, nowMs) {
  if (!meta?.dueAt) return meta?.remainingTimeText || '';
  if (meta.followUpStatus === 'COMPLETED' || meta.followUpCategory === 'COMPLETED') {
    return 'Follow-up marked completed.';
  }
  const dueMs = new Date(meta.dueAt).getTime();
  if (Number.isNaN(dueMs)) return meta.remainingTimeText || '';
  const diffMs = dueMs - nowMs;
  if (diffMs < 0) {
    return `Overdue by ${formatDurationMs(Math.abs(diffMs))}.`;
  }
  return `Follow-up due in ${formatDurationMs(diffMs)}.`;
}

function getNotificationIcon(item) {
  if (item.category === 'OUTREACH') {
    if (item.status === 'FAILED') {
      return { Icon: XCircle, boxClass: 'bg-red-50 border-red-200 text-[#DC2626]' };
    }
    if (item.status === 'SUCCESS') {
      return { Icon: CheckCircle2, boxClass: 'bg-green-50 border-green-200 text-[#16A34A]' };
    }
    return { Icon: Mail, boxClass: 'bg-amber-50 border-amber-200 text-[#F59E0B]' };
  }

  if (item.category === 'FOLLOW_UP') {
    const fuCat = item.meta?.followUpCategory;
    if (fuCat === 'OVERDUE' || item.status === 'FAILED') {
      return { Icon: BellRing, boxClass: 'bg-red-50 border-red-200 text-[#DC2626]' };
    }
    if (fuCat === 'DUE_SOON' || fuCat === 'DUE_TODAY') {
      return { Icon: BellRing, boxClass: 'bg-amber-50 border-amber-200 text-[#F59E0B]' };
    }
    if (fuCat === 'COMPLETED' || item.status === 'SUCCESS') {
      return { Icon: CheckCircle2, boxClass: 'bg-green-50 border-green-200 text-[#16A34A]' };
    }
    return { Icon: CalendarClock, boxClass: 'bg-[#EFF6FF] border-blue-200 text-[#2563EB]' };
  }

  if (item.category === 'LEAD') {
    if (item.meta?.priority === 'HIGH') {
      return { Icon: Flame, boxClass: 'bg-green-50 border-green-200 text-[#16A34A]' };
    }
    return { Icon: Award, boxClass: 'bg-[#EFF6FF] border-blue-200 text-[#2563EB]' };
  }

  return { Icon: Activity, boxClass: 'bg-slate-100 border-[#E2E8F0] text-[#64748B]' };
}

function getRowHighlightClasses(item) {
  if (item.category === 'FOLLOW_UP') {
    const fuCat = item.meta?.followUpCategory;
    if (fuCat === 'OVERDUE') {
      return 'bg-red-50/45 border-red-200 hover:bg-red-50/75 hover:border-red-300';
    }
    if (fuCat === 'DUE_SOON' || fuCat === 'DUE_TODAY') {
      return 'bg-amber-50/50 border-amber-200 hover:bg-amber-50/80 hover:border-amber-300';
    }
    if (fuCat === 'UPCOMING') {
      return 'bg-[#EFF6FF]/45 border-blue-200 hover:bg-[#EFF6FF]/80 hover:border-blue-300';
    }
  }

  return item.isRead
    ? 'bg-white border-[#E2E8F0] hover:bg-[#F8FAFC] hover:border-blue-200'
    : 'bg-[#EFF6FF]/35 border-blue-200/80 hover:bg-[#EFF6FF]/70';
}

function getBadgeInfo(item) {
  if (item.category === 'OUTREACH' && item.meta?.draftStatusLabel) {
    const s = item.meta.draftStatus;
    if (s === 'SENT' || s === 'APPROVED') {
      return {
        label: item.meta.draftStatusLabel,
        className: 'bg-green-50 text-[#16A34A] border-green-200',
      };
    }
    if (s === 'FAILED' || s === 'REJECTED') {
      return {
        label: item.meta.draftStatusLabel,
        className: 'bg-red-50 text-[#DC2626] border-red-200',
      };
    }
    return {
      label: item.meta.draftStatusLabel,
      className: 'bg-amber-50 text-amber-700 border-amber-200',
    };
  }

  if (item.category === 'FOLLOW_UP' && item.meta?.followUpCategoryLabel) {
    const cat = item.meta.followUpCategory;
    if (cat === 'OVERDUE') {
      return { label: 'Overdue', className: 'bg-red-50 text-[#DC2626] border-red-200' };
    }
    if (cat === 'DUE_SOON') {
      return { label: 'Due Soon', className: 'bg-amber-50 text-amber-700 border-amber-200' };
    }
    if (cat === 'DUE_TODAY') {
      return { label: 'Due Today', className: 'bg-amber-50 text-amber-700 border-amber-200' };
    }
    if (cat === 'COMPLETED') {
      return { label: 'Completed', className: 'bg-green-50 text-[#16A34A] border-green-200' };
    }
    return { label: 'Upcoming', className: 'bg-[#EFF6FF] text-[#2563EB] border-blue-200' };
  }

  if (item.category === 'LEAD' && item.meta?.qualificationStatus) {
    const q = item.meta.qualificationStatus;
    return {
      label: q === 'QUALIFIED' ? 'Qualified' : q.replace(/_/g, ' '),
      className:
        q === 'QUALIFIED'
          ? 'bg-green-50 text-[#16A34A] border-green-200'
          : 'bg-amber-50 text-amber-700 border-amber-200',
    };
  }

  return STATUS_BADGES[item.status] || STATUS_BADGES.WARNING;
}

function ActivityRow({ item, nowMs, onSelect, onMarkRead, markingId }) {
  const badge = getBadgeInfo(item);
  const { Icon, boxClass } = getNotificationIcon(item);
  const rowHighlight = getRowHighlightClasses(item);
  const meta = item.meta || {};

  const isFollowUp = item.category === 'FOLLOW_UP';
  const isDraft = item.category === 'OUTREACH';
  const isLead = item.category === 'LEAD';

  const { dateStr: fuDate, timeStr: fuTime } = isFollowUp
    ? formatFollowUpDateParts(meta.dueAt)
    : { dateStr: '', timeStr: '' };
  const liveRemaining = isFollowUp ? getLiveRemainingText(meta, nowMs) : '';

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => onSelect(item)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelect(item);
        }
      }}
      className={`group flex items-start justify-between gap-3 px-4 py-3.5 rounded-xl border transition-colors cursor-pointer ${rowHighlight}`}
    >
      <div className="flex items-start gap-3 min-w-0 flex-1">
        <div
          className={`h-9 w-9 rounded-xl border flex items-center justify-center shrink-0 mt-0.5 ${boxClass}`}
        >
          <Icon className="h-4 w-4" />
        </div>

        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            {!item.isRead && (
              <span
                className="h-2 w-2 rounded-full bg-[#2563EB] shrink-0"
                title="Unread notification"
              />
            )}
            <p className="text-xs sm:text-sm font-semibold text-[#0F172A] group-hover:text-[#2563EB] transition-colors">
              {item.title}
            </p>
            {isFollowUp && meta.isReminder && meta.followUpCategory !== 'COMPLETED' && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-100 text-amber-800 border border-amber-200">
                <Clock className="h-2.5 w-2.5" />
                Reminder
              </span>
            )}
          </div>

          {isFollowUp ? (
            <div className="space-y-1 text-xs text-[#334155]">
              {(fuDate || meta.scheduledDate) && (
                <p className="font-medium text-[#0F172A]">
                  Scheduled for {fuDate || meta.scheduledDate} at {fuTime || meta.scheduledTime}.
                </p>
              )}
              {liveRemaining && (
                <p
                  className={`font-semibold ${
                    meta.followUpCategory === 'OVERDUE'
                      ? 'text-[#DC2626]'
                      : meta.followUpCategory === 'COMPLETED'
                        ? 'text-[#16A34A]'
                        : 'text-[#2563EB]'
                  }`}
                >
                  {liveRemaining}
                </p>
              )}
              {meta.notes && (
                <p className="text-[#64748B] line-clamp-2">Notes: {meta.notes}</p>
              )}
              <div className="flex flex-wrap items-center gap-2 pt-0.5 text-[11px] text-[#64748B]">
                <span className="font-medium text-[#334155]">
                  Business: {meta.businessName || item.relatedName}
                </span>
                {meta.contactPerson && (
                  <>
                    <span>•</span>
                    <span className="inline-flex items-center gap-1 text-[#334155]">
                      <User className="h-3 w-3 text-[#64748B]" />
                      {meta.contactPerson}
                    </span>
                  </>
                )}
                <span>•</span>
                <span>Status: {meta.followUpStatus || item.status}</span>
              </div>
            </div>
          ) : isDraft ? (
            <div className="space-y-1 text-xs">
              <p className="text-[#64748B] line-clamp-2">{item.description}</p>
              <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#64748B]">
                <span className="font-medium text-[#334155]">
                  Business: {meta.businessName || item.relatedName}
                </span>
                <span>•</span>
                <span>Status: {meta.draftStatusLabel || meta.draftStatus || item.status}</span>
                <span>•</span>
                <span>{formatDateTime(meta.activityAt || item.occurredAt)}</span>
              </div>
            </div>
          ) : isLead ? (
            <div className="space-y-1 text-xs">
              <p className="text-[#64748B] line-clamp-2">{item.description}</p>
              <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#64748B]">
                <span className="font-medium text-[#334155]">
                  Business: {meta.businessName || item.relatedName}
                </span>
                {meta.leadScore !== undefined && (
                  <>
                    <span>•</span>
                    <span className="font-semibold text-[#0F172A]">Score: {meta.leadScore}/100</span>
                  </>
                )}
                {meta.priority && (
                  <>
                    <span>•</span>
                    <span>Priority: {meta.priority}</span>
                  </>
                )}
                <span>•</span>
                <span>{formatDateTime(meta.activityAt || item.occurredAt)}</span>
              </div>
            </div>
          ) : (
            <p className="text-xs text-[#64748B] leading-relaxed line-clamp-2">
              {item.description}
            </p>
          )}
        </div>
      </div>

      <div className="flex flex-col items-end gap-2 shrink-0">
        <div className="flex items-center gap-1.5">
          <span
            className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold border whitespace-nowrap ${badge.className}`}
          >
            {badge.label}
          </span>
          <ArrowUpRight className="h-3.5 w-3.5 text-[#64748B] opacity-0 group-hover:opacity-100 transition-opacity" />
        </div>

        {!item.isRead && item.id && (
          <button
            type="button"
            disabled={markingId === item.id}
            onClick={(e) => {
              e.stopPropagation();
              onMarkRead(item.id);
            }}
            className="inline-flex items-center gap-1 rounded-lg border border-[#E2E8F0] bg-white hover:bg-[#EFF6FF] hover:border-blue-200 hover:text-[#2563EB] px-2 py-1 text-[11px] font-medium text-[#334155] transition-colors disabled:opacity-50"
          >
            <Check className="h-3 w-3" />
            Mark read
          </button>
        )}
      </div>
    </div>
  );
}

export default function QuickActivitySection({ refreshTrigger }) {
  const { user, loading: authLoading } = useAuth();
  const navigate = useNavigate();

  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [items, setItems] = useState([]);
  const [counts, setCounts] = useState({
    total: 0,
    unread: 0,
    byStatus: { SUCCESS: 0, FAILED: 0, WARNING: 0, IN_PROGRESS: 0 },
    byCategory: { OUTREACH: 0, FOLLOW_UP: 0, LEAD: 0 },
  });
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [markingId, setMarkingId] = useState('');
  const [markingAll, setMarkingAll] = useState(false);
  const [apiError, setApiError] = useState('');

  // "View All" modal state
  const [viewAllOpen, setViewAllOpen] = useState(false);
  const [modalStatus, setModalStatus] = useState('ALL');
  const [modalCategory, setModalCategory] = useState('ALL');
  const [modalItems, setModalItems] = useState([]);
  const [modalLoading, setModalLoading] = useState(false);

  async function fetchDashboardActivities(silent = false) {
    if (authLoading || !user) return;
    if (!silent) setLoading(true);
    else setRefreshing(true);

    try {
      const data = await getActivities({
        limit: 10,
        ...(categoryFilter !== 'ALL' ? { category: categoryFilter } : {}),
      });
      setItems(data.items || []);
      if (data.counts) {
        setCounts({
          total: data.counts.total || 0,
          unread: data.counts.unread || 0,
          byStatus: data.counts.byStatus || { SUCCESS: 0, FAILED: 0, WARNING: 0, IN_PROGRESS: 0 },
          byCategory: data.counts.byCategory || { OUTREACH: 0, FOLLOW_UP: 0, LEAD: 0 },
        });
      }
      setNowMs(Date.now());
      setApiError('');
    } catch (err) {
      setApiError(extractApiError(err, 'Unable to refresh notifications right now.'));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }

  async function fetchAllModalActivities(nextStatus = modalStatus, nextCategory = modalCategory) {
    if (authLoading || !user) return;
    setModalLoading(true);
    try {
      const data = await getActivities({
        limit: 100,
        ...(nextStatus !== 'ALL' ? { status: nextStatus } : {}),
        ...(nextCategory !== 'ALL' ? { category: nextCategory } : {}),
      });
      setModalItems(data.items || []);
      if (data.counts) {
        setCounts({
          total: data.counts.total || 0,
          unread: data.counts.unread || 0,
          byStatus: data.counts.byStatus || { SUCCESS: 0, FAILED: 0, WARNING: 0, IN_PROGRESS: 0 },
          byCategory: data.counts.byCategory || { OUTREACH: 0, FOLLOW_UP: 0, LEAD: 0 },
        });
      }
      setNowMs(Date.now());
    } catch (err) {
      setApiError(extractApiError(err, 'Failed to load full notification history.'));
    } finally {
      setModalLoading(false);
    }
  }

  useEffect(() => {
    if (authLoading || !user) return;
    fetchDashboardActivities(false);
  }, [authLoading, user?.id, categoryFilter, refreshTrigger]);

  // Auto-refresh every 15 seconds and update live countdown timestamps every minute
  useEffect(() => {
    if (authLoading || !user) return;
    const apiTimer = setInterval(() => {
      fetchDashboardActivities(true);
      if (viewAllOpen) {
        fetchAllModalActivities(modalStatus, modalCategory);
      }
    }, 15000);
    const clockTimer = setInterval(() => setNowMs(Date.now()), 60000);
    return () => {
      clearInterval(apiTimer);
      clearInterval(clockTimer);
    };
  }, [authLoading, user?.id, categoryFilter, viewAllOpen, modalStatus, modalCategory]);

  async function handleMarkRead(id) {
    setMarkingId(id);
    try {
      const updated = await markActivityAsRead(id);
      setItems((prev) => prev.map((it) => (it.id === id ? updated : it)));
      setModalItems((prev) => prev.map((it) => (it.id === id ? updated : it)));
      setCounts((prev) => ({
        ...prev,
        unread: Math.max(0, (prev.unread || 0) - 1),
      }));
    } catch {
      // Keep UI responsive
    } finally {
      setMarkingId('');
    }
  }

  async function handleMarkAllRead() {
    setMarkingAll(true);
    try {
      await markAllActivitiesAsRead();
      const nowIso = new Date().toISOString();
      setItems((prev) => prev.map((it) => ({ ...it, isRead: true, readAt: it.readAt || nowIso })));
      setModalItems((prev) =>
        prev.map((it) => ({ ...it, isRead: true, readAt: it.readAt || nowIso }))
      );
      setCounts((prev) => ({ ...prev, unread: 0 }));
    } catch (err) {
      setApiError(extractApiError(err, 'Failed to mark notifications as read.'));
    } finally {
      setMarkingAll(false);
    }
  }

  async function handleSelectActivity(item) {
    if (!item.isRead && item.id) {
      handleMarkRead(item.id);
    }
    setViewAllOpen(false);
    if (item.targetRoute) {
      navigate(item.targetRoute);
    }
  }

  function handleOpenViewAll() {
    setViewAllOpen(true);
    setModalStatus('ALL');
    setModalCategory(categoryFilter);
    fetchAllModalActivities('ALL', categoryFilter);
  }

  const displayedItems = items.slice(0, 10);

  return (
    <section id="quick-activity" className="saas-card p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="relative h-9 w-9 rounded-xl bg-[#EFF6FF] border border-blue-100 text-[#2563EB] flex items-center justify-center shrink-0">
            <Bell className="h-4 w-4" />
            {counts.unread > 0 && (
              <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[#2563EB] text-white text-[10px] font-bold flex items-center justify-center shadow-sm">
                {counts.unread > 99 ? '99+' : counts.unread}
              </span>
            )}
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-bold text-[#0F172A]">Quick Activity &amp; Notifications</h2>
              <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 border border-blue-200 px-2 py-0.5 text-[11px] font-semibold text-[#2563EB]">
                <span className="h-1.5 w-1.5 rounded-full bg-[#2563EB] animate-pulse" />
                {counts.unread} unread • {counts.total} total
              </span>
            </div>
            <p className="text-xs text-[#64748B] truncate">
              Notifications for email drafts, scheduled follow-ups, and qualified leads
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => fetchDashboardActivities(true)}
            disabled={refreshing || loading}
            className="saas-btn-secondary px-3 py-1.5 text-xs"
            title="Refresh notifications"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            Sync
          </button>
          {counts.unread > 0 && (
            <button
              type="button"
              onClick={handleMarkAllRead}
              disabled={markingAll}
              className="saas-btn-secondary px-3 py-1.5 text-xs"
            >
              <CheckCheck className="h-3.5 w-3.5 text-[#2563EB]" />
              {markingAll ? 'Marking...' : 'Mark all read'}
            </button>
          )}
          <button
            type="button"
            onClick={handleOpenViewAll}
            className="saas-btn-primary px-3.5 py-1.5 text-xs"
          >
            View All ({counts.total})
          </button>
        </div>
      </div>

      {/* Category Filter Pills */}
      <div className="flex flex-wrap items-center gap-2 pb-1 border-b border-[#E2E8F0]">
        {CATEGORY_TABS.map((tab) => {
          const active = categoryFilter === tab.key;
          const tabCount =
            tab.key === 'ALL' ? counts.total : counts.byCategory?.[tab.key] ?? 0;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setCategoryFilter(tab.key)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors ${
                active
                  ? 'bg-[#2563EB] text-white border-[#2563EB]'
                  : 'bg-[#F8FAFC] text-[#334155] border-[#E2E8F0] hover:bg-slate-100'
              }`}
            >
              <span>{tab.label}</span>
              <span
                className={`px-1.5 py-0.2 rounded-full text-[10px] tabular-nums ${
                  active ? 'bg-white/20 text-white' : 'bg-white text-[#64748B] border border-[#E2E8F0]'
                }`}
              >
                {tabCount}
              </span>
            </button>
          );
        })}
      </div>

      {apiError && (
        <p className="text-xs text-[#64748B] bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl px-3.5 py-2">
          {apiError}
        </p>
      )}

      {loading && items.length === 0 ? (
        <LoadingSkeleton rows={4} />
      ) : displayedItems.length === 0 ? (
        <EmptyState
          icon={Bell}
          title={
            categoryFilter === 'ALL'
              ? 'No relevant notifications yet'
              : `No ${CATEGORY_TABS.find((t) => t.key === categoryFilter)?.label || categoryFilter} notifications`
          }
          description="Notifications appear here automatically for generated or approved email drafts, scheduled follow-ups, and qualified leads."
        />
      ) : (
        <div className="space-y-2.5">
          {displayedItems.map((item) => (
            <ActivityRow
              key={item.id}
              item={item}
              nowMs={nowMs}
              onSelect={handleSelectActivity}
              onMarkRead={handleMarkRead}
              markingId={markingId}
            />
          ))}
        </div>
      )}

      {/* View All Notifications Modal */}
      {viewAllOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4">
          <div className="saas-card shadow-2xl max-w-4xl w-full max-h-[85vh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-[#E2E8F0] flex flex-wrap items-center justify-between gap-3 bg-white">
              <div>
                <h3 className="text-base font-bold text-[#0F172A]">
                  All Quick Activity &amp; Notifications
                </h3>
                <p className="text-xs text-[#64748B] mt-0.5">
                  Email drafts, follow-up reminders, and qualified lead updates ({counts.unread} unread)
                </p>
              </div>
              <div className="flex items-center gap-2">
                {counts.unread > 0 && (
                  <button
                    type="button"
                    onClick={handleMarkAllRead}
                    disabled={markingAll}
                    className="saas-btn-secondary px-3 py-1.5 text-xs"
                  >
                    <CheckCheck className="h-3.5 w-3.5 text-[#2563EB]" />
                    Mark all read
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setViewAllOpen(false)}
                  className="p-1.5 rounded-lg text-[#64748B] hover:bg-slate-100 hover:text-[#0F172A]"
                  aria-label="Close all notifications modal"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>

            <div className="px-6 py-3 border-b border-[#E2E8F0] bg-[#F8FAFC] flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1.5">
                {STATUS_TABS.map((tab) => {
                  const active = modalStatus === tab.key;
                  return (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() => {
                        setModalStatus(tab.key);
                        fetchAllModalActivities(tab.key, modalCategory);
                      }}
                      className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition-colors ${
                        active
                          ? 'bg-[#2563EB] text-white border-[#2563EB]'
                          : 'bg-white text-[#334155] border-[#E2E8F0] hover:bg-slate-100'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              <select
                value={modalCategory}
                onChange={(e) => {
                  setModalCategory(e.target.value);
                  fetchAllModalActivities(modalStatus, e.target.value);
                }}
                className="saas-select w-auto px-3 py-1.5 text-xs"
              >
                {CATEGORY_TABS.map((cat) => (
                  <option key={cat.key} value={cat.key}>
                    {cat.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="p-6 overflow-y-auto space-y-2.5 flex-1">
              {modalLoading ? (
                <LoadingSkeleton rows={5} />
              ) : modalItems.length === 0 ? (
                <EmptyState
                  icon={Bell}
                  title="No matching notifications"
                  description="Try changing the notification type or status filter above."
                />
              ) : (
                modalItems.map((item) => (
                  <ActivityRow
                    key={item.id}
                    item={item}
                    nowMs={nowMs}
                    onSelect={handleSelectActivity}
                    onMarkRead={handleMarkRead}
                    markingId={markingId}
                  />
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
