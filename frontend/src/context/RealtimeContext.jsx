import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { api, getWebSocketUrl } from '../lib/api'
import { useAuth } from './AuthContext'

const RealtimeContext = createContext(null)

export function RealtimeProvider({ children }) {
  const { token, isAuthenticated } = useAuth()
  const [connectionMode, setConnectionMode] = useState('disconnected') // websocket | polling | disconnected
  const [notifications, setNotifications] = useState([])
  const [toasts, setToasts] = useState([])
  const [lastEvent, setLastEvent] = useState(null)

  const wsRef = useRef(null)
  const reconnectTimerRef = useRef(null)
  const pingTimerRef = useRef(null)
  const pollingTimerRef = useRef(null)

  const pushToast = useCallback((toast) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
    setToasts((prev) => [{ id, ...toast }, ...prev].slice(0, 4))
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id))
    }, 5000)
  }, [])

  const dismissToast = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id))
  }, [])

  const fetchNotifications = useCallback(async () => {
    if (!isAuthenticated) return
    try {
      const { data } = await api.get('/api/dashboard/notifications?limit=20')
      setNotifications(data)
    } catch {
      // ignore transient network errors
    }
  }, [isAuthenticated])

  const markAsRead = useCallback(async (id) => {
    try {
      await api.patch(`/api/dashboard/notifications/${id}/read`)
      setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, is_read: true } : n)))
    } catch {
      // ignore
    }
  }, [])

  const markAllRead = useCallback(async () => {
    try {
      await api.post('/api/dashboard/notifications/read-all')
      setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })))
    } catch {
      // ignore
    }
  }, [])

  useEffect(() => {
    if (!isAuthenticated || !token) {
      setConnectionMode('disconnected')
      setNotifications([])
      if (wsRef.current) wsRef.current.close()
      return
    }

    fetchNotifications()
    let cancelled = false

    const startPollingFallback = () => {
      if (pollingTimerRef.current) return
      setConnectionMode('polling')
      pollingTimerRef.current = setInterval(() => {
        fetchNotifications()
        setLastEvent({ event: 'poll_tick', data: {}, timestamp: Date.now() })
      }, 15000)
    }

    const stopPollingFallback = () => {
      if (pollingTimerRef.current) {
        clearInterval(pollingTimerRef.current)
        pollingTimerRef.current = null
      }
    }

    const connectWs = () => {
      if (cancelled) return
      try {
        const ws = new WebSocket(getWebSocketUrl(token))
        wsRef.current = ws

        ws.onopen = () => {
          if (cancelled) return
          setConnectionMode('websocket')
          stopPollingFallback()
          if (pingTimerRef.current) clearInterval(pingTimerRef.current)
          pingTimerRef.current = setInterval(() => {
            if (ws.readyState === WebSocket.OPEN) {
              ws.send('ping')
            }
          }, 25000)
        }

        ws.onmessage = (evt) => {
          try {
            const parsed = JSON.parse(evt.data)
            if (!parsed || parsed.event === 'pong' || parsed.event === 'connected') return
            setLastEvent({ ...parsed, timestamp: Date.now() })
            if (parsed.data?.title) {
              pushToast({
                title: parsed.data.title,
                message: parsed.data.message || '',
                eventType: parsed.event,
              })
            }
            fetchNotifications()
          } catch {
            // ignore non-json frames
          }
        }

        ws.onerror = () => {
          startPollingFallback()
        }

        ws.onclose = () => {
          if (pingTimerRef.current) clearInterval(pingTimerRef.current)
          if (!cancelled) {
            startPollingFallback()
            reconnectTimerRef.current = setTimeout(connectWs, 8000)
          }
        }
      } catch {
        startPollingFallback()
      }
    }

    connectWs()

    return () => {
      cancelled = true
      if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current)
      if (pingTimerRef.current) clearInterval(pingTimerRef.current)
      stopPollingFallback()
      if (wsRef.current) wsRef.current.close()
    }
  }, [isAuthenticated, token, fetchNotifications, pushToast])

  const unreadCount = notifications.filter((n) => !n.is_read).length

  return (
    <RealtimeContext.Provider
      value={{
        connectionMode,
        notifications,
        unreadCount,
        toasts,
        lastEvent,
        pushToast,
        dismissToast,
        markAsRead,
        markAllRead,
        refreshNotifications: fetchNotifications,
      }}
    >
      {children}
    </RealtimeContext.Provider>
  )
}

export function useRealtime() {
  const ctx = useContext(RealtimeContext)
  if (!ctx) throw new Error('useRealtime must be used inside RealtimeProvider')
  return ctx
}
