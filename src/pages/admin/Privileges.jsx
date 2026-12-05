import { useState, useEffect } from 'react'
import { Search, Zap, Video, Shield, Check, X, Edit, ChevronRight, Award, Clock, User, AlertCircle } from 'lucide-react'
import { useAuth } from '../../contexts/AuthContext.jsx'

function AdminPrivileges({ darkMode }) {
  const { user, token } = useAuth()
  const [users, setUsers] = useState([])
  const [loading, setLoading] = useState(true)
  const [searchText, setSearchText] = useState('')
  const [selectedUser, setSelectedUser] = useState(null)
  const [editingUser, setEditingUser] = useState(null)
  const [privilegeForm, setPrivilegeForm] = useState({
    can_upload_video: false,
    skip_moderation: false,
    custom_privileges: {}
  })
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  const loadUsers = () => {
    if (!token) {
      setLoading(false)
      setError('请先登录')
      return
    }
    setLoading(true)
    setError('')
    fetch('/api/admin/users/search?q=' + encodeURIComponent(searchText), {
      headers: { Authorization: `Bearer ${token}` }
    })
      .then(r => {
        if (!r.ok) throw new Error('请求失败: ' + r.status)
        return r.json()
      })
      .then(d => {
        if (d.success) setUsers(d.users || [])
        else setError(d.error || '加载失败')
        setLoading(false)
      })
      .catch(e => {
        setError('加载失败：' + e.message)
        setLoading(false)
      })
  }

  useEffect(() => {
    loadUsers()
  }, [searchText, token])

  const openPrivilegePanel = (u) => {
    setEditingUser(u)
    setSelectedUser(u)
    setMessage('')
    fetch(`/api/admin/users/${u.id}/detail`, { headers: { Authorization: `Bearer ${token}` } })
      .then(r => {
        if (!r.ok) throw new Error('请求失败: ' + r.status)
        return r.json()
      })
      .then(d => {
        if (d.success) {
          const detail = d.user
          setPrivilegeForm({
            can_upload_video: !!(detail.permissions?.['photos.upload_video'] || detail.can_upload_video),
            skip_moderation: !!(detail.permissions?.['photos.skip_moderation'] || detail.skip_moderation),
            custom_privileges: detail.custom_privileges || {}
          })
        } else {
          setMessage(d.error || '加载用户详情失败')
        }
      })
      .catch(e => {
        setMessage('加载失败：' + e.message)
      })
  }

  const savePrivileges = async () => {
    if (!editingUser || !token) return
    setSaving(true)
    setMessage('')
    try {
      const res = await fetch(`/api/admin/users/${editingUser.id}/privileges`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify(privilegeForm)
      })
      if (!res.ok) throw new Error('请求失败: ' + res.status)
      const data = await res.json()
      if (data.success) {
        setMessage('保存成功')
        loadUsers()
        setTimeout(() => setMessage(''), 2000)
      } else {
        setMessage(data.error || '保存失败')
      }
    } catch (e) {
      setMessage('保存失败：' + e.message)
    } finally {
      setSaving(false)
    }
  }

  const cardBg = darkMode ? '#1e293b' : '#fff'
  const cardBorder = darkMode ? '#334155' : '#e5e7eb'
  const textColor = darkMode ? '#f1f5f9' : '#1e293b'
  const subTextColor = darkMode ? '#94a3b8' : '#64748b'
  const inputBg = darkMode ? '#0f172a' : '#f8fafc'

  const privilegeItems = [
    {
      key: 'can_upload_video',
      icon: <Video size={20} />,
      label: '上传视频',
      description: '允许用户上传视频作品',
      color: '#8b5cf6',
      type: 'toggle'
    },
    {
      key: 'skip_moderation',
      icon: <Shield size={20} />,
      label: '免审核发布',
      description: '上传的照片无需审核直接发布',
      color: '#10b981',
      type: 'toggle'
    },
    ]

  return (
    <div style={{ padding: '24px', maxWidth: '1200px', margin: '0 auto' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '24px', flexWrap: 'wrap', gap: '12px' }}>
        <div>
          <h1 style={{ fontSize: '28px', fontWeight: '700', margin: '0 0 8px', display: 'flex', alignItems: 'center', gap: '12px' }}>
            <Award size={28} style={{ color: '#f59e0b' }} />
            特权管理
          </h1>
          <p style={{ color: subTextColor, margin: 0 }}>
            管理用户的特殊权限和特权
          </p>
        </div>
      </div>

      {error && (
        <div style={{
          padding: '12px 16px',
          marginBottom: '20px',
          borderRadius: '8px',
          background: 'rgba(239, 68, 68, 0.1)',
          color: '#ef4444',
          display: 'flex',
          alignItems: 'center',
          gap: '8px'
        }}>
          <AlertCircle size={18} />
          {error}
        </div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: editingUser ? '1fr 400px' : '1fr', gap: '24px' }}>
        {/* 用户列表 */}
        <div className="glass-surface" style={{
          background: cardBg,
          borderRadius: '16px',
          border: `1px solid ${cardBorder}`,
          padding: '20px'
        }}>
          <div style={{ position: 'relative', marginBottom: '16px' }}>
            <Search size={18} style={{ position: 'absolute', left: '14px', top: '50%', transform: 'translateY(-50%)', color: subTextColor }} />
            <input
              type="text"
              placeholder="搜索用户名/邮箱..."
              value={searchText}
              onChange={e => setSearchText(e.target.value)}
              style={{
                width: '100%',
                padding: '12px 12px 12px 44px',
                borderRadius: '10px',
                border: `1px solid ${cardBorder}`,
                background: inputBg,
                color: textColor,
                fontSize: '14px',
                boxSizing: 'border-box'
              }}
            />
          </div>

          {loading ? (
            <div style={{ textAlign: 'center', padding: '40px' }}>
              <div className="spinner"></div>
            </div>
          ) : users.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '40px', color: subTextColor }}>
              <User size={32} style={{ opacity: 0.3, marginBottom: '12px' }} />
              <p>暂无用户</p>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {users.map(u => (
                <div
                  key={u.id}
                  onClick={() => openPrivilegePanel(u)}
                  style={{
                    padding: '14px 16px',
                    borderRadius: '10px',
                    border: `1px solid ${selectedUser?.id === u.id ? '#667eea' : cardBorder}`,
                    background: selectedUser?.id === u.id 
                      ? darkMode ? 'rgba(102, 126, 234, 0.1)' : 'rgba(102, 126, 234, 0.05)'
                      : 'transparent',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    transition: 'all 0.15s'
                  }}
                  onMouseEnter={e => {
                    if (selectedUser?.id !== u.id) {
                      e.currentTarget.style.background = darkMode ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.02)'
                    }
                  }}
                  onMouseLeave={e => {
                    if (selectedUser?.id !== u.id) {
                      e.currentTarget.style.background = 'transparent'
                    }
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                    <div style={{
                      width: '40px', height: '40px',
                      borderRadius: '50%',
                      background: 'linear-gradient(135deg, #667eea, #764ba2)',
                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                      color: '#fff', fontWeight: '600', fontSize: '14px'
                    }}>
                      {(u.name || u.username || '?').charAt(0).toUpperCase()}
                    </div>
                    <div>
                      <div style={{ fontWeight: '600', fontSize: '14px' }}>{u.name || u.username}</div>
                      <div style={{ fontSize: '12px', color: subTextColor }}>{u.email || ''}</div>
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    {(u.permissions?.['photos.upload_video'] || u.can_upload_video) && (
                      <span title="视频上传"><Video size={16} style={{ color: '#8b5cf6' }} /></span>
                    )}
                    {(u.priority_pass_count || 0) > 0 && (
                      <span style={{ fontSize: '12px', color: '#f59e0b', fontWeight: '600' }} title="优先次数">
                        ⚡ {u.priority_pass_count}
                      </span>
                    )}
                    <ChevronRight size={18} style={{ color: subTextColor }} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* 特权编辑面板 */}
        {editingUser && (
          <div className="glass-surface" style={{
            background: cardBg,
            borderRadius: '16px',
            border: `1px solid ${cardBorder}`,
            padding: '24px',
            position: 'sticky',
            top: '20px',
            height: 'fit-content'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '20px' }}>
              <h3 style={{ margin: 0, fontSize: '18px' }}>编辑特权</h3>
              <button
                onClick={() => setEditingUser(null)}
                style={{
                  padding: '4px 8px',
                  borderRadius: '6px',
                  border: 'none',
                  background: 'transparent',
                  color: subTextColor,
                  cursor: 'pointer'
                }}
              >
                <X size={20} />
              </button>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', paddingBottom: '20px', marginBottom: '20px', borderBottom: `1px solid ${cardBorder}` }}>
              <div style={{
                width: '48px', height: '48px',
                borderRadius: '50%',
                background: 'linear-gradient(135deg, #667eea, #764ba2)',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                color: '#fff', fontWeight: '600', fontSize: '16px'
              }}>
                {(editingUser.name || editingUser.username || '?').charAt(0).toUpperCase()}
              </div>
              <div>
                <div style={{ fontWeight: '600' }}>{editingUser.name || editingUser.username}</div>
                <div style={{ fontSize: '12px', color: subTextColor }}>{editingUser.email || ''}</div>
              </div>
            </div>

            {message && (
              <div style={{
                padding: '10px 14px',
                borderRadius: '8px',
                marginBottom: '16px',
                fontSize: '13px',
                background: message.includes('成功') ? 'rgba(16, 185, 129, 0.1)' : 'rgba(239, 68, 68, 0.1)',
                color: message.includes('成功') ? '#10b981' : '#ef4444'
              }}>
                {message}
              </div>
            )}

            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              {privilegeItems.map(item => (
                <div
                  key={item.key}
                  style={{
                    padding: '16px',
                    borderRadius: '12px',
                    border: `1px solid ${cardBorder}`,
                    background: darkMode ? 'rgba(255,255,255,0.02)' : 'rgba(0,0,0,0.01)'
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'flex-start', gap: '12px', marginBottom: item.type === 'number' ? '12px' : 0 }}>
                    <div style={{
                      width: '40px', height: '40px',
                      borderRadius: '10px',
                      background: `${item.color}20`,
                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                      color: item.color,
                      flexShrink: 0
                    }}>
                      {item.icon}
                    </div>
                    <div style={{ flex: 1 }}>
                      <div style={{ fontWeight: '600', fontSize: '14px', marginBottom: '2px' }}>
                        {item.label}
                      </div>
                      <div style={{ fontSize: '12px', color: subTextColor, lineHeight: 1.4 }}>
                        {item.description}
                      </div>
                    </div>
                    {item.type === 'toggle' && (
                      <button
                        onClick={() => setPrivilegeForm(prev => ({ ...prev, [item.key]: !prev[item.key] }))}
                        style={{
                          width: '44px',
                          height: '24px',
                          borderRadius: '12px',
                          border: 'none',
                          cursor: 'pointer',
                          position: 'relative',
                          background: privilegeForm[item.key] 
                            ? `linear-gradient(135deg, ${item.color}, ${item.color}dd)` 
                            : darkMode ? '#374151' : '#d1d5db',
                          transition: 'all 0.2s',
                          flexShrink: 0
                        }}
                      >
                        <div style={{
                          position: 'absolute',
                          top: '2px',
                          left: privilegeForm[item.key] ? '22px' : '2px',
                          width: '20px',
                          height: '20px',
                          borderRadius: '50%',
                          background: '#fff',
                          transition: 'all 0.2s',
                          boxShadow: '0 1px 3px rgba(0,0,0,0.2)'
                        }} />
                      </button>
                    )}
                  </div>
                  {item.type === 'number' && (
                    <div style={{ display: 'flex', gap: '8px', alignItems: 'center', marginTop: '12px' }}>
                      <input
                        type="number"
                        min="0"
                        value={privilegeForm[item.key]}
                        onChange={e => setPrivilegeForm(prev => ({ ...prev, [item.key]: Math.max(0, parseInt(e.target.value) || 0) }))}
                        style={{
                          flex: 1,
                          padding: '10px 12px',
                          borderRadius: '8px',
                          border: `1px solid ${cardBorder}`,
                          background: inputBg,
                          color: textColor,
                          fontSize: '14px'
                        }}
                      />
                      <button
                        onClick={() => setPrivilegeForm(prev => ({ ...prev, [item.key]: prev[item.key] + 1 }))}
                        style={{
                          padding: '10px 14px',
                          borderRadius: '8px',
                          border: 'none',
                          background: `${item.color}20`,
                          color: item.color,
                          cursor: 'pointer',
                          fontWeight: '600'
                        }}
                      >
                        +1
                      </button>
                      <button
                        onClick={() => setPrivilegeForm(prev => ({ ...prev, [item.key]: Math.max(0, prev[item.key] - 1) }))}
                        style={{
                          padding: '10px 14px',
                          borderRadius: '8px',
                          border: 'none',
                          background: darkMode ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.05)',
                          color: textColor,
                          cursor: 'pointer',
                          fontWeight: '600'
                        }}
                      >
                        -1
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>

            <button
              onClick={savePrivileges}
              disabled={saving}
              style={{
                width: '100%',
                marginTop: '24px',
                padding: '14px',
                borderRadius: '12px',
                border: 'none',
                background: 'linear-gradient(135deg, #667eea, #764ba2)',
                color: '#fff',
                fontSize: '16px',
                fontWeight: '600',
                cursor: saving ? 'not-allowed' : 'pointer',
                opacity: saving ? 0.7 : 1
              }}
            >
              {saving ? '保存中...' : '保存更改'}
            </button>
          </div>
        )}
      </div>
    </div>
  )
}

export default AdminPrivileges
