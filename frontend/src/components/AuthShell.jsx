import React from 'react'
import { Link } from 'react-router-dom'
import { CheckCircle2, ScanLine, ShieldCheck, Sparkles } from 'lucide-react'

export default function AuthShell({ title, subtitle, children, footer }) {
  return (
    <div className="min-h-screen bg-[#F7F9F8] flex flex-col lg:flex-row">
      {/* Left Brand Panel */}
      <div className="hidden lg:flex lg:w-[44%] bg-emerald-950 text-white p-12 flex-col justify-between relative overflow-hidden">
        <div className="absolute -right-24 -top-24 h-80 w-80 rounded-full bg-emerald-800/30 blur-3xl" />
        <div className="absolute -left-24 -bottom-24 h-80 w-80 rounded-full bg-emerald-600/20 blur-3xl" />

        <Link to="/" className="relative flex items-center gap-3">
          <div className="h-10 w-10 rounded-xl bg-emerald-500/20 border border-emerald-400/30 flex items-center justify-center">
            <ScanLine className="h-5 w-5 text-emerald-300" />
          </div>
          <div>
            <div className="text-lg font-bold tracking-tight">OrderLens AI</div>
            <div className="text-xs text-emerald-300/80">Handwritten Order Intelligence</div>
          </div>
        </Link>

        <div className="relative space-y-6 max-w-md">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-900/70 border border-emerald-700/60 text-xs font-medium text-emerald-200">
            <Sparkles className="h-3.5 w-3.5 text-emerald-300" />
            Built for Retail & Wholesale Counters
          </div>
          <h1 className="text-3xl font-bold leading-tight tracking-tight">
            Turn handwritten order slips into verified digital invoices in seconds.
          </h1>
          <p className="text-sm text-emerald-100/75 leading-relaxed">
            Upload or snap a customer note. Gemini Vision transcribes every line, matches your product catalogue with confidence safeguards, and lets your team confirm in one clean split-screen workspace.
          </p>

          <div className="space-y-3 pt-2">
            {[
              'Never guesses missing pack sizes or quantities',
              'Fuzzy abbreviation & spelling correction for Indian retail SKUs',
              'Real-time WebSocket updates across shop counters',
            ].map((item) => (
              <div key={item} className="flex items-center gap-2.5 text-sm text-emerald-100/90">
                <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
                <span>{item}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="relative flex items-center gap-2 text-xs text-emerald-200/60">
          <ShieldCheck className="h-4 w-4 text-emerald-400" />
          <span>OTP-verified access • Encrypted passwords • Full audit trail</span>
        </div>
      </div>

      {/* Right Form Panel */}
      <div className="flex-1 flex flex-col justify-center px-5 py-10 sm:px-10">
        <div className="w-full max-w-md mx-auto">
          <div className="lg:hidden flex items-center gap-2.5 mb-8">
            <div className="h-9 w-9 rounded-xl bg-emerald-900 text-white flex items-center justify-center">
              <ScanLine className="h-5 w-5 text-emerald-300" />
            </div>
            <span className="text-lg font-bold text-slate-900">OrderLens AI</span>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200/90 shadow-card p-6 sm:p-8">
            <div className="mb-6">
              <h2 className="text-2xl font-bold text-slate-900 tracking-tight">{title}</h2>
              <p className="text-sm text-slate-500 mt-1">{subtitle}</p>
            </div>
            {children}
          </div>

          {footer && <div className="mt-5 text-center text-sm text-slate-600">{footer}</div>}
        </div>
      </div>
    </div>
  )
}
