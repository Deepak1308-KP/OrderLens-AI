import React, { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { motion } from 'framer-motion'
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  Boxes,
  CheckCircle2,
  ClipboardList,
  Clock,
  Cpu,
  IndianRupee,
  RefreshCw,
  ScanLine,
  Sparkles,
} from 'lucide-react'
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { OrderStatusBadge } from '../components/StatusBadge'
import { useRealtime } from '../context/RealtimeContext'
import { api, formatCurrency, formatError } from '../lib/api'

function StatCard({ title, value, subtitle, icon: Icon, accent = 'emerald' }) {
  const accentMap = {
    emerald: 'bg-emerald-50 text-emerald-800 border-emerald-200/70',
    amber: 'bg-amber-50 text-amber-800 border-amber-200/70',
    sky: 'bg-sky-50 text-sky-800 border-sky-200/70',
    slate: 'bg-slate-100 text-slate-700 border-slate-200/70',
  }
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      className="bg-white rounded-2xl border border-slate-200/90 p-5 shadow-card hover:shadow-soft transition-shadow"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">{title}</p>
          <p className="text-2xl font-extrabold text-slate-900 mt-1.5 tracking-tight">{value}</p>
          {subtitle && <p className="text-xs text-slate-500 mt-1">{subtitle}</p>}
        </div>
        <div className={`h-10 w-10 rounded-xl border flex items-center justify-center shrink-0 ${accentMap[accent]}`}>
          <Icon className="h-5 w-5" />
        </div>
      </div>
    </motion.div>
  )
}

