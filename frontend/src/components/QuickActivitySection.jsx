import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowUpRight,
  Award,
  Bell,
  BellRing,
  CalendarClock,
  Check,
  CheckCheck,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Flame,
  Mail,
  RefreshCw,
  User,
  Users,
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
  const now = new Date();
  const toKey = (d) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
  const tomorrow = new Date(now);
  tomorrow.setDate(tomorrow.getDate() + 1);

  let dateStr;
  if (toKey(date) === toKey(now)) {
    dateStr = 'Today';
  } else if (toKey(date) === toKey(tomorrow)) {
    dateStr = 'Tomorrow';
  } else {
    dateStr = date.toLocaleDateString('en-GB', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
  }

  return {
    dateStr,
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
    if (fuCat === 'COMPLETED' || item.status === 'SUCCESS') {
      return { Icon: CheckCircle2, boxClass: 'bg-green-50 border-green-200 text-[#16A34A]' };
    }
    return { Icon: CalendarClock, boxClass: 'bg-amber-50 border-amber-200 text-[#F59E0B]' };
  }

  if (item.meta?.priority === 'HIGH') {
    return { Icon: Flame, boxClass: 'bg-green-50 border-green-200 text-[#16A34A]' };
  }
  return { Icon: Award, boxClass: 'bg-[#EFF6FF] border-blue-200 text-[#2563EB]' };
}

function getRowHighlightClasses(item) {
  if (item.category === 'FOLLOW_UP') {
    const fuCat = item.meta?.followUpCategory;
    if (fuCat === 'OVERDUE') {
      return 'bg-red-50/75 border-red-200 hover:bg-red-50';
    }
    if (fuCat !== 'COMPLETED') {
      return 'bg-amber-50/75 border-amber-200 hover:bg-amber-50';
    }
  }

  return 'bg-[#EFF6FF]/60 border-blue-200 hover:bg-[#EFF6FF]';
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

  if (item.category === 'FOLLOW_UP') {
    const cat = item.meta?.followUpCategory;
    if (cat === 'OVERDUE') {
      return { label: 'Overdue', className: 'bg-red-50 text-[#DC2626] border-red-200' };
    }
    if (cat === 'COMPLETED') {
      return { label: 'Completed', className: 'bg-green-50 text-[#16A34A] border-green-200' };
    }
    return { label: 'Upcoming Reminder', className: 'bg-amber-50 text-amber-700 border-amber-200' };
  }

  const q = item.meta?.qualificationStatus || 'QUALIFIED';
  return {
    label: q === 'QUALIFIED' ? 'Qualified' : q.replace(/_/g, ' '),
    className:
      q === 'QUALIFIED'
        ? 'bg-green-50 text-[#16A34A] border-green-200'
        : 'bg-amber-50 text-amber-700 border-amber-200',
  };
}

