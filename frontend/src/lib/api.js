import axios from 'axios'

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/+$/, '')

export const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: 60000,
})

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('orderlens_token')
  if (token) {
    config.headers.Authorization = `Bearer ${token}`
  }
  return config
})

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      const currentPath = window.location.pathname
      const isAuthRoute = ['/login', '/register', '/verify-email', '/forgot-password', '/reset-password'].includes(currentPath)
      if (!isAuthRoute) {
        localStorage.removeItem('orderlens_token')
        localStorage.removeItem('orderlens_user')
        window.dispatchEvent(new CustomEvent('orderlens:session-expired'))
      }
    }
    return Promise.reject(error)
  }
)

export function resolveMediaUrl(path) {
  if (!path) return ''
  if (path.startsWith('http://') || path.startsWith('https://') || path.startsWith('blob:') || path.startsWith('data:')) {
    return path
  }
  return `${API_BASE_URL}${path.startsWith('/') ? '' : '/'}${path}`
}

export function getWebSocketUrl(token) {
  const wsEnv = (import.meta.env.VITE_WS_BASE_URL || '').replace(/\/+$/, '')
  if (wsEnv) {
    return `${wsEnv}/ws/notifications?token=${encodeURIComponent(token)}`
  }
  if (API_BASE_URL) {
    const wsBase = API_BASE_URL.replace(/^http/, 'ws')
    return `${wsBase}/ws/notifications?token=${encodeURIComponent(token)}`
  }
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
  return `${protocol}//${window.location.host}/ws/notifications?token=${encodeURIComponent(token)}`
}

export function formatCurrency(amount) {
  const num = Number(amount || 0)
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(num)
}

export function formatError(err, fallback = 'Something went wrong. Please try again.') {
  const detail = err?.response?.data?.detail
  if (typeof detail === 'string') return detail
  if (Array.isArray(detail) && detail.length > 0) {
    return detail.map((d) => d.msg || JSON.stringify(d)).join(' • ')
  }
  return err?.message || fallback
}
