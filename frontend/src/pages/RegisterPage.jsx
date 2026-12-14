import React, { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { AlertCircle, ArrowRight, Loader2 } from 'lucide-react'
import AuthShell from '../components/AuthShell'
import { api, formatError } from '../lib/api'

export default function RegisterPage() {
  const navigate = useNavigate()
  const [form, setForm] = useState({
    full_name: '',
    email: '',
    shop_name: '',
    phone: '',
    password: '',
    confirm_password: '',
  })
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const handleChange = (field) => (e) => {
    setForm((prev) => ({ ...prev, [field]: e.target.value }))
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')
    if (form.password !== form.confirm_password) {
      setError('Password and confirmation password do not match.')
      return
    }
    setLoading(true)
    try {
      const { data } = await api.post('/api/auth/register', form)
      navigate('/verify-email', {
        state: { email: form.email, cooldown: data.cooldown_seconds || 60 },
      })
    } catch (err) {
      setError(formatError(err, 'Could not complete registration.'))
    } finally {
      setLoading(false)
    }
  }

  return (
    <AuthShell
      title="Create your store account"
      subtitle="Verify your email via OTP to start scanning handwritten orders."
      footer={
        <>
          Already have an account?{' '}
          <Link to="/login" className="font-semibold text-emerald-800 hover:text-emerald-900">
            Sign in
          </Link>
        </>
      }
    >
      {error && (
        <div className="mb-4 rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs text-rose-700 flex items-center gap-2">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-3.5">
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">Full Name</label>
          <input
            type="text"
            required
            value={form.full_name}
            onChange={handleChange('full_name')}
            placeholder="Rajesh Sharma"
            className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm focus:border-emerald-700 focus:ring-2 focus:ring-emerald-100 outline-none"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">Work Email</label>
          <input
            type="email"
            required
            value={form.email}
            onChange={handleChange('email')}
            placeholder="rajesh@sharmakirana.in"
            className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm focus:border-emerald-700 focus:ring-2 focus:ring-emerald-100 outline-none"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Shop Name (Optional)</label>
            <input
              type="text"
              value={form.shop_name}
              onChange={handleChange('shop_name')}
              placeholder="Sharma Supermart"
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm focus:border-emerald-700 focus:ring-2 focus:ring-emerald-100 outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Phone (Optional)</label>
            <input
              type="tel"
              value={form.phone}
              onChange={handleChange('phone')}
              placeholder="+91 98765 43210"
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm focus:border-emerald-700 focus:ring-2 focus:ring-emerald-100 outline-none"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">Password (min 8 chars)</label>
          <input
            type="password"
            required
            minLength={8}
            value={form.password}
            onChange={handleChange('password')}
            placeholder="Create a strong password"
            className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm focus:border-emerald-700 focus:ring-2 focus:ring-emerald-100 outline-none"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">Confirm Password</label>
          <input
            type="password"
            required
            minLength={8}
            value={form.confirm_password}
            onChange={handleChange('confirm_password')}
            placeholder="Re-enter password"
            className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm focus:border-emerald-700 focus:ring-2 focus:ring-emerald-100 outline-none"
          />
        </div>

        <button
          type="submit"
          disabled={loading}
          className="w-full rounded-xl bg-emerald-900 hover:bg-emerald-800 disabled:opacity-60 text-white py-2.5 text-sm font-semibold flex items-center justify-center gap-2 transition-colors shadow-sm mt-2"
        >
          {loading && <Loader2 className="h-4 w-4 animate-spin" />}
          <span>{loading ? 'Sending Verification OTP…' : 'Create Account & Send OTP'}</span>
          {!loading && <ArrowRight className="h-4 w-4" />}
        </button>
      </form>
    </AuthShell>
  )
}