function NotificationItemRow({ item, nowMs, onSelect, onMarkRead, markingId }) {
  const badge = getBadgeInfo(item);
  const { Icon, boxClass } = getNotificationIcon(item);
  const rowHighlight = getRowHighlightClasses(item);
  const meta = item.meta || {};
  const isFollowUp = item.category === 'FOLLOW_UP';
  const isDraft = item.category === 'OUTREACH';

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
      className={`group flex items-start justify-between gap-2.5 px-3 py-2.5 rounded-xl border transition-colors cursor-pointer ${rowHighlight}`}
    >
      <div className="flex items-start gap-2.5 min-w-0 flex-1">
        <div
          className={`h-8 w-8 rounded-lg border flex items-center justify-center shrink-0 mt-0.5 ${boxClass}`}
        >
          <Icon className="h-3.5 w-3.5" />
        </div>

        <div className="min-w-0 flex-1 space-y-0.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className="h-1.5 w-1.5 rounded-full bg-[#2563EB] shrink-0"
              title="Unread notification"
            />
            <p className="text-xs font-semibold text-[#0F172A] group-hover:text-[#2563EB] truncate">
              {item.title}
            </p>
            {isFollowUp && meta.isReminder && meta.followUpCategory !== 'COMPLETED' && (
              <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-amber-100 text-amber-800 border border-amber-200">
                <Clock className="h-2.5 w-2.5" />
                Reminder
              </span>
            )}
          </div>

          {isFollowUp ? (
            <div className="text-[11px] text-[#334155] space-y-0.5">
              <p className="font-medium text-[#0F172A]">
                Business: {meta.businessName || item.relatedName}
              </p>
              {meta.contactPerson && (
                <p className="inline-flex items-center gap-1 text-[#334155]">
                  <User className="h-3 w-3 text-[#64748B]" />
                  Lead: {meta.contactPerson}
                </p>
              )}
              {(fuDate || meta.scheduledDate) && (
                <p>
                  Follow-up Date: <span className="font-medium text-[#0F172A]">{fuDate || meta.scheduledDate}</span>{' '}
                  • Follow-up Time: <span className="font-medium text-[#0F172A]">{fuTime || meta.scheduledTime}</span>
                </p>
              )}
              {liveRemaining && (
                <p
                  className={`font-semibold ${
                    meta.followUpCategory === 'OVERDUE'
                      ? 'text-[#DC2626]'
                      : 'text-[#F59E0B]'
                  }`}
                >
                  {liveRemaining}
                </p>
              )}
              {meta.notes && <p className="text-[#64748B] truncate">Reminder: {meta.notes}</p>}
              <p className="text-[#64748B]">Status: {meta.followUpStatus || item.status}</p>
            </div>
          ) : isDraft ? (
            <div className="text-[11px] text-[#64748B] space-y-0.5">
              {meta.subject && (
                <p className="font-medium text-[#334155] truncate">Subject: {meta.subject}</p>
              )}
              <p className="truncate">{item.description}</p>
              <p>
                {meta.businessName || item.relatedName} •{' '}
                {formatDateTime(meta.createdAt || meta.activityAt || item.occurredAt)}
              </p>
            </div>
          ) : (
            <div className="text-[11px] text-[#64748B] space-y-0.5">
              <p className="truncate">{item.description}</p>
              <p>
                {meta.businessName || item.relatedName}
                {meta.leadScore !== undefined ? ` • Score: ${meta.leadScore}/100` : ''} •{' '}
                {formatDateTime(meta.activityAt || item.occurredAt)}
              </p>
            </div>
          )}
        </div>
      </div>

      <div className="flex flex-col items-end gap-1.5 shrink-0">
        <div className="flex items-center gap-1">
          <span
            className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold border whitespace-nowrap ${badge.className}`}
          >
            {badge.label}
          </span>
          <ArrowUpRight className="h-3 w-3 text-[#64748B] opacity-0 group-hover:opacity-100 transition-opacity" />
        </div>

        <button
          type="button"
          disabled={markingId === item.id}
          onClick={(e) => {
            e.stopPropagation();
            onMarkRead(item.id);
          }}
          className="inline-flex items-center gap-1 rounded-md border border-[#E2E8F0] bg-white hover:bg-[#EFF6FF] hover:border-blue-200 hover:text-[#2563EB] px-1.5 py-0.5 text-[10px] font-medium text-[#334155] transition-colors disabled:opacity-50"
        >
          <Check className="h-2.5 w-2.5" />
          {markingId === item.id ? 'Reading...' : 'Mark read'}
        </button>
      </div>
    </div>
  );
}

export default function QuickActivitySection({ refreshTrigger, variant = 'navbar' }) {
  const { user, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const containerRef = useRef(null);
  const fetchSeqRef = useRef(0);
  const inFlightReadIdsRef = useRef(new Set());

  const [panelOpen, setPanelOpen] = useState(false);
  const [expandedCategories, setExpandedCategories] = useState({
    OUTREACH: false,
    LEAD: false,
    FOLLOW_UP: false,
  });

  const [items, setItems] = useState([]);
  const [counts, setCounts] = useState({
    unread: 0,
    unreadByCategory: { OUTREACH: 0, FOLLOW_UP: 0, LEAD: 0 },
  });
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [markingId, setMarkingId] = useState('');
  const [markingCategory, setMarkingCategory] = useState('');
  const [markingAll, setMarkingAll] = useState(false);
  const [apiError, setApiError] = useState('');

  async function fetchNotifications(silent = false) {
    if (authLoading || !user) return;
    const reqSeq = ++fetchSeqRef.current;
    if (!silent) setLoading(true);
    else setRefreshing(true);

    try {
      const data = await getActivities({ limit: 100, unreadOnly: true });
      if (reqSeq !== fetchSeqRef.current) return;
      const unreadItems = (data.items || []).filter((it) => !it.isRead);
      setItems(unreadItems);
      if (data.counts) {
        setCounts({
          unread: data.counts.unread || 0,
          unreadByCategory: data.counts.unreadByCategory || {
            OUTREACH: unreadItems.filter((it) => it.category === 'OUTREACH').length,
            FOLLOW_UP: unreadItems.filter((it) => it.category === 'FOLLOW_UP').length,
            LEAD: unreadItems.filter((it) => it.category === 'LEAD').length,
          },
        });
      }
      setNowMs(Date.now());
      setApiError('');
    } catch (err) {
      if (reqSeq !== fetchSeqRef.current) return;
      setApiError(extractApiError(err, 'Unable to load notifications.'));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }

  useEffect(() => {
    if (authLoading || !user) return;
    fetchNotifications(false);
  }, [authLoading, user?.id, refreshTrigger]);

  useEffect(() => {
    if (authLoading || !user) return;
    const apiTimer = setInterval(() => fetchNotifications(true), 20000);
    const clockTimer = setInterval(() => setNowMs(Date.now()), 30000);
    return () => {
      clearInterval(apiTimer);
      clearInterval(clockTimer);
    };
  }, [authLoading, user?.id]);

  useEffect(() => {
    if (!panelOpen) return undefined;
    function handleOutside(event) {
      if (containerRef.current && !containerRef.current.contains(event.target)) {
        setPanelOpen(false);
      }
    }
    function handleEscape(event) {
      if (event.key === 'Escape') {
        setPanelOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [panelOpen]);

  const grouped = useMemo(() => {
    const emailItems = items.filter((it) => it.category === 'OUTREACH' && !it.isRead);
    const leadItems = items.filter((it) => it.category === 'LEAD' && !it.isRead);
    const followUpOrder = {
      OVERDUE: 0,
      REMINDER_DUE: 1,
      COMPLETED: 2,
    };
    const followUpItems = items
      .filter((it) => it.category === 'FOLLOW_UP' && !it.isRead)
      .sort((a, b) => {
        const oa = followUpOrder[a.meta?.followUpCategory] ?? 9;
        const ob = followUpOrder[b.meta?.followUpCategory] ?? 9;
        if (oa !== ob) return oa - ob;
        return new Date(a.meta?.dueAt || a.occurredAt) - new Date(b.meta?.dueAt || b.occurredAt);
      });
    return { emailItems, leadItems, followUpItems };
  }, [items]);

  async function handleMarkRead(id) {
    if (!id || inFlightReadIdsRef.current.has(id)) return false;
    const existing = items.find((it) => it.id === id);
    if (!existing || existing.isRead) return true;

    inFlightReadIdsRef.current.add(id);
    setMarkingId(id);
    try {
      const updated = await markActivityAsRead(id);
      fetchSeqRef.current += 1;
      setItems((prev) => prev.filter((it) => it.id !== id));
      setCounts((prev) => {
        const nextCat = existing.category;
        const prevByCat = prev.unreadByCategory || { OUTREACH: 0, FOLLOW_UP: 0, LEAD: 0 };
        const fallbackByCat = {
          ...prevByCat,
          [nextCat]: Math.max(0, (prevByCat[nextCat] || 0) - 1),
        };
        return {
          unread:
            typeof updated?.unreadCount === 'number'
              ? updated.unreadCount
              : Math.max(0, (prev.unread || 0) - 1),
          unreadByCategory: updated?.unreadByCategory || fallbackByCat,
        };
      });
      setApiError('');
      return true;
    } catch (err) {
      setApiError(extractApiError(err, 'Failed to mark notification as read.'));
      return false;
    } finally {
      inFlightReadIdsRef.current.delete(id);
      setMarkingId('');
    }
  }

  async function handleMarkCategoryRead(categoryKey) {
    if (!categoryKey || markingCategory) return;
    setMarkingCategory(categoryKey);
    try {
      const res = await markAllActivitiesAsRead(categoryKey);
      fetchSeqRef.current += 1;
      setItems((prev) => prev.filter((it) => it.category !== categoryKey));
      setCounts((prev) => {
        const prevByCat = prev.unreadByCategory || { OUTREACH: 0, FOLLOW_UP: 0, LEAD: 0 };
        const removed = prevByCat[categoryKey] || 0;
        return {
          unread:
            typeof res?.unreadCount === 'number'
              ? res.unreadCount
              : Math.max(0, (prev.unread || 0) - removed),
          unreadByCategory: res?.unreadByCategory || { ...prevByCat, [categoryKey]: 0 },
        };
      });
      setExpandedCategories((prev) => ({ ...prev, [categoryKey]: false }));
      setApiError('');
    } catch (err) {
      setApiError(extractApiError(err, 'Failed to mark category notifications as read.'));
    } finally {
      setMarkingCategory('');
    }
  }

  async function handleMarkAllRead() {
    if (markingAll) return;
    setMarkingAll(true);
    try {
      const res = await markAllActivitiesAsRead();
      fetchSeqRef.current += 1;
      setItems([]);
      setCounts({
        unread: typeof res?.unreadCount === 'number' ? res.unreadCount : 0,
        unreadByCategory: res?.unreadByCategory || { OUTREACH: 0, FOLLOW_UP: 0, LEAD: 0 },
      });
      setExpandedCategories({ OUTREACH: false, LEAD: false, FOLLOW_UP: false });
      setApiError('');
    } catch (err) {
      setApiError(extractApiError(err, 'Failed to mark notifications as read.'));
    } finally {
      setMarkingAll(false);
    }
  }

  async function handleSelectNotification(item) {
    if (!item.isRead && item.id) {
      const ok = await handleMarkRead(item.id);
      if (!ok) return;
    }
    setPanelOpen(false);
    if (item.targetRoute) {
      navigate(item.targetRoute);
    }
  }

  function handleToggleBell() {
    if (panelOpen) {
      setPanelOpen(false);
      return;
    }
    setExpandedCategories({ OUTREACH: false, LEAD: false, FOLLOW_UP: false });
    setPanelOpen(true);
    fetchNotifications(true);
  }

  function toggleCategory(key) {
    setExpandedCategories((prev) => ({ ...prev, [key]: !prev[key] }));
  }

  const emailUnreadCount = counts.unreadByCategory?.OUTREACH ?? grouped.emailItems.length;
  const leadUnreadCount = counts.unreadByCategory?.LEAD ?? grouped.leadItems.length;
  const followUpUnreadCount = counts.unreadByCategory?.FOLLOW_UP ?? grouped.followUpItems.length;

  const emailWaiting = grouped.emailItems.filter((e) => e.meta?.draftStatus === 'DRAFT').length;
  const emailSent = grouped.emailItems.filter((e) => e.meta?.draftStatus === 'SENT').length;
  const emailFailed = grouped.emailItems.filter((e) => e.status === 'FAILED').length;

  const highLeads = grouped.leadItems.filter((l) => l.meta?.priority === 'HIGH').length;

  const fuOverdue = grouped.followUpItems.filter(
    (f) => f.meta?.followUpCategory === 'OVERDUE'
  ).length;
  const fuDueSoonReminders = grouped.followUpItems.filter(
    (f) => f.meta?.followUpCategory === 'REMINDER_DUE'
  ).length;

  const hasAnyUnread =
    counts.unread > 0 || emailUnreadCount > 0 || leadUnreadCount > 0 || followUpUnreadCount > 0;

  const dropdownPanel = panelOpen && (
    <div
      id="navbar-notification-panel"
      className="fixed sm:absolute right-4 left-4 sm:left-auto sm:right-0 top-[68px] sm:top-auto sm:mt-2 sm:w-[430px] z-40 bg-white rounded-2xl border border-[#E2E8F0] shadow-xl overflow-hidden"
    >
      <div className="px-4 py-3 border-b border-[#E2E8F0] bg-[#F8FAFC] flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="text-xs font-bold text-[#0F172A]">Notifications</span>
          {counts.unread > 0 && (
            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[#EFF6FF] text-[#2563EB] border border-blue-200 tabular-nums">
              {counts.unread} unread
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => fetchNotifications(true)}
            disabled={refreshing}
            className="inline-flex items-center gap-1 rounded-lg border border-[#E2E8F0] bg-white hover:bg-slate-50 px-2 py-1 text-[11px] font-medium text-[#334155]"
            title="Refresh notifications"
          >
            <RefreshCw className={`h-3 w-3 ${refreshing ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          {counts.unread > 0 && (
            <button
              type="button"
              onClick={handleMarkAllRead}
              disabled={markingAll}
              className="inline-flex items-center gap-1 rounded-lg border border-[#E2E8F0] bg-white hover:bg-[#EFF6FF] hover:text-[#2563EB] px-2 py-1 text-[11px] font-medium text-[#334155]"
            >
              <CheckCheck className="h-3 w-3 text-[#2563EB]" />
              {markingAll ? 'Marking...' : 'Mark all as read'}
            </button>
          )}
          <button
            type="button"
            onClick={() => setPanelOpen(false)}
            aria-label="Close notifications"
            className="p-1 rounded-lg text-[#64748B] hover:bg-slate-200/70 hover:text-[#0F172A]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {apiError && (
        <p className="px-4 py-2 text-xs text-[#DC2626] bg-red-50 border-b border-red-100">
          {apiError}
        </p>
      )}

      <div className="max-h-[70vh] sm:max-h-[440px] overflow-y-auto divide-y divide-[#E2E8F0]">
        {loading && items.length === 0 ? (
          <p className="px-4 py-6 text-center text-xs text-[#64748B]">
            Checking for new notifications...
          </p>
        ) : !hasAnyUnread ? (
          <div className="px-4 py-8 text-center space-y-1.5">
            <div className="mx-auto h-9 w-9 rounded-full bg-[#F8FAFC] border border-[#E2E8F0] text-[#64748B] flex items-center justify-center">
              <Bell className="h-4 w-4" />
            </div>
            <p className="text-xs font-semibold text-[#0F172A]">No new notifications</p>
            <p className="text-[11px] text-[#64748B]">
              You&apos;re all caught up on emails, qualified leads, and follow-ups.
            </p>
          </div>
        ) : (
          <>
            {/* 1. Email Notifications (shown only when unread > 0) */}
            {emailUnreadCount > 0 && (
              <div>
                <div className="w-full px-4 py-3 flex items-center justify-between gap-2 hover:bg-[#F8FAFC] transition-colors">
                  <button
                    type="button"
                    onClick={() => toggleCategory('OUTREACH')}
                    aria-expanded={expandedCategories.OUTREACH}
                    className="flex-1 flex items-center justify-between gap-2.5 min-w-0 text-left"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="h-8 w-8 rounded-lg bg-[#EFF6FF] text-[#2563EB] flex items-center justify-center shrink-0">
                        <Mail className="h-4 w-4" />
                      </span>
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-[#0F172A]">
                          {emailUnreadCount} New Email{' '}
                          {emailUnreadCount === 1 ? 'Update' : 'Updates'}
                        </p>
                        <p className="text-[11px] text-[#64748B] truncate">
                          {emailWaiting} pending • {emailSent} sent • {emailFailed} failed
                        </p>
                      </div>
                    </div>
                    {expandedCategories.OUTREACH ? (
                      <ChevronDown className="h-4 w-4 text-[#64748B] shrink-0" />
                    ) : (
                      <ChevronRight className="h-4 w-4 text-[#64748B] shrink-0" />
                    )}
                  </button>

                  <button
                    type="button"
                    disabled={markingCategory === 'OUTREACH'}
                    onClick={() => handleMarkCategoryRead('OUTREACH')}
                    className="text-[10px] font-semibold text-[#2563EB] hover:underline px-1.5 py-1 rounded shrink-0 disabled:opacity-50"
                    title="Mark all email notifications as read"
                  >
                    {markingCategory === 'OUTREACH' ? 'Clearing...' : 'Mark read'}
                  </button>
                </div>

                {expandedCategories.OUTREACH && (
                  <div className="px-4 pb-3 space-y-2">
                    {grouped.emailItems.map((item) => (
                      <NotificationItemRow
                        key={item.id}
                        item={item}
                        nowMs={nowMs}
                        onSelect={handleSelectNotification}
                        onMarkRead={handleMarkRead}
                        markingId={markingId}
                      />
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* 2. Qualified Lead Notifications (shown only when unread > 0) */}
            {leadUnreadCount > 0 && (
              <div>
                <div className="w-full px-4 py-3 flex items-center justify-between gap-2 hover:bg-[#F8FAFC] transition-colors">
                  <button
                    type="button"
                    onClick={() => toggleCategory('LEAD')}
                    aria-expanded={expandedCategories.LEAD}
                    className="flex-1 flex items-center justify-between gap-2.5 min-w-0 text-left"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="h-8 w-8 rounded-lg bg-green-50 text-[#16A34A] flex items-center justify-center shrink-0">
                        <Users className="h-4 w-4" />
                      </span>
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-[#0F172A]">
                          {leadUnreadCount} New Qualified{' '}
                          {leadUnreadCount === 1 ? 'Lead' : 'Leads'}
                        </p>
                        <p className="text-[11px] text-[#64748B] truncate">
                          {highLeads} high-priority • Click to view new qualified businesses
                        </p>
                      </div>
                    </div>
                    {expandedCategories.LEAD ? (
                      <ChevronDown className="h-4 w-4 text-[#64748B] shrink-0" />
                    ) : (
                      <ChevronRight className="h-4 w-4 text-[#64748B] shrink-0" />
                    )}
                  </button>

                  <button
                    type="button"
                    disabled={markingCategory === 'LEAD'}
                    onClick={() => handleMarkCategoryRead('LEAD')}
                    className="text-[10px] font-semibold text-[#2563EB] hover:underline px-1.5 py-1 rounded shrink-0 disabled:opacity-50"
                    title="Mark all qualified lead notifications as read"
                  >
                    {markingCategory === 'LEAD' ? 'Clearing...' : 'Mark read'}
                  </button>
                </div>

                {expandedCategories.LEAD && (
                  <div className="px-4 pb-3 space-y-2">
                    {grouped.leadItems.map((item) => (
                      <NotificationItemRow
                        key={item.id}
                        item={item}
                        nowMs={nowMs}
                        onSelect={handleSelectNotification}
                        onMarkRead={handleMarkRead}
                        markingId={markingId}
                      />
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* 3. Follow-up Notifications (shown only when unread > 0) */}
            {followUpUnreadCount > 0 && (
              <div>
                <div className="w-full px-4 py-3 flex items-center justify-between gap-2 hover:bg-[#F8FAFC] transition-colors">
                  <button
                    type="button"
                    onClick={() => toggleCategory('FOLLOW_UP')}
                    aria-expanded={expandedCategories.FOLLOW_UP}
                    className="flex-1 flex items-center justify-between gap-2.5 min-w-0 text-left"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`h-8 w-8 rounded-lg flex items-center justify-center shrink-0 ${
                          fuOverdue > 0
                            ? 'bg-red-50 text-[#DC2626]'
                            : 'bg-amber-50 text-[#F59E0B]'
                        }`}
                      >
                        <CalendarClock className="h-4 w-4" />
                      </span>
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-[#0F172A]">
                          {followUpUnreadCount} New Follow-up
                          {followUpUnreadCount === 1 ? '' : 's'}
                        </p>
                        <p className="text-[11px] text-[#64748B] truncate">
                          Due soon reminders: {fuDueSoonReminders} • Overdue: {fuOverdue}
                        </p>
                      </div>
                    </div>
                    {expandedCategories.FOLLOW_UP ? (
                      <ChevronDown className="h-4 w-4 text-[#64748B] shrink-0" />
                    ) : (
                      <ChevronRight className="h-4 w-4 text-[#64748B] shrink-0" />
                    )}
                  </button>

                  <button
                    type="button"
                    disabled={markingCategory === 'FOLLOW_UP'}
                    onClick={() => handleMarkCategoryRead('FOLLOW_UP')}
                    className="text-[10px] font-semibold text-[#2563EB] hover:underline px-1.5 py-1 rounded shrink-0 disabled:opacity-50"
                    title="Mark all follow-up notifications as read"
                  >
                    {markingCategory === 'FOLLOW_UP' ? 'Clearing...' : 'Mark read'}
                  </button>
                </div>

                {expandedCategories.FOLLOW_UP && (
                  <div className="px-4 pb-3 space-y-2">
                    {grouped.followUpItems.map((item) => (
                      <NotificationItemRow
                        key={item.id}
                        item={item}
                        nowMs={nowMs}
                        onSelect={handleSelectNotification}
                        onMarkRead={handleMarkRead}
                        markingId={markingId}
                      />
                    ))}
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );

  if (variant === 'navbar') {
    return (
      <div ref={containerRef} className="relative">
        <button
          type="button"
          onClick={handleToggleBell}
          aria-expanded={panelOpen}
          aria-controls="navbar-notification-panel"
          aria-label="Notifications"
          title="Notifications"
          className="relative h-9 w-9 rounded-xl border border-[#E2E8F0] bg-white hover:bg-slate-50 text-[#64748B] hover:text-[#0F172A] flex items-center justify-center transition-colors"
        >
          <Bell className="h-4 w-4" />
          {counts.unread > 0 && (
            <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[#2563EB] text-white text-[10px] font-bold flex items-center justify-center shadow-sm tabular-nums">
              {counts.unread > 99 ? '99+' : counts.unread}
            </span>
          )}
        </button>

        {dropdownPanel}
      </div>
    );
  }

  return null;
}
