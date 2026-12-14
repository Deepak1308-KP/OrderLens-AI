import React, { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { AlertCircle, CheckCircle2, Loader2, MailCheck, RefreshCw } from 'lucide-react'
import AuthShell from '../components/AuthShell'
import { useAuth } from '../context/AuthContext'
import { api, formatError } from '../lib/api'

export default function VerifyEmailPage() {
  const location = useLocation()
  const navigate = useNavigate()
  const { setSession } = useAuth()

  const [email, setEmail] = useState(location.state?.email || '')
  const [otp, setOtp] = useState('')
  const [cooldown, setCooldown] = useState(location.state?.cooldown || 0)
  const [loading, setLoading] = useState(false)
  const [resending, setResending] = useState(false)
  const [error, setError] = useState('')
  const [info, setInfo] = useState(
    location.state?.fromLogin
      ? 'Your account is not verified yet. Enter the 6-digit OTP or request a new code.'
      : 'Enter the 6-digit verification code sent to your email. Codes expire in 10 minutes.'
  )

  useEffect(() => {
    if (cooldown <= 0) return
    const timer = setInterval(() => {
      setCooldown((prev) => Math.max(0, prev - 1))
    }, 1000)
    return () => clearInterval(timer)
  }, [cooldown])

  const handleVerify = async (e) => {
    e.preventDefault()
    setError('')
    setLoading(true)
    try {
      const { data } = await api.post('/api/auth/verify-email', { email, otp })
      setSession(data.access_token, data.user)
      navigate('/dashboard')
    } catch (err) {
      setError(formatError(err, 'Invalid or expired OTP.'))
    } finally {
      setLoading(false)
    }
  }

  const handleResend = async () => {
    if (!email) {
      setError('Enter your email address first.')
      return
    }
    setError('')
    setResending(true)
    try {
      const { data } = await api.post('/api/auth/resend-otp', {
        email,
        purpose: 'email_verification',
      })
      setInfo(data.message)
      setCooldown(data.cooldown_seconds || 60)
    } catch (err) {
      setError(formatError(err, 'Unable to resend OTP.'))
    } finally {
      setResending(false)
    }
  }

  return (
    <AuthShell
      title="Verify your email"
      subtitle="Enter the 6-digit OTP to unlock OrderLens AI."
      footer={
        <Link to="/login" className="font-semibold text-emerald-800 hover:underline">
          Back to Sign In
        </Link>
      }
    >
      {info && !error && (
        <div className="mb-4 rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-xs text-emerald-800 flex items-start gap-2">
          <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
          <span>{info}</span>
        </div>
      )}

      {error && (
        <div className="mb-4 rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs text-rose-700 flex items-center gap-2">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={handleVerify} className="space-y-4">
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1.5">Email Address</label>
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@store.in"
            className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm focus:border-emerald-700 focus:ring-2 focus:ring-emerald-100 outline-none"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1.5">6-Digit OTP Code</label>
          <input
            type="text"
            required
            maxLength={6}
            pattern="\d{6}"
            value={otp}
            onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
            placeholder="000000"
            className="w-full rounded-xl border border-slate-200 px-3.5 py-3 text-center font-mono text-2xl font-bold tracking-[0.4em] text-emerald-950 focus:border-emerald-700 focus:ring-2 focus:ring-emerald-100 outline-none"
          />
        </div>

        <button
          type="submit"
          disabled={loading || otp.length !== 6}
          className="w-full rounded-xl bg-emerald-900 hover:bg-emerald-800 disabled:opacity-60 text-white py-2.5 text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
        >
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <MailCheck className="h-4 w-4" />}
          <span>{loading ? 'Verifying…' : 'Verify & Continue'}</span>
        </button>

        <div className="pt-2 flex items-center justify-between text-xs">
          <span className="text-slate-500">Didn&apos;t receive the code?</span>
          <button
            type="button"
            disabled={resending || cooldown > 0}
            onClick={handleResend}
            className="inline-flex items-center gap-1.5 font-semibold text-emerald-800 disabled:text-slate-400 hover:underline"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${resending ? 'animate-spin' : ''}`} />
            {cooldown > 0 ? `Resend in ${cooldown}s` : 'Resend OTP'}
          </button>
        </div>
      </form>
    </AuthShell>
  )
}
