import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  Search,
  History,
  Building2,
  Users,
  Mail,
  CalendarClock,
  BarChart3,
  Settings,
  User,
  LogOut,
  Menu,
  X,
  MapPin,
  Bell,
  PanelLeftClose,
  PanelLeftOpen,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  getActivities,
  markActivityAsRead,
  markAllActivitiesAsRead,
} from '../api/activitiesApi';
import appLogo from '../assets/logo.jpg';

const NAV_ITEMS = [
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/find-leads', label: 'Find Leads', icon: Search },
  { to: '/search-history', label: 'Search History', icon: History },
  { to: '/businesses', label: 'All Businesses', icon: Building2 },
  { to: '/leads', label: 'Qualified Leads', icon: Users },
  { to: '/outreach', label: 'Email Drafts', icon: Mail },
  { to: '/follow-ups', label: 'Follow-ups', icon: CalendarClock },
  { to: '/analytics', label: 'Analytics', icon: BarChart3 },
  { to: '/settings', label: 'Settings', icon: Settings },
  { to: '/profile', label: 'Profile', icon: User },
];

function getInitials(name, email) {
  const source = (name || email || 'U').trim();
  const parts = source.split(/\s+/);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

export default function Layout() {
  const { user, loading: authLoading, logout, isTestingMode } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [quickAlerts, setQuickAlerts] = useState([]);
  const [unreadAlerts, setUnreadAlerts] = useState(0);

  const activeNav = NAV_ITEMS.find((item) => location.pathname.startsWith(item.to));

  async function refreshNavbarAlerts() {
    if (authLoading || !user) return;
    try {
      const data = await getActivities({ limit: 5 });
      setQuickAlerts(data.items || []);
      setUnreadAlerts(data.counts?.unread ?? 0);
    } catch {
      // Keep existing navbar usable even if backend is offline
    }
  }

  useEffect(() => {
    if (authLoading || !user) return;
    refreshNavbarAlerts();
    const timer = setInterval(refreshNavbarAlerts, 20000);
    return () => clearInterval(timer);
  }, [authLoading, user?.id]);

  async function handleNavbarAlertClick(item) {
    setNotificationsOpen(false);
    if (!item.isRead && item.id) {
      markActivityAsRead(item.id)
        .then(() => {
          setQuickAlerts((prev) => prev.map((a) => (a.id === item.id ? { ...a, isRead: true } : a)));
          setUnreadAlerts((c) => Math.max(0, c - 1));
        })
        .catch(() => {});
    }
    if (item.targetRoute) {
      navigate(item.targetRoute);
    }
  }

  async function handleNavbarMarkAllRead() {
    try {
      await markAllActivitiesAsRead();
      setQuickAlerts((prev) => prev.map((a) => ({ ...a, isRead: true })));
      setUnreadAlerts(0);
    } catch {
      // Ignore transient error
    }
  }

  function handleLogout() {
    logout();
    navigate('/login');
  }

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#334155] flex">
      {mobileOpen && (
        <div
          className="fixed inset-0 bg-slate-900/40 backdrop-blur-[1px] z-30 lg:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      <aside
        className={`fixed lg:sticky lg:top-0 lg:h-screen inset-y-0 left-0 z-40 bg-[#0F172A] border-r border-[#1E3A5F] text-[#CBD5E1] flex flex-col transition-all duration-200 ${
          collapsed ? 'lg:w-20 w-64' : 'w-64'
        } ${mobileOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'}`}
      >
        <div
          className={`h-16 px-4 border-b border-[#1E3A5F] flex items-center ${
            collapsed ? 'lg:justify-center justify-between' : 'justify-between'
          }`}
        >
          <Link
            to="/dashboard"
            className="flex items-center gap-3 min-w-0"
            onClick={() => setMobileOpen(false)}
          >
            <img
              src={appLogo}
              alt="Lite Code Google Lead Scraper"
              className="h-9 w-9 rounded-full object-cover bg-white border border-white/20 shadow-[0_2px_10px_rgba(59,130,246,0.35)] shrink-0"
            />
            {!collapsed && (
              <div className="min-w-0">
                <p className="text-sm font-bold text-white leading-tight truncate">
                  MapLead AI
                </p>
                <p className="text-[11px] font-medium text-[#93C5FD] truncate">
                  Lead Discovery &amp; CRM
                </p>
              </div>
            )}
          </Link>

          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="lg:hidden p-1.5 rounded-lg text-[#94A3B8] hover:bg-[#1E3A5F] hover:text-white transition-colors"
            aria-label="Close navigation"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {!collapsed && (
            <p className="px-3 pt-1 pb-2 text-[10px] font-semibold uppercase tracking-wider text-[#94A3B8]">
              Workspace
            </p>
          )}
          {NAV_ITEMS.map(({ to, label, icon: Icon }, idx) => (
            <div key={to}>
              {idx === 8 && (
                <div className="my-2.5 pt-2.5 border-t border-[#1E3A5F]">
                  {!collapsed && (
                    <p className="px-3 pb-1.5 text-[10px] font-semibold uppercase tracking-wider text-[#94A3B8]">
                      Account
                    </p>
                  )}
                </div>
              )}
              <NavLink
                to={to}
                title={collapsed ? label : undefined}
                onClick={() => setMobileOpen(false)}
                className={({ isActive }) =>
                  `group flex items-center ${
                    collapsed ? 'lg:justify-center px-3' : 'px-3.5'
                  } gap-3 py-2.5 rounded-xl text-sm font-medium transition-colors duration-150 ${
                    isActive
                      ? 'bg-[#2563EB] text-white shadow-[0_2px_10px_rgba(37,99,235,0.35)]'
                      : 'text-[#CBD5E1] hover:bg-[#1E3A5F] hover:text-white'
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    <Icon
                      className={`h-[18px] w-[18px] shrink-0 transition-colors duration-150 ${
                        isActive ? 'text-white' : 'text-[#94A3B8] group-hover:text-white'
                      }`}
                    />
                    <span className={collapsed ? 'lg:hidden truncate' : 'truncate'}>{label}</span>
                  </>
                )}
              </NavLink>
            </div>
          ))}
        </nav>

        <div className="p-3 border-t border-[#1E3A5F] bg-[#0F172A] space-y-2">
          <button
            type="button"
            onClick={() => setCollapsed((prev) => !prev)}
            className={`hidden lg:flex w-full items-center ${
              collapsed ? 'justify-center px-2' : 'justify-between px-3.5'
            } py-2 rounded-xl text-xs font-medium text-[#CBD5E1] hover:bg-[#1E3A5F] hover:text-white transition-colors duration-150`}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {!collapsed && <span>Collapse sidebar</span>}
            {collapsed ? (
              <PanelLeftOpen className="h-4 w-4 shrink-0 text-[#94A3B8]" />
            ) : (
              <PanelLeftClose className="h-4 w-4 shrink-0 text-[#94A3B8]" />
            )}
          </button>

          {!collapsed ? (
            <div className="px-3 py-2.5 rounded-xl bg-[#1E3A5F]/40 border border-[#1E3A5F]">
              <p className="text-xs font-semibold text-white truncate">
                {user?.fullName || 'Account'}
              </p>
              <p className="text-[11px] text-[#94A3B8] truncate">{user?.email}</p>
            </div>
          ) : (
            <div
              className="hidden lg:flex mx-auto h-9 w-9 rounded-xl bg-[#1E3A5F]/40 border border-[#1E3A5F] text-white items-center justify-center text-xs font-bold"
              title={user?.fullName || user?.email || 'Account'}
            >
              {getInitials(user?.fullName, user?.email)}
            </div>
          )}

          <button
            type="button"
            onClick={handleLogout}
            title={collapsed ? 'Logout' : undefined}
            className={`w-full flex items-center ${
              collapsed ? 'lg:justify-center px-3' : 'px-3.5'
            } gap-3 py-2.5 rounded-xl text-sm font-medium text-red-400 hover:bg-red-500/15 hover:text-red-300 transition-colors duration-150`}
          >
            <LogOut className="h-4 w-4 shrink-0" />
            <span className={collapsed ? 'lg:hidden' : ''}>Logout</span>
          </button>
        </div>
      </aside>

      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-20 h-16 bg-white/95 backdrop-blur border-b border-[#E2E8F0] px-4 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 rounded-xl text-[#64748B] hover:bg-slate-100 hover:text-[#0F172A]"
              aria-label="Open navigation"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-[#0F172A] truncate">
                {activeNav?.label || 'MapLead AI'}
              </p>
              <p className="hidden sm:block text-[11px] text-[#64748B] truncate">
                MapLead AI — Automated Business Discovery, AI Qualification &amp; CRM
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {isTestingMode && (
              <span className="hidden sm:inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-700 border border-amber-200">
                Dev Testing Mode
              </span>
            )}

            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  const next = !notificationsOpen;
                  setNotificationsOpen(next);
                  if (next) refreshNavbarAlerts();
                }}
                className="relative h-9 w-9 rounded-xl border border-[#E2E8F0] bg-white hover:bg-slate-50 text-[#64748B] hover:text-[#0F172A] flex items-center justify-center transition-colors"
                aria-label="Quick alerts and activity"
                title="Quick activity notifications"
              >
                <Bell className="h-4 w-4" />
                {unreadAlerts > 0 && (
                  <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[#2563EB] text-white text-[10px] font-bold flex items-center justify-center shadow-sm">
                    {unreadAlerts > 99 ? '99+' : unreadAlerts}
                  </span>
                )}
              </button>

              {notificationsOpen && (
                <>
                  <div
                    className="fixed inset-0 z-10"
                    onClick={() => setNotificationsOpen(false)}
                  />
                  <div className="absolute right-0 mt-2 w-80 bg-white rounded-2xl border border-[#E2E8F0] shadow-card-hover p-2.5 z-20 space-y-1.5">
                    <div className="px-2 py-1 flex items-center justify-between">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
                        Quick Activity ({unreadAlerts} unread)
                      </p>
                      {unreadAlerts > 0 && (
                        <button
                          type="button"
                          onClick={handleNavbarMarkAllRead}
                          className="text-[11px] font-semibold text-[#2563EB] hover:underline"
                        >
                          Mark all read
                        </button>
                      )}
                    </div>

                    {quickAlerts.length > 0 ? (
                      <div className="space-y-1 max-h-72 overflow-y-auto">
                        {quickAlerts.map((item) => (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => handleNavbarAlertClick(item)}
                            className={`w-full text-left px-3 py-2 rounded-xl border transition-colors ${
                              item.isRead
                                ? 'bg-white border-transparent hover:bg-slate-50'
                                : 'bg-[#EFF6FF]/60 border-blue-100 hover:bg-[#EFF6FF]'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-semibold text-[#0F172A] truncate">
                                {item.title}
                              </span>
                              {!item.isRead && (
                                <span className="h-1.5 w-1.5 rounded-full bg-[#2563EB] shrink-0" />
                              )}
                            </div>
                            <p className="text-[11px] text-[#64748B] truncate mt-0.5">
                              {item.description}
                            </p>
                          </button>
                        ))}
                      </div>
                    ) : (
                      <div className="space-y-1">
                        <Link
                          to="/leads"
                          onClick={() => setNotificationsOpen(false)}
                          className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-[#0F172A] hover:bg-[#EFF6FF] hover:text-[#2563EB]"
                        >
                          <Users className="h-4 w-4 text-[#2563EB]" />
                          Review Qualified Leads
                        </Link>
                        <Link
                          to="/follow-ups"
                          onClick={() => setNotificationsOpen(false)}
                          className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-[#0F172A] hover:bg-[#EFF6FF] hover:text-[#2563EB]"
                        >
                          <CalendarClock className="h-4 w-4 text-[#F59E0B]" />
                          View Scheduled Follow-ups
                        </Link>
                        <Link
                          to="/outreach"
                          onClick={() => setNotificationsOpen(false)}
                          className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-[#0F172A] hover:bg-[#EFF6FF] hover:text-[#2563EB]"
                        >
                          <Mail className="h-4 w-4 text-[#16A34A]" />
                          Review Email Drafts
                        </Link>
                      </div>
                    )}

                    <div className="pt-1 border-t border-[#E2E8F0]">
                      <Link
                        to="/dashboard#quick-activity"
                        onClick={() => setNotificationsOpen(false)}
                        className="block text-center py-1.5 rounded-xl text-xs font-semibold text-[#2563EB] hover:bg-[#EFF6FF]"
                      >
                        View All Activity on Dashboard →
                      </Link>
                    </div>
                  </div>
                </>
              )}
            </div>

            <Link
              to="/profile"
              className="flex items-center gap-2.5 pl-1.5 pr-3 py-1 rounded-xl border border-[#E2E8F0] bg-white hover:bg-slate-50 transition-colors"
              title="Account Profile"
            >
              <div className="h-7 w-7 rounded-lg bg-[#2563EB] text-white flex items-center justify-center text-xs font-semibold">
                {getInitials(user?.fullName, user?.email)}
              </div>
              <span className="hidden md:block text-xs font-medium text-[#0F172A] max-w-[130px] truncate">
                {user?.fullName || 'Profile'}
              </span>
            </Link>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
