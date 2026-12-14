import React, { useEffect, useRef, useState } from 'react'
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import {
  Bell,
  Boxes,
  CheckCheck,
  ClipboardList,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Radio,
  ScanLine,
  Sun,
  UserCircle,
  X,
} from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { useRealtime } from '../context/RealtimeContext'

const NAV_ITEMS = [
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/scan', label: 'Scan Order', icon: ScanLine },
  { to: '/orders', label: 'Orders', icon: ClipboardList },
  { to: '/catalogue', label: 'Catalogue', icon: Boxes },
  { to: '/profile', label: 'Profile', icon: UserCircle },
]

export default function AppLayout() {
  const { user, logout } = useAuth()
  const { connectionMode, notifications, unreadCount, toasts, dismissToast, markAsRead, markAllRead } = useRealtime()
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [notifOpen, setNotifOpen] = useState(false)
  const [darkMode, setDarkMode] = useState(() => localStorage.getItem('orderlens_theme') === 'dark')
  const notifContainerRef = useRef(null)
  const navigate = useNavigate()

  useEffect(() => {
    const root = document.documentElement
    if (darkMode) {
      root.classList.add('dark')
      localStorage.setItem('orderlens_theme', 'dark')
    } else {
      root.classList.remove('dark')
      localStorage.setItem('orderlens_theme', 'light')
    }
  }, [darkMode])

  useEffect(() => {
    if (!notifOpen) return
    const handleClickOutside = (e) => {
      if (notifContainerRef.current && !notifContainerRef.current.contains(e.target)) {
        setNotifOpen(false)
      }
    }
    const handleEsc = (e) => {
      if (e.key === 'Escape') setNotifOpen(false)
    }
    document.addEventListener('mousedown', handleClickOutside)
    document.addEventListener('keydown', handleEsc)
    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
      document.removeEventListener('keydown', handleEsc)
    }
  }, [notifOpen])

  const handleCloseNotifications = () => {
    setNotifOpen(false)
  }

  const handleLogout = () => {
    logout()
    navigate('/login')
  }

  return (
    <div className="min-h-screen bg-[#F7F9F8] text-slate-900 flex">
      {/* Desktop Sidebar */}
      <aside className="no-print hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 bg-white border-r border-slate-200/80 z-30">
        <div className="h-16 px-5 flex items-center gap-3 border-b border-slate-100">
          <Link to="/dashboard" className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-xl bg-emerald-900 text-white flex items-center justify-center shadow-sm">
              <ScanLine className="h-5 w-5 text-emerald-300" />
            </div>
            <div>
              <div className="text-[15px] font-bold tracking-tight text-slate-900">OrderLens AI</div>
              <div className="text-[11px] font-medium text-emerald-700">Retail Order Intelligence</div>
            </div>
          </Link>
        </div>

        <div className="px-3 py-4 flex-1 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon
            return (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  `flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all ${
                    isActive
                      ? 'bg-emerald-900 text-white shadow-sm'
                      : 'text-slate-600 hover:bg-slate-100/80 hover:text-slate-900'
                  }`
                }
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </NavLink>
            )
          })}
        </div>

        <div className="p-4 border-t border-slate-100 space-y-3">
          <div className="flex items-center justify-between px-2.5 py-2 rounded-lg bg-slate-50 border border-slate-200/70">
            <div className="flex items-center gap-2 text-xs font-medium text-slate-600">
              <Radio
                className={`h-3.5 w-3.5 ${
                  connectionMode === 'websocket'
                    ? 'text-emerald-600 animate-pulse'
                    : connectionMode === 'polling'
                    ? 'text-amber-500'
                    : 'text-slate-400'
                }`}
              />
              <span>
                {connectionMode === 'websocket'
                  ? 'Live WebSocket'
                  : connectionMode === 'polling'
                  ? 'Polling Fallback'
                  : 'Offline'}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 px-2 py-1">
            <div className="h-9 w-9 rounded-full bg-emerald-100 text-emerald-900 font-bold text-sm flex items-center justify-center shrink-0">
              {(user?.full_name || 'U').charAt(0).toUpperCase()}
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-sm font-semibold text-slate-900 truncate">{user?.full_name}</div>
              <div className="text-xs text-slate-500 truncate">{user?.shop_name || user?.email}</div>
            </div>
            <button
              onClick={handleLogout}
              title="Sign out"
              className="p-2 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        {/* Top Bar */}
        <header className="no-print sticky top-0 z-20 h-16 bg-white/90 backdrop-blur-md border-b border-slate-200/80 px-4 sm:px-6 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 lg:hidden">
            <button
              onClick={() => setMobileMenuOpen(true)}
              className="p-2 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <Link to="/dashboard" className="flex items-center gap-2">
              <div className="h-8 w-8 rounded-lg bg-emerald-900 text-white flex items-center justify-center">
                <ScanLine className="h-4 w-4 text-emerald-300" />
              </div>
              <span className="font-bold text-slate-900 text-sm">OrderLens AI</span>
            </Link>
          </div>

          <div className="hidden lg:flex items-center gap-2 text-xs text-slate-500">
            <span className="inline-block h-2 w-2 rounded-full bg-emerald-500" />
            <span>{user?.shop_name ? `${user.shop_name} Workspace` : 'Order Processing Workspace'}</span>
          </div>

          <div className="flex items-center gap-2.5 ml-auto">
            <Link
              to="/scan"
              className="hidden sm:inline-flex items-center gap-2 rounded-xl bg-emerald-900 hover:bg-emerald-800 text-white px-3.5 py-2 text-xs font-semibold shadow-sm transition-colors"
            >
              <ScanLine className="h-3.5 w-3.5" />
              New Order Scan
            </Link>

            <button
              type="button"
              onClick={() => setDarkMode((v) => !v)}
              className="p-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 transition-colors"
              aria-label={darkMode ? 'Switch to light theme' : 'Switch to dark theme'}
              title={darkMode ? 'Light mode' : 'Dark mode'}
            >
              {darkMode ? <Sun className="h-4 w-4 text-amber-400" /> : <Moon className="h-4 w-4" />}
            </button>

            <div className="relative" ref={notifContainerRef}>
              <button
                onClick={() => setNotifOpen((v) => !v)}
                className="relative p-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 transition-colors"
                aria-label="Notifications"
              >
                <Bell className="h-4 w-4" />
                {unreadCount > 0 && (
                  <span className="absolute -top-1 -right-1 h-4 min-w-[16px] px-1 rounded-full bg-emerald-600 text-white text-[10px] font-bold flex items-center justify-center">
                    {unreadCount > 9 ? '9+' : unreadCount}
                  </span>
                )}
              </button>

              <AnimatePresence>
                {notifOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: 8, scale: 0.97 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 8, scale: 0.97 }}
                    className="absolute right-0 mt-2 w-80 sm:w-96 bg-white rounded-2xl border border-slate-200 shadow-xl overflow-hidden z-40"
                  >
                    <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-slate-900">Notifications</span>
                      <div className="flex items-center gap-2">
                        {unreadCount > 0 && (
                          <button
                            onClick={markAllRead}
                            className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 hover:text-emerald-900"
                          >
                            <CheckCheck className="h-3.5 w-3.5" />
                            Mark all read
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={handleCloseNotifications}
                          className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
                          aria-label="Close notifications"
                          title="Close"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                    <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
                      {notifications.length === 0 ? (
                        <div className="p-6 text-center text-xs text-slate-500">No notifications yet.</div>
                      ) : (
                        notifications.map((n) => (
                          <button
                            key={n.id}
                            onClick={() => markAsRead(n.id)}
                            className={`w-full text-left px-4 py-3 hover:bg-slate-50 transition-colors ${
                              n.is_read ? 'opacity-70' : 'bg-emerald-50/40'
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <span className="text-xs font-semibold text-slate-900">{n.title}</span>
                              {!n.is_read && <span className="h-2 w-2 rounded-full bg-emerald-600 mt-1 shrink-0" />}
                            </div>
                            <p className="text-xs text-slate-600 mt-0.5 line-clamp-2">{n.message}</p>
                          </button>
                        ))
                      )}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>
        </header>

        {/* Page Content */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 pb-24 lg:pb-8 max-w-7xl w-full mx-auto">
          <Outlet />
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav className="no-print lg:hidden fixed bottom-0 inset-x-0 bg-white border-t border-slate-200 z-30 flex items-center justify-around px-1 py-1.5">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon
          return (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) =>
                `flex flex-col items-center gap-0.5 px-2.5 py-1.5 rounded-xl text-[11px] font-medium ${
                  isActive ? 'text-emerald-900 bg-emerald-50 font-semibold' : 'text-slate-500'
                }`
              }
            >
              <Icon className="h-4 w-4" />
              <span>{item.label.split(' ')[0]}</span>
            </NavLink>
          )
        })}
      </nav>

      {/* Mobile Drawer */}
      <AnimatePresence>
        {mobileMenuOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-sm lg:hidden"
            onClick={() => setMobileMenuOpen(false)}
          >
            <motion.div
              initial={{ x: -280 }}
              animate={{ x: 0 }}
              exit={{ x: -280 }}
              transition={{ type: 'spring', damping: 28, stiffness: 280 }}
              className="w-72 h-full bg-white p-5 flex flex-col justify-between"
              onClick={(e) => e.stopPropagation()}
            >
              <div>
                <div className="flex items-center justify-between mb-6">
                  <div className="flex items-center gap-2.5">
                    <div className="h-8 w-8 rounded-lg bg-emerald-900 text-white flex items-center justify-center">
                      <ScanLine className="h-4 w-4 text-emerald-300" />
                    </div>
                    <span className="font-bold text-slate-900">OrderLens AI</span>
                  </div>
                  <button onClick={() => setMobileMenuOpen(false)} className="p-1.5 rounded-lg text-slate-500">
                    <X className="h-5 w-5" />
                  </button>
                </div>
                <div className="space-y-1">
                  {NAV_ITEMS.map((item) => {
                    const Icon = item.icon
                    return (
                      <NavLink
                        key={item.to}
                        to={item.to}
                        onClick={() => setMobileMenuOpen(false)}
                        className={({ isActive }) =>
                          `flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium ${
                            isActive ? 'bg-emerald-900 text-white' : 'text-slate-700 hover:bg-slate-100'
                          }`
                        }
                      >
                        <Icon className="h-4 w-4" />
                        <span>{item.label}</span>
                      </NavLink>
                    )
                  })}
                </div>
              </div>
              <button
                onClick={handleLogout}
                className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-sm font-medium text-rose-600 hover:bg-rose-50"
              >
                <LogOut className="h-4 w-4" />
                Sign Out
              </button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Live Toast Notifications */}
      <div className="no-print fixed bottom-20 lg:bottom-6 right-4 z-50 space-y-2 max-w-sm w-full pointer-events-none">
        <AnimatePresence>
          {toasts.map((toast) => (
            <motion.div
              key={toast.id}
              initial={{ opacity: 0, y: 16, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 12, scale: 0.96 }}
              className="pointer-events-auto bg-white border border-emerald-200 shadow-lg rounded-2xl p-3.5 flex items-start gap-3"
            >
              <div className="h-2.5 w-2.5 rounded-full bg-emerald-600 mt-1.5 shrink-0" />
              <div className="flex-1 min-w-0">
                <div className="text-xs font-bold text-slate-900">{toast.title}</div>
                {toast.message && <div className="text-xs text-slate-600 mt-0.5">{toast.message}</div>}
              </div>
              <button
                onClick={() => dismissToast(toast.id)}
                className="text-slate-400 hover:text-slate-600 p-0.5"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </div>
  )
}