export default function DashboardPage() {
  const { lastEvent, connectionMode } = useRealtime()
  const [stats, setStats] = useState(null)
  const [recentOrders, setRecentOrders] = useState([])
  const [timeline, setTimeline] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const fetchDashboard = useCallback(async (silent = false) => {
    if (!silent) setLoading(true)
    setError('')
    try {
      const [statsRes, recentRes] = await Promise.all([
        api.get('/api/dashboard/stats'),
        api.get('/api/dashboard/recent-orders?limit=6'),
      ])
      setStats(statsRes.data)
      setRecentOrders(recentRes.data.recent_orders || [])
      setTimeline(recentRes.data.activity_timeline || [])
    } catch (err) {
      setError(formatError(err, 'Failed to load dashboard data.'))
    } finally {
      if (!silent) setLoading(false)
    }
  }, [])

  useEffect(() => {
    fetchDashboard(false)
  }, [fetchDashboard])

  useEffect(() => {
    if (!lastEvent) return
    fetchDashboard(true)
  }, [lastEvent, fetchDashboard])

  if (loading) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="h-24 rounded-2xl bg-white border border-slate-200" />
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {[...Array(4)].map((_, i) => (
            <div key={i} className="h-28 rounded-2xl bg-white border border-slate-200" />
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 h-80 rounded-2xl bg-white border border-slate-200" />
          <div className="h-80 rounded-2xl bg-white border border-slate-200" />
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="bg-white rounded-2xl border border-slate-200/90 p-5 sm:p-6 shadow-card flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-full">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-600 animate-pulse" />
            {connectionMode === 'websocket' ? 'Real-Time Sync Active' : 'Live Sync Active'}
          </div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 mt-2 tracking-tight">
            Operations Dashboard
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Live order throughput, handwritten scan pipeline, and catalogue inventory health.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            onClick={() => fetchDashboard(false)}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 px-3.5 py-2.5 text-xs font-semibold text-slate-700"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
          <Link
            to="/scan"
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-900 hover:bg-emerald-800 text-white px-4 py-2.5 text-xs font-semibold shadow-sm"
          >
            <ScanLine className="h-4 w-4 text-emerald-300" />
            Scan Handwritten Order
          </Link>
        </div>
      </div>

      {error && (
        <div className="rounded-2xl bg-rose-50 border border-rose-200 p-4 text-sm text-rose-700 flex items-center justify-between">
          <span>{error}</span>
          <button onClick={() => fetchDashboard(false)} className="font-semibold underline">
            Retry
          </button>
        </div>
      )}

      {/* Primary KPIs */}
      {stats && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <StatCard
              title="Total Orders"
              value={stats.total_orders}
              subtitle={`${stats.orders_today} created today`}
              icon={ClipboardList}
              accent="emerald"
            />
            <StatCard
              title="Pending Review"
              value={stats.pending_orders}
              subtitle={`${stats.processing_orders} AI job(s) processing`}
              icon={Clock}
              accent="amber"
            />
            <StatCard
              title="Confirmed & Packed"
              value={stats.confirmed_orders + stats.completed_orders}
              subtitle={`${stats.completed_orders} completed`}
              icon={CheckCircle2}
              accent="emerald"
            />
            <StatCard
              title="Order Revenue"
              value={formatCurrency(stats.total_revenue)}
              subtitle={`${formatCurrency(stats.revenue_today)} today`}
              icon={IndianRupee}
              accent="sky"
            />
          </div>

          {/* Secondary Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-white rounded-2xl border border-slate-200/90 p-4 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="h-9 w-9 rounded-xl bg-emerald-50 text-emerald-800 flex items-center justify-center">
                  <Boxes className="h-4 w-4" />
                </div>
                <div>
                  <div className="text-xs font-medium text-slate-500">Active Catalogue SKUs</div>
                  <div className="text-lg font-bold text-slate-900">{stats.total_products} products</div>
                </div>
              </div>
              <Link to="/catalogue" className="text-xs font-semibold text-emerald-800 hover:underline flex items-center gap-1">
                Manage <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200/90 p-4 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="h-9 w-9 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center">
                  <AlertTriangle className="h-4 w-4" />
                </div>
                <div>
                  <div className="text-xs font-medium text-slate-500">Low Stock Alerts (&lt;50)</div>
                  <div className="text-lg font-bold text-slate-900">{stats.low_stock_products} items</div>
                </div>
              </div>
              <Link to="/catalogue" className="text-xs font-semibold text-emerald-800 hover:underline flex items-center gap-1">
                Inspect <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200/90 p-4 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="h-9 w-9 rounded-xl bg-sky-50 text-sky-700 flex items-center justify-center">
                  <Cpu className="h-4 w-4" />
                </div>
                <div>
                  <div className="text-xs font-medium text-slate-500">AI Processing Queue</div>
                  <div className="text-lg font-bold text-slate-900">{stats.processing_orders} active</div>
                </div>
              </div>
              <Link to="/scan" className="text-xs font-semibold text-emerald-800 hover:underline flex items-center gap-1">
                Open Scanner <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>

          {/* Charts */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200/90 p-5 shadow-card">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h2 className="text-sm font-bold text-slate-900">7-Day Order Revenue Overview</h2>
                  <p className="text-xs text-slate-500">Confirmed & active order value across the last 7 days</p>
                </div>
              </div>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={stats.sales_trend}>
                    <defs>
                      <linearGradient id="emeraldGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#059669" stopOpacity={0.25} />
                        <stop offset="95%" stopColor="#059669" stopOpacity={0.0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                    <XAxis dataKey="date" tick={{ fontSize: 12, fill: '#64748b' }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fontSize: 12, fill: '#64748b' }} axisLine={false} tickLine={false} />
                    <Tooltip
                      formatter={(val, name) =>
                        name === 'revenue' ? [formatCurrency(val), 'Revenue'] : [val, 'Orders']
                      }
                      contentStyle={{
                        borderRadius: '12px',
                        border: '1px solid #e2e8f0',
                        fontSize: '12px',
                      }}
                    />
                    <Area
                      type="monotone"
                      dataKey="revenue"
                      stroke="#065f46"
                      strokeWidth={2.5}
                      fillOpacity={1}
                      fill="url(#emeraldGrad)"
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200/90 p-5 shadow-card">
              <div className="mb-4">
                <h2 className="text-sm font-bold text-slate-900">Catalogue Stock by Category</h2>
                <p className="text-xs text-slate-500">Product distribution across retail aisles</p>
              </div>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={stats.category_stats} layout="vertical" margin={{ left: 10, right: 12 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" horizontal={false} />
                    <XAxis type="number" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                    <YAxis
                      type="category"
                      dataKey="category"
                      width={110}
                      tick={{ fontSize: 11, fill: '#334155' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      contentStyle={{ borderRadius: '12px', border: '1px solid #e2e8f0', fontSize: '12px' }}
                    />
                    <Bar dataKey="product_count" name="Products" fill="#047857" radius={[0, 6, 6, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        </>
      )}

      {/* Recent Orders + Activity Timeline */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200/90 shadow-card overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold text-slate-900">Recent Orders</h2>
              <p className="text-xs text-slate-500">Automatically updates when orders are scanned or confirmed</p>
            </div>
            <Link to="/orders" className="text-xs font-semibold text-emerald-800 hover:underline">
              View All Orders
            </Link>
          </div>

          {recentOrders.length === 0 ? (
            <div className="p-10 text-center">
              <div className="h-12 w-12 rounded-2xl bg-emerald-50 text-emerald-800 flex items-center justify-center mx-auto mb-3">
                <Sparkles className="h-6 w-6" />
              </div>
              <h3 className="text-sm font-bold text-slate-900">No orders processed yet</h3>
              <p className="text-xs text-slate-500 max-w-sm mx-auto mt-1">
                Upload a handwritten shop order, snap one with your camera, or test immediately with our 8 built-in handwritten samples.
              </p>
              <Link
                to="/scan"
                className="inline-flex items-center gap-2 mt-4 rounded-xl bg-emerald-900 text-white px-4 py-2 text-xs font-semibold hover:bg-emerald-800"
              >
                <ScanLine className="h-3.5 w-3.5" />
                Start First Scan
              </Link>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wider text-slate-500 border-b border-slate-100">
                    <th className="py-3 px-4">Order #</th>
                    <th className="py-3 px-4">Customer</th>
                    <th className="py-3 px-4">Lines</th>
                    <th className="py-3 px-4">Total</th>
                    <th className="py-3 px-4">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {recentOrders.map((order) => (
                    <tr key={order.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 px-4 font-mono text-xs font-semibold text-emerald-900">
                        <Link to={`/orders/${order.id}`} className="hover:underline">
                          {order.order_number}
                        </Link>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-700">
                        {order.customer_name || <span className="text-slate-400">Walk-in Customer</span>}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600">{order.total_lines} items</td>
                      <td className="py-3 px-4 text-xs font-semibold text-slate-900">
                        {formatCurrency(order.total_amount)}
                      </td>
                      <td className="py-3 px-4">
                        <OrderStatusBadge status={order.status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/90 shadow-card overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 flex items-center gap-2">
            <Activity className="h-4 w-4 text-emerald-700" />
            <h2 className="text-sm font-bold text-slate-900">Order Activity Timeline</h2>
          </div>

          {timeline.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              Activity events will appear here as orders are verified and updated.
            </div>
          ) : (
            <div className="p-4 space-y-4 max-h-96 overflow-y-auto">
              {timeline.map((evt) => (
                <div key={evt.id} className="flex gap-3">
                  <div className="mt-1.5 h-2 w-2 rounded-full bg-emerald-600 shrink-0" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <Link
                        to={`/orders/${evt.order_id}`}
                        className="font-mono text-xs font-semibold text-emerald-900 hover:underline"
                      >
                        {evt.order_number}
                      </Link>
                      <span className="text-[11px] text-slate-400">
                        {new Date(evt.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 mt-0.5">{evt.description}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
