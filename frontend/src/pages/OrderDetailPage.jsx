import React, { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  Activity,
  ArrowLeft,
  CheckCircle2,
  Loader2,
  Printer,
  Trash2,
} from 'lucide-react'
import { OrderStatusBadge } from '../components/StatusBadge'
import { useAuth } from '../context/AuthContext'
import { useRealtime } from '../context/RealtimeContext'
import { api, formatCurrency, formatError, resolveMediaUrl } from '../lib/api'

const STATUS_ACTIONS = [
  { status: 'confirmed', label: 'Confirm Order' },
  { status: 'packed', label: 'Mark Packed' },
  { status: 'completed', label: 'Mark Completed' },
  { status: 'cancelled', label: 'Cancel Order' },
]

export default function OrderDetailPage() {
  const { orderId } = useParams()
  const navigate = useNavigate()
  const { user } = useAuth()
  const { lastEvent } = useRealtime()

  const [order, setOrder] = useState(null)
  const [loading, setLoading] = useState(true)
  const [updating, setUpdating] = useState(false)
  const [error, setError] = useState('')

  const fetchOrder = useCallback(async (silent = false) => {
    if (!silent) setLoading(true)
    setError('')
    try {
      const { data } = await api.get(`/api/orders/${orderId}`)
      setOrder(data)
    } catch (err) {
      setError(formatError(err, 'Order not found.'))
    } finally {
      if (!silent) setLoading(false)
    }
  }, [orderId])

  useEffect(() => {
    fetchOrder(false)
  }, [fetchOrder])

  useEffect(() => {
    if (lastEvent?.data?.order_id === Number(orderId)) {
      fetchOrder(true)
    }
  }, [lastEvent, orderId, fetchOrder])

  const handleStatusChange = async (newStatus) => {
    setUpdating(true)
    setError('')
    try {
      const { data } = await api.patch(`/api/orders/${orderId}/status`, { status: newStatus })
      setOrder(data)
    } catch (err) {
      setError(formatError(err, 'Failed to update status.'))
    } finally {
      setUpdating(false)
    }
  }

  const handleDelete = async () => {
    if (!window.confirm(`Permanently delete order ${order.order_number}?`)) return
    try {
      await api.delete(`/api/orders/${orderId}`)
      navigate('/orders')
    } catch (err) {
      setError(formatError(err, 'Failed to delete order.'))
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="h-7 w-7 animate-spin text-emerald-800" />
      </div>
    )
  }

  if (!order) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center">
        <p className="text-sm text-rose-700">{error || 'Order not found.'}</p>
        <Link to="/orders" className="inline-block mt-4 text-xs font-semibold text-emerald-800 underline">
          Back to Orders
        </Link>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div className="no-print flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Link
            to="/orders"
            className="p-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-600"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div>
            <div className="flex items-center gap-2.5">
              <h1 className="text-xl font-extrabold font-mono text-slate-900">{order.order_number}</h1>
              <OrderStatusBadge status={order.status} />
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Created {new Date(order.created_at).toLocaleString()}
              {order.confirmed_at && ` • Confirmed ${new Date(order.confirmed_at).toLocaleString()}`}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-700"
          >
            <Printer className="h-4 w-4" />
            Print Invoice
          </button>
          <button
            onClick={handleDelete}
            className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 px-3.5 py-2 text-xs font-semibold text-rose-700"
          >
            <Trash2 className="h-4 w-4" />
            Delete
          </button>
        </div>
      </div>

      {error && (
        <div className="no-print rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs text-rose-700">{error}</div>
      )}

      {/* Status Action Bar */}
      <div className="no-print bg-white rounded-2xl border border-slate-200/90 p-4 shadow-card flex flex-wrap items-center justify-between gap-3">
        <span className="text-xs font-semibold text-slate-600">Update Order Fulfillment Status:</span>
        <div className="flex flex-wrap gap-2">
          {STATUS_ACTIONS.map((act) => (
            <button
              key={act.status}
              disabled={updating || order.status === act.status}
              onClick={() => handleStatusChange(act.status)}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold border transition-colors disabled:opacity-40 ${
                act.status === 'cancelled'
                  ? 'border-rose-200 text-rose-700 hover:bg-rose-50'
                  : 'border-emerald-200 text-emerald-900 bg-emerald-50/60 hover:bg-emerald-100'
              }`}
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              {act.label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Printable Invoice Card */}
        <div className="lg:col-span-8 bg-white rounded-2xl border border-slate-200/90 p-6 sm:p-8 shadow-card space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-5 border-b border-slate-200">
            <div>
              <div className="text-lg font-extrabold text-emerald-950">OrderLens AI Invoice</div>
              <div className="text-xs text-slate-500 mt-0.5">{user?.shop_name || 'Retail Store'}</div>
              <div className="text-xs text-slate-500">{user?.email}</div>
            </div>
            <div className="sm:text-right">
              <div className="text-xs font-semibold text-slate-500 uppercase">Invoice Reference</div>
              <div className="font-mono text-sm font-bold text-slate-900">{order.order_number}</div>
              <div className="text-xs text-slate-500 mt-1">
                Customer: <span className="font-semibold text-slate-800">{order.customer_name || 'Walk-in Customer'}</span>
              </div>
              {order.customer_phone && <div className="text-xs text-slate-500">{order.customer_phone}</div>}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <th className="py-2.5 pr-3">#</th>
                  <th className="py-2.5 px-3">Product</th>
                  <th className="py-2.5 px-3">Size</th>
                  <th className="py-2.5 px-3 text-right">Qty</th>
                  <th className="py-2.5 px-3 text-right">Unit Price</th>
                  <th className="py-2.5 pl-3 text-right">Line Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {order.items.map((item) => (
                  <tr key={item.id}>
                    <td className="py-3 pr-3 font-mono text-slate-400">{item.line_number}</td>
                    <td className="py-3 px-3">
                      <div className="font-semibold text-slate-900">{item.product_name_snapshot}</div>
                      <div className="text-[11px] font-mono text-slate-400">
                        Slip: &ldquo;{item.original_text}&rdquo;
                      </div>
                    </td>
                    <td className="py-3 px-3 text-slate-600">{item.size_snapshot || '—'}</td>
                    <td className="py-3 px-3 text-right font-semibold">
                      {Number(item.quantity)} {item.unit || ''}
                    </td>
                    <td className="py-3 px-3 text-right font-mono">{formatCurrency(item.unit_price)}</td>
                    <td className="py-3 pl-3 text-right font-mono font-bold text-slate-900">
                      {formatCurrency(item.line_total)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="border-t border-slate-200 pt-4 flex flex-col items-end space-y-1.5 text-xs">
            <div className="flex justify-between w-full sm:w-64 text-slate-600">
              <span>Subtotal ({order.total_lines} lines)</span>
              <span className="font-mono font-semibold">{formatCurrency(order.subtotal)}</span>
            </div>
            {Number(order.discount_amount) > 0 && (
              <div className="flex justify-between w-full sm:w-64 text-emerald-700">
                <span>Discount</span>
                <span className="font-mono">-{formatCurrency(order.discount_amount)}</span>
              </div>
            )}
            <div className="flex justify-between w-full sm:w-64 text-base font-extrabold text-slate-900 pt-2 border-t border-slate-100">
              <span>Grand Total</span>
              <span className="font-mono text-emerald-900">{formatCurrency(order.total_amount)}</span>
            </div>
          </div>

          {order.shop_note && (
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs text-slate-600">
              <span className="font-semibold text-slate-800">Note: </span>
              {order.shop_note}
            </div>
          )}
        </div>

        {/* Right: Handwritten Image + Audit Trail */}
        <div className="no-print lg:col-span-4 space-y-6">
          {order.document_image_url && (
            <div className="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-card space-y-2.5">
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">Original Handwritten Slip</h2>
              <img
                src={resolveMediaUrl(order.document_image_url)}
                alt="Handwritten order slip"
                className="w-full rounded-xl border border-slate-200 object-contain max-h-72 bg-slate-50"
              />
            </div>
          )}

          <div className="bg-white rounded-2xl border border-slate-200/90 p-5 shadow-card space-y-4">
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Activity className="h-4 w-4 text-emerald-700" />
              Order Audit History
            </h2>
            <div className="space-y-3.5">
              {(order.activity_logs || []).map((log) => (
                <div key={log.id} className="flex gap-3 text-xs">
                  <div className="h-2 w-2 rounded-full bg-emerald-600 mt-1.5 shrink-0" />
                  <div>
                    <div className="font-semibold text-slate-800">{log.description}</div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      {new Date(log.created_at).toLocaleString()}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
