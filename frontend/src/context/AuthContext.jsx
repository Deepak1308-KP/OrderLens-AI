import React, { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { api } from '../lib/api'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => {
    try {
      const cached = localStorage.getItem('orderlens_user')
      return cached ? JSON.parse(cached) : null
    } catch {
      return null
    }
  })
  const [token, setToken] = useState(() => localStorage.getItem('orderlens_token'))
  const [loading, setLoading] = useState(Boolean(localStorage.getItem('orderlens_token')))
  const [sessionExpired, setSessionExpired] = useState(false)

  const setSession = useCallback((accessToken, userData) => {
    localStorage.setItem('orderlens_token', accessToken)
    localStorage.setItem('orderlens_user', JSON.stringify(userData))
    setToken(accessToken)
    setUser(userData)
    setSessionExpired(false)
  }, [])

  const logout = useCallback(() => {
    localStorage.removeItem('orderlens_token')
    localStorage.removeItem('orderlens_user')
    setToken(null)
    setUser(null)
  }, [])

  const refreshMe = useCallback(async () => {
    const activeToken = localStorage.getItem('orderlens_token')
    if (!activeToken) {
      setLoading(false)
      return null
    }
    try {
      const { data } = await api.get('/api/auth/me')
      localStorage.setItem('orderlens_user', JSON.stringify(data))
      setUser(data)
      return data
    } catch {
      logout()
      return null
    } finally {
      setLoading(false)
    }
  }, [logout])

  useEffect(() => {
    refreshMe()
  }, [refreshMe])

  useEffect(() => {
    const handleExpired = () => {
      setToken(null)
      setUser(null)
      setSessionExpired(true)
    }
    window.addEventListener('orderlens:session-expired', handleExpired)
    return () => window.removeEventListener('orderlens:session-expired', handleExpired)
  }, [])

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        loading,
        isAuthenticated: Boolean(token && user && user.is_verified),
        sessionExpired,
        clearSessionExpired: () => setSessionExpired(false),
        setSession,
        logout,
        refreshMe,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider')
  return ctx
}
