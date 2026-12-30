import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { api } from '../api/client'

const AuthContext = createContext(null)

const ROLE_HOME_ROUTES = {
  student: '/student',
  company: '/company',
  supervisor: '/supervisor',
  coordinator: '/coordinator',
}

export function roleHomeRoute(user) {
  return ROLE_HOME_ROUTES[user?.role] || '/login'
}

// Restores the session from the HttpOnly smu_token cookie via GET /api/auth/me
// and exposes login/register/logout/refreshUser to the rest of the app.
export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(true)

  const refreshUser = useCallback(async () => {
    try {
      const data = await api('/auth/me')
      setUser(data?.user ?? null)
      return data?.user ?? null
    } catch {
      setUser(null)
      return null
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      const restored = await refreshUser()
      if (!cancelled) {
        setLoading(false)
      }
      return restored
    })()
    return () => {
      cancelled = true
    }
  }, [refreshUser])

  const login = useCallback(async (email, password) => {
    const data = await api('/auth/login', {
      method: 'POST',
      body: { email, password },
    })
    const me = await refreshUser()
    return { data, user: me }
  }, [refreshUser])

  const register = useCallback(async (payload) => {
    // Only accountType reaches the server; the client never sends a role field.
    const data = await api('/auth/register', { method: 'POST', body: payload })
    await refreshUser()
    return data
  }, [refreshUser])

  const logout = useCallback(async () => {
    try {
      await api('/auth/logout', { method: 'POST' })
    } finally {
      setUser(null)
    }
  }, [])

  const value = useMemo(
    () => ({ user, loading, login, register, logout, refreshUser, roleHomeRoute: () => roleHomeRoute(user) }),
    [user, loading, login, register, logout, refreshUser]
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (!context) {
    throw new Error('useAuth must be used inside an AuthProvider.')
  }
  return context
}
