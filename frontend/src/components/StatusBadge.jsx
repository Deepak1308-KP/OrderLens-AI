import React from 'react'
import { AlertCircle, CheckCircle2, Clock, HelpCircle, PackageCheck, SearchX, XCircle } from 'lucide-react'

const ORDER_STATUS_STYLES = {
  processing: {
    label: 'Processing',
    classes: 'bg-sky-50 text-sky-700 border-sky-200',
    icon: Clock,
  },
  pending_review: {
    label: 'Pending Review',
    classes: 'bg-amber-50 text-amber-800 border-amber-200',
    icon: AlertCircle,
  },
  confirmed: {
    label: 'Confirmed',
    classes: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    icon: CheckCircle2,
  },
  packed: {
    label: 'Packed',
    classes: 'bg-teal-50 text-teal-800 border-teal-200',
    icon: PackageCheck,
  },
  completed: {
    label: 'Completed',
    classes: 'bg-emerald-900 text-white border-emerald-900',
    icon: CheckCircle2,
  },
  cancelled: {
    label: 'Cancelled',
    classes: 'bg-rose-50 text-rose-700 border-rose-200',
    icon: XCircle,
  },
}

const MATCH_STATUS_STYLES = {
  matched: {
    label: 'Matched',
    classes: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    icon: CheckCircle2,
  },
  needs_confirmation: {
    label: 'Needs Confirmation',
    classes: 'bg-amber-50 text-amber-800 border-amber-200',
    icon: HelpCircle,
  },
  missing_information: {
    label: 'Missing Info',
    classes: 'bg-orange-50 text-orange-800 border-orange-200',
    icon: AlertCircle,
  },
  product_not_found: {
    label: 'Not Found',
    classes: 'bg-rose-50 text-rose-700 border-rose-200',
    icon: SearchX,
  },
  unreadable: {
    label: 'Unreadable',
    classes: 'bg-slate-100 text-slate-700 border-slate-300',
    icon: XCircle,
  },
}

export function OrderStatusBadge({ status }) {
  const cfg = ORDER_STATUS_STYLES[status] || {
    label: status,
    classes: 'bg-slate-100 text-slate-700 border-slate-200',
    icon: Clock,
  }
  const Icon = cfg.icon
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${cfg.classes}`}>
      <Icon className="h-3.5 w-3.5" />
      {cfg.label}
    </span>
  )
}

export function MatchStatusBadge({ status }) {
  const cfg = MATCH_STATUS_STYLES[status] || {
    label: status,
    classes: 'bg-slate-100 text-slate-700 border-slate-200',
    icon: HelpCircle,
  }
  const Icon = cfg.icon
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap ${cfg.classes}`}>
      <Icon className="h-3.5 w-3.5" />
      {cfg.label}
    </span>
  )
}
