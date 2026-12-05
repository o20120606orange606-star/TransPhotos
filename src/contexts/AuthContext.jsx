import { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react'

const AuthContext = createContext()

const ADMIN_PERMISSION_KEYS = [
  'admin.access', 'admin.view_dashboard',
  'photos.review', 'photos.edit_all', 'photos.delete_all', 'photos.view_pending', 'photos.recycle_bin', 'photos.batch_manage',
  'users.view_list', 'users.view_detail', 'users.ban', 'users.edit_role', 'users.edit_profile', 'users.delete', 'users.manage_groups',
  'categories.create', 'categories.edit', 'categories.delete', 'categories.manage_fields', 'categories.reorder',
  'groups.view', 'groups.create', 'groups.edit', 'groups.delete', 'groups.assign',
  'titles.create', 'titles.edit', 'titles.delete', 'titles.grant', 'titles.revoke',
  'system.settings_view', 'system.settings_edit', 'system.watermark', 'system.view_stats', 'system.view_logs', 'system.database', 'system.vehicle_db',
  'tickets.view_all', 'tickets.reply_all', 'tickets.close', 'tickets.delete', 'tickets.assign',
  'announcements.create', 'announcements.edit', 'announcements.delete',
  'rules.create', 'rules.edit', 'rules.delete',
  'forum.review', 'forum.delete_all', 'forum.pin', 'forum.manage_categories'
]

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(true)
  const [showBanModal, setShowBanModal] = useState(false)

  const token = typeof window !== 'undefined' ? localStorage.getItem('transphotos_token') : null

  useEffect(() => {
    const t = localStorage.getItem('transphotos_token')
    if (t) {
      fetch('/api/auth/me', {
        headers: { Authorization: `Bearer ${t}` }
      })
        .then(res => res.json())
        .then(data => {
          if (data.success) setUser(data.user)
        })
        .finally(() => setLoading(false))
    } else {
      setLoading(false)
    }
  }, [])

  const authHeaders = useCallback(() => {
    const t = localStorage.getItem('transphotos_token')
    return t ? { 'Authorization': `Bearer ${t}` } : {}
  }, [])

  const authJsonHeaders = useCallback(() => ({
    'Content-Type': 'application/json',
    ...authHeaders()
  }), [authHeaders])

  const login = async (username, password, captchaId) => {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password, captcha_id: captchaId })
    })
    const data = await res.json()
    if (data.success) {
      localStorage.setItem('transphotos_token', data.token)
      setUser(data.user)
    }
    return data
  }

  const register = async (username, email, password, code) => {
    const res = await fetch('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, email, password, code })
    })
    const data = await res.json()
    if (data.success) {
      localStorage.setItem('transphotos_token', data.token)
      setUser(data.user)
    }
    return data
  }

  const sendCode = async (email, captchaId) => {
    const res = await fetch('/api/auth/send-code', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, captcha_id: captchaId })
    })
    return await res.json()
  }

  const getCaptcha = async () => {
    const res = await fetch('/api/auth/captcha', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' }
    })
    return await res.json()
  }

  const logout = () => {
    localStorage.removeItem('transphotos_token')
    setUser(null)
  }

  const updateUser = (partial) => {
    setUser(prev => prev ? { ...prev, ...partial } : prev)
  }

  const openBanModal = () => setShowBanModal(true)
  const closeBanModal = () => setShowBanModal(false)

  const hasAdminPermission = useMemo(() => {
    if (!user?.permissions) return false
    return ADMIN_PERMISSION_KEYS.some(key => user.permissions[key] === true)
  }, [user])

  const isAdmin = user?.role === 'admin' || user?.role === 'superadmin' || hasAdminPermission
  const isSuperAdmin = user?.role === 'superadmin'
  const isSystem = user?.role === 'system'
  const isBanned = user?.status === 'banned'

  const hasPermission = useCallback((permKey) => {
    if (!user?.permissions) return false
    return user.permissions[permKey] === true
  }, [user])

  return (
    <AuthContext.Provider value={{
      user, loading, token, login, register, logout, sendCode, getCaptcha,
      isAdmin, isSuperAdmin, isSystem, isBanned, authHeaders, authJsonHeaders,
      updateUser, showBanModal, openBanModal, closeBanModal, hasPermission
    }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  return useContext(AuthContext)
}
