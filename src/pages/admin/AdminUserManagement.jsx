import { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import {
  Users, Shield, Edit, Trash2, Award, Search, Lock, Ban, ChevronRight,
  CheckSquare, Square, X, UserCog, Key, Zap, Plus, ChevronUp, ChevronDown,
  Save, AlertTriangle, Type, Palette, Check, Video, User, XCircle, Filter,
  ChevronDown as ChevronDownIcon, Clock, Layers
} from 'lucide-react'
import { useAuth } from '../../contexts/AuthContext.jsx'

// ============================================================
//  Tab 1 辅助组件: 用户列表
// ============================================================
function UserListTab({ darkMode, users, groups, titlesLibrary, permissionsSpec, loading, onRefresh, token }) {
  const { user: currentUser } = useAuth()
  const [searchText, setSearchText] = useState('')
  const [roleFilter, setRoleFilter] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [groupFilter, setGroupFilter] = useState('')
  const [localUsers, setLocalUsers] = useState([])
  const [editingUser, setEditingUser] = useState(null)
  const [editForm, setEditForm] = useState(null)
  const [effectivePermissions, setEffectivePermissions] = useState({})
  const [permissionSources, setPermissionSources] = useState({})
  const [categories, setCategories] = useState([])
  const [userReviewCategories, setUserReviewCategories] = useState([])

  useEffect(() => {
    setLocalUsers(users)
  }, [users])

  useEffect(() => {
    fetch('/api/categories')
      .then(r => r.json())
      .then(d => { if (d.success) setCategories(d.categories || []) })
      .catch(() => {})
  }, [])

  const doSearch = () => {
    if (!searchText.trim()) {
      setLocalUsers(users)
      return
    }
    fetch(`/api/admin/users/search?q=${encodeURIComponent(searchText)}`, {
      headers: { Authorization: `Bearer ${token}` }
    })
      .then(r => r.json())
      .then(d => { if (d.success) setLocalUsers(d.users) })
  }

  // 筛选逻辑
  const filteredUsers = localUsers.filter(u => {
    if (roleFilter && u.role !== roleFilter) return false
    if (statusFilter) {
      if (statusFilter === 'banned' && u.status !== 'banned') return false
      if (statusFilter === 'active' && u.status === 'banned') return false
    }
    if (groupFilter) {
      if (!u.group_ids || !u.group_ids.includes(parseInt(groupFilter))) return false
    }
    return true
  })

  const openEditPanel = (u) => {
    setEditingUser(u)
    fetch(`/api/admin/users/${u.id}/detail`, { headers: { Authorization: `Bearer ${token}` } })
      .then(r => r.json()).then(d => {
        if (d.success) {
          const detail = d.user
          setEditForm({
            username: detail.username,
            email: detail.email,
            role: detail.role,
            status: detail.status,
            ban_reason: detail.ban_reason || '',
            duration_hours: 24,
            permanent: !detail.ban_expires_at && detail.status === 'banned',
            group_ids: detail.group_ids || [],
            permissions: detail.permissions || {},
            title_ids: Array.isArray(detail.titles)
              ? detail.titles.map(t => typeof t === 'object' ? t.id : parseInt(t)).filter(x => !isNaN(x))
              : [],
            priority_pass_count: detail.priority_pass_count || 0
          })
          setEffectivePermissions(detail.effective_permissions || {})
          setPermissionSources(detail.permission_sources || {})
          setUserReviewCategories(detail.review_categories || [])
        }
      })
  }

  const closeEditPanel = () => {
    setEditingUser(null)
    setEditForm(null)
    setEffectivePermissions({})
    setPermissionSources({})
    setUserReviewCategories([])
  }

  const saveUser = async () => {
    if (!editingUser || !editForm) return
    try {
      // 确保 permissions 是对象，避免 undefined 导致不更新
      const payload = {
        username: editForm.username,
        email: editForm.email,
        role: editForm.role,
        group_ids: editForm.group_ids,
        permissions: editForm.permissions || {},
        titles: editForm.title_ids
      }
      console.log('Saving user permissions:', JSON.stringify(payload.permissions))
      const basicRes = await fetch(`/api/admin/users/${editingUser.id}/update`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(payload)
      })
      const basic = await basicRes.json()
      if (!basic.success) { alert(basic.error || '保存失败'); return }
      alert('用户信息已更新')
      onRefresh()
      closeEditPanel()
    } catch (e) { console.error(e); alert('保存失败') }
  }

  const handleBan = async () => {
    if (!editingUser) return
    const res = await fetch(`/api/admin/users/${editingUser.id}/ban-with-duration`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ reason: editForm.ban_reason, duration_hours: editForm.duration_hours, permanent: editForm.permanent })
    })
    const data = await res.json()
    if (data.success) { alert('封禁已设置'); onRefresh(); closeEditPanel() }
    else alert(data.error || '操作失败')
  }

  const handleUnban = () => {
    if (!editingUser) return
    fetch(`/api/admin/users/${editingUser.id}/unban`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` }
    }).then(() => { onRefresh(); closeEditPanel() })
  }

  const handlePasswordChange = async () => {
    if (!editingUser) return
    const pw = prompt('请输入新密码（至少 6 位）:')
    if (!pw) return
    if (pw.length < 6) { alert('密码至少 6 位'); return }
    const res = await fetch(`/api/admin/users/${editingUser.id}/password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ new_password: pw })
    })
    const data = await res.json()
    if (data.success) alert('密码已重置')
    else alert(data.error || '操作失败')
  }

  const handleDelete = (id) => {
    if (!confirm('确定删除该用户账号？此操作不可撤销，该用户的所有内容将被移除。')) return
    fetch(`/api/admin/users/${id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` }
    }).then(() => onRefresh())
  }

  const togglePermission = (key) => {
    setEditForm(prev => {
      const current = prev.permissions[key]
      let next
      if (current === undefined) next = false     // 继承 → 拒绝
      else if (current === false) next = true      // 拒绝 → 允许
      else next = undefined                         // 允许 → 继承（恢复）
      const newPerms = { ...prev.permissions }
      if (next === undefined) {
        delete newPerms[key]
      } else {
        newPerms[key] = next
      }
      return { ...prev, permissions: newPerms }
    })
  }

  const toggleGroup = (gid) => {
    setEditForm(prev => ({
      ...prev,
      group_ids: prev.group_ids.includes(gid)
        ? prev.group_ids.filter(x => x !== gid)
        : [...prev.group_ids, gid]
    }))
  }

  const toggleTitleInPanel = (titleId) => {
    setEditForm(prev => ({
      ...prev,
      title_ids: prev.title_ids.includes(titleId)
        ? prev.title_ids.filter(x => x !== titleId)
        : [...prev.title_ids, titleId]
    }))
  }

  const toggleReviewCategory = (catId) => {
    setUserReviewCategories(prev =>
      prev.includes(catId)
        ? prev.filter(x => x !== catId)
        : [...prev, catId]
    )
  }

  const saveReviewCategories = async () => {
    if (!editingUser) return
    try {
      const res = await fetch(`/api/admin/users/${editingUser.id}/review-categories`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ category_ids: userReviewCategories })
      })
      const data = await res.json()
      if (data.success) {
        alert('审核分类范围已更新')
      } else {
        alert(data.error || '保存失败')
      }
    } catch (e) {
      alert('保存失败: ' + e.message)
    }
  }

  const getPermissionSourceTag = (source) => {
    if (!source) return null
    if (source === 'superadmin') {
      return { label: '超级管理员', bg: '#f3e8ff', text: '#7e22ce', border: '#d8b4fe' }
    }
    if (source === 'role') {
      return { label: '角色', bg: '#dbeafe', text: '#1e40af', border: '#93c5fd' }
    }
    if (source.startsWith('group:')) {
      const groupName = source.slice(6)
      return { label: groupName, bg: '#dcfce7', text: '#166534', border: '#86efac' }
    }
    if (source === 'user') {
      return { label: '个人', bg: '#ffedd5', text: '#c2410c', border: '#fdba74' }
    }
    return null
  }

  const roleColors = {
    superadmin: { bg: '#fef3c7', text: '#92400e', label: '超级管理员' },
    admin: { bg: '#dbeafe', text: '#1e40af', label: '管理员' },
    photographer: { bg: '#f3f4f6', text: '#374151', label: '摄影师' },
    user: { bg: '#f3f4f6', text: '#374151', label: '摄影师' }
  }

  const displayGroupName = (ids) => {
    if (!ids || ids.length === 0) return '无'
    return ids.map(id => groups.find(g => g.id === id)?.name || `组${id}`).join('、')
  }

  const isReviewer = (u) => {
    return editForm?.role === 'reviewer' || editForm?.role === 'admin' || editForm?.role === 'superadmin' ||
      effectivePermissions?.['photos.review']
  }

  const inputStyle = (extra = {}) => ({
    width: '100%',
    padding: '10px',
    borderRadius: '8px',
    border: darkMode ? '1px solid #374151' : '1px solid #e5e7eb',
    background: darkMode ? '#111827' : '#f8f9fa',
    color: darkMode ? '#fff' : '#000',
    ...extra
  })

  const sidebarBg = darkMode ? '#1f2937' : '#fff'
  const sidebarBorder = darkMode ? '#374151' : '#e5e7eb'
  const sidebarText = darkMode ? '#fff' : '#111'

  // 检查用户是否具有审核相关权限
  const hasReviewPermission = editForm && (
    editForm.role === 'reviewer' ||
    editForm.role === 'admin' ||
    editForm.role === 'superadmin' ||
    Object.keys(effectivePermissions).some(k => k.startsWith('photos.review') && effectivePermissions[k])
  )

  return (
    <div>
      {/* 筛选栏 */}
      <div className="glass-surface" style={{
        display: 'flex',
        gap: '10px',
        flexWrap: 'wrap',
        marginBottom: '16px',
        padding: '16px',
        borderRadius: '12px',
        background: darkMode ? '#1f2937' : '#fff',
        border: darkMode ? '1px solid #374151' : '1px solid #e5e7eb',
        alignItems: 'center'
      }}>
        <Filter size={18} style={{ opacity: 0.5 }} />
        <select
          value={roleFilter}
          onChange={e => setRoleFilter(e.target.value)}
          style={{
            padding: '8px 12px',
            borderRadius: '8px',
            border: darkMode ? '1px solid #374151' : '1px solid #e5e7eb',
            background: darkMode ? '#111827' : '#f8f9fa',
            color: darkMode ? '#fff' : '#000',
            fontSize: '13px'
          }}
        >
          <option value="">全部角色</option>
          <option value="superadmin">超级管理员</option>
          <option value="admin">管理员</option>
          <option value="photographer">摄影师</option>
          <option value="reviewer">审核员</option>
          <option value="user">普通用户</option>
        </select>
        <select
          value={statusFilter}
          onChange={e => setStatusFilter(e.target.value)}
          style={{
            padding: '8px 12px',
            borderRadius: '8px',
            border: darkMode ? '1px solid #374151' : '1px solid #e5e7eb',
            background: darkMode ? '#111827' : '#f8f9fa',
            color: darkMode ? '#fff' : '#000',
            fontSize: '13px'
          }}
        >
          <option value="">全部状态</option>
          <option value="active">正常</option>
          <option value="banned">已封禁</option>
        </select>
        <select
          value={groupFilter}
          onChange={e => setGroupFilter(e.target.value)}
          style={{
            padding: '8px 12px',
            borderRadius: '8px',
            border: darkMode ? '1px solid #374151' : '1px solid #e5e7eb',
            background: darkMode ? '#111827' : '#f8f9fa',
            color: darkMode ? '#fff' : '#000',
            fontSize: '13px'
          }}
        >
          <option value="">全部用户组</option>
          {groups.map(g => (
            <option key={g.id} value={g.id}>{g.name}</option>
          ))}
        </select>
        <div style={{ flex: 1, minWidth: '200px', display: 'flex', gap: '8px', alignItems: 'center' }}>
          <Search size={16} style={{ opacity: 0.5 }} />
          <input
            placeholder="搜索用户名或邮箱..."
            value={searchText}
            onChange={e => setSearchText(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && doSearch()}
            style={{
              flex: 1,
              padding: '8px 12px',
              borderRadius: '8px',
              border: darkMode ? '1px solid #374151' : '1px solid #e5e7eb',
              background: darkMode ? '#111827' : '#f8f9fa',
              color: darkMode ? '#fff' : '#000',
              fontSize: '13px'
            }}
          />
          <button onClick={doSearch} style={{
            padding: '8px 14px',
            borderRadius: '8px',
            border: 'none',
            background: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
            color: '#fff',
            cursor: 'pointer',
            fontSize: '13px'
          }}>搜索</button>
          {searchText && (
            <button onClick={() => { setSearchText(''); setLocalUsers(users) }} style={{
              padding: '8px 12px',
              borderRadius: '8px',
              border: darkMode ? '1px solid #374151' : '1px solid #e5e7eb',
              background: 'transparent',
              cursor: 'pointer',
              color: darkMode ? '#fff' : '#333',
              fontSize: '13px'
            }}>清除</button>
          )}
        </div>
      </div>

      {/* 用户列表 + 编辑侧边栏 */}
      <div style={{ display: 'flex', gap: '20px', alignItems: 'flex-start' }}>
        {/* 表格 */}
        <div style={{ flex: 1, minWidth: 0 }}>
          {loading ? (
            <div style={{ textAlign: 'center', padding: '60px' }}>加载中...</div>
          ) : (
            <div className="glass-surface" style={{
              overflowX: 'auto',
              background: darkMode ? '#1f2937' : '#fff',
              borderRadius: '12px',
              border: darkMode ? '1px solid #374151' : '1px solid #e5e7eb'
            }}>
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead>
                  <tr style={{ borderBottom: darkMode ? '1px solid #374151' : '1px solid #e5e7eb' }}>
                    <th style={{ padding: '12px', textAlign: 'left', fontSize: '13px', opacity: 0.7 }}>ID</th>
                    <th style={{ padding: '12px', textAlign: 'left', fontSize: '13px', opacity: 0.7 }}>用户名</th>
                    <th style={{ padding: '12px', textAlign: 'left', fontSize: '13px', opacity: 0.7 }}>邮箱</th>
                    <th style={{ padding: '12px', textAlign: 'left', fontSize: '13px', opacity: 0.7 }}>角色</th>
                    <th style={{ padding: '12px', textAlign: 'left', fontSize: '13px', opacity: 0.7 }}>状态</th>
                    <th style={{ padding: '12px', textAlign: 'left', fontSize: '13px', opacity: 0.7 }}>用户组</th>
                    <th style={{ padding: '12px', textAlign: 'left', fontSize: '13px', opacity: 0.7 }}>操作</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredUsers.map(u => (
                    <tr key={u.id} style={{ borderBottom: darkMode ? '1px solid #374151' : '1px solid #f3f4f6' }}>
                      <td style={{ padding: '12px', fontSize: '13px', opacity: 0.6 }}>{u.id}</td>
                      <td style={{ padding: '12px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                          <Users size={16} style={{ opacity: 0.5 }} />
                          <strong style={{ fontSize: '14px' }}>{u.username}</strong>
                        </div>
                      </td>
                      <td style={{ padding: '12px', fontSize: '13px', opacity: 0.7 }}>{u.email}</td>
                      <td style={{ padding: '12px' }}>
                        <span style={{
                          padding: '3px 8px',
                          borderRadius: '6px',
                          fontSize: '11px',
                          background: roleColors[u.role]?.bg || '#f3f4f6',
                          color: roleColors[u.role]?.text || '#374151'
                        }}>
                          {roleColors[u.role]?.label || u.role}
                        </span>
                      </td>
                      <td style={{ padding: '12px' }}>
                        <span style={{ color: u.status === 'banned' ? '#ef4444' : '#10b981', fontSize: '13px' }}>
                          {u.status === 'banned'
                            ? `已封禁${u.ban_expires_at ? `（至 ${new Date(u.ban_expires_at).toLocaleString()}）` : '（永久）'}`
                            : '正常'}
                        </span>
                      </td>
                      <td style={{ padding: '12px', fontSize: '12px', opacity: 0.8 }}>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px' }}>
                          {u.group_ids && u.group_ids.length > 0
                            ? u.group_ids.map(gid => {
                                const g = groups.find(x => x.id === gid)
                                return g ? (
                                  <span key={gid} style={{
                                    padding: '2px 8px',
                                    borderRadius: '4px',
                                    fontSize: '11px',
                                    background: g.color ? `${g.color}20` : (darkMode ? '#374151' : '#f3f4f6'),
                                    color: g.color || (darkMode ? '#9ca3af' : '#6b7280'),
                                    border: g.color ? `1px solid ${g.color}40` : 'none'
                                  }}>
                                    {g.name}
                                  </span>
                                ) : null
                              })
                            : <span style={{ opacity: 0.5 }}>无</span>}
                        </div>
                      </td>
                      <td style={{ padding: '12px' }}>
                        <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                          <button onClick={() => openEditPanel(u)} style={{
                            padding: '5px 10px',
                            borderRadius: '6px',
                            border: '1px solid #667eea',
                            background: 'transparent',
                            color: '#667eea',
                            cursor: 'pointer',
                            fontSize: '12px',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '4px'
                          }}>
                            <Edit size={12} /> 编辑
                          </button>
                          {u.id !== currentUser?.id && (
                            <button onClick={() => handleDelete(u.id)} style={{
                              padding: '5px 10px',
                              borderRadius: '6px',
                              border: '1px solid #ef4444',
                              background: 'transparent',
                              color: '#ef4444',
                              cursor: 'pointer',
                              fontSize: '12px',
                              display: 'flex',
                              alignItems: 'center',
                              gap: '4px'
                            }}>
                              <Trash2 size={12} /> 删除
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {filteredUsers.length === 0 && (
                <div style={{ textAlign: 'center', padding: '40px', opacity: 0.5, fontSize: '14px' }}>
                  无匹配用户
                </div>
              )}
            </div>
          )}
        </div>

        {/* 编辑侧边栏 */}
        {editingUser && editForm && (
          <div className="glass-surface" style={{
            width: '420px',
            flexShrink: 0,
            background: sidebarBg,
            color: sidebarText,
            borderRadius: '16px',
            border: `1px solid ${sidebarBorder}`,
            boxShadow: '0 10px 40px rgba(0,0,0,0.2)',
            maxHeight: 'calc(100vh - 180px)',
            overflowY: 'auto',
            position: 'sticky',
            top: '20px'
          }}>
            {/* 侧边栏头部 */}
            <div style={{
              padding: '20px',
              borderBottom: `1px solid ${sidebarBorder}`,
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <UserCog size={22} color="#667eea" />
                <span style={{ fontSize: '16px', fontWeight: 600 }}>{editingUser.username}</span>
              </div>
              <button onClick={closeEditPanel} style={{
                background: 'transparent',
                border: 'none',
                cursor: 'pointer',
                color: darkMode ? '#9ca3af' : '#666',
                padding: '4px'
              }}>
                <X size={20} />
              </button>
            </div>

            <div style={{ padding: '16px 20px' }}>
              {/* 1. 基础信息 */}
              <Section title="基础信息" icon={<UserCog size={16} />} darkMode={darkMode}>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', marginBottom: '10px' }}>
                  <div>
                    <label style={{ fontSize: '12px', opacity: 0.7, display: 'block', marginBottom: '4px' }}>用户名</label>
                    <input value={editForm.username} onChange={e => setEditForm({...editForm, username: e.target.value})} style={inputStyle({ padding: '8px', fontSize: '13px' })} />
                  </div>
                  <div>
                    <label style={{ fontSize: '12px', opacity: 0.7, display: 'block', marginBottom: '4px' }}>邮箱</label>
                    <input value={editForm.email} onChange={e => setEditForm({...editForm, email: e.target.value})} style={inputStyle({ padding: '8px', fontSize: '13px' })} />
                  </div>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                  <div>
                    <label style={{ fontSize: '12px', opacity: 0.7, display: 'block', marginBottom: '4px' }}>角色</label>
                    <select value={editForm.role} onChange={e => setEditForm({...editForm, role: e.target.value})} style={inputStyle({ padding: '8px', fontSize: '13px' })}>
                      <option value="user">普通用户</option>
                      <option value="photographer">摄影师</option>
                      <option value="reviewer">审核员</option>
                      <option value="admin">管理员</option>
                      <option value="superadmin">超级管理员</option>
                    </select>
                  </div>
                  <div>
                    <label style={{ fontSize: '12px', opacity: 0.7, display: 'block', marginBottom: '4px' }}>当前状态</label>
                    <div style={{
                      padding: '8px 10px',
                      borderRadius: '8px',
                      background: darkMode ? '#111827' : '#f8f9fa',
                      fontSize: '13px',
                      color: editingUser.status === 'banned' ? '#ef4444' : '#10b981'
                    }}>
                      {editingUser.status === 'banned' ? '已封禁' : '正常'}
                    </div>
                  </div>
                </div>
              </Section>

              {/* 2. 封禁管理 */}
              <Section title="封禁管理" icon={<Ban size={16} />} darkMode={darkMode}>
                {editingUser.status === 'banned' ? (
                  <button onClick={handleUnban} style={{
                    padding: '8px 16px',
                    borderRadius: '8px',
                    border: 'none',
                    background: '#10b981',
                    color: '#fff',
                    cursor: 'pointer',
                    fontSize: '13px',
                    width: '100%'
                  }}>解封该用户</button>
                ) : (
                  <div>
                    <textarea
                      placeholder="封禁原因（可选）"
                      value={editForm.ban_reason}
                      onChange={e => setEditForm({...editForm, ban_reason: e.target.value})}
                      rows={2}
                      style={{
                        ...inputStyle({ padding: '8px', fontSize: '13px', marginBottom: '8px', fontFamily: 'inherit' }),
                        resize: 'vertical'
                      }}
                    />
                    <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap', marginBottom: '8px' }}>
                      <label style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer', fontSize: '13px' }}>
                        <input type="checkbox" checked={editForm.permanent} onChange={e => setEditForm({...editForm, permanent: e.target.checked})} />
                        永久封禁
                      </label>
                      {!editForm.permanent && (
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                          <span style={{ fontSize: '13px' }}>时长：</span>
                          <input
                            type="number"
                            min={1}
                            value={editForm.duration_hours}
                            onChange={e => setEditForm({...editForm, duration_hours: parseInt(e.target.value) || 1})}
                            style={{ width: '80px', padding: '6px', borderRadius: '6px', border: darkMode ? '1px solid #374151' : '1px solid #e5e7eb', background: darkMode ? '#111827' : '#f8f9fa', color: darkMode ? '#fff' : '#000', fontSize: '13px' }}
                          />
                          <span style={{ fontSize: '13px' }}>小时</span>
                        </div>
                      )}
                    </div>
                    <button onClick={handleBan} style={{
                      padding: '8px 16px',
                      borderRadius: '8px',
                      border: 'none',
                      background: '#ef4444',
                      color: '#fff',
                      cursor: 'pointer',
                      fontSize: '13px',
                      width: '100%'
                    }}>封禁用户</button>
                  </div>
                )}
              </Section>

              {/* 3. 密码管理 */}
              <Section title="密码管理" icon={<Key size={16} />} darkMode={darkMode}>
                <div style={{ fontSize: '12px', opacity: 0.7, marginBottom: '10px' }}>
                  <Lock size={12} style={{ display: 'inline', verticalAlign: 'middle', marginRight: '4px' }} />
                  出于安全考虑，系统不保存密码明文，管理员可以为该用户重置密码。
                </div>
                <button onClick={handlePasswordChange} style={{
                  padding: '8px 16px',
                  borderRadius: '8px',
                  border: '1px solid #667eea',
                  background: 'transparent',
                  color: '#667eea',
                  cursor: 'pointer',
                  fontSize: '13px',
                  width: '100%',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '6px'
                }}>
                  <Lock size={14} /> 重置密码
                </button>
              </Section>

              {/* 4. 用户组分配 */}
              <Section title="用户组分配" icon={<Shield size={16} />} darkMode={darkMode}>
                <div style={{ fontSize: '12px', opacity: 0.6, marginBottom: '10px' }}>
                  勾选后用户将继承该组的部分权限。
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                  {groups.length === 0 ? (
                    <div style={{ fontSize: '12px', opacity: 0.5 }}>暂无用户组，请前往「用户组管理」创建。</div>
                  ) : groups.map(g => {
                    const checked = editForm.group_ids.includes(g.id)
                    return (
                      <div
                        key={g.id}
                        onClick={() => toggleGroup(g.id)}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '6px',
                          padding: '6px 12px',
                          borderRadius: '8px',
                          cursor: 'pointer',
                          border: `2px solid ${checked ? (g.color || '#6366f1') : (darkMode ? '#374151' : '#e5e7eb')}`,
                          background: checked ? `${g.color}20` : 'transparent',
                          fontSize: '13px'
                        }}
                      >
                        {checked ? <CheckSquare size={14} color={g.color} /> : <Square size={14} color={darkMode ? '#999' : '#999'} />}
                        <span>{g.name}</span>
                      </div>
                    )
                  })}
                </div>
              </Section>

              {/* 5. 称号管理 */}
              <Section title="称号管理" icon={<Award size={16} />} darkMode={darkMode}>
                <div style={{ fontSize: '12px', opacity: 0.6, marginBottom: '10px' }}>
                  为用户分配称号，称号将展示在用户个人主页。
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                  {titlesLibrary.length === 0 ? (
                    <div style={{ fontSize: '12px', opacity: 0.5 }}>称号库为空。</div>
                  ) : titlesLibrary.map(t => {
                    const checked = editForm.title_ids.includes(t.id)
                    return (
                      <div
                        key={t.id}
                        onClick={() => toggleTitleInPanel(t.id)}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '6px',
                          padding: '6px 12px',
                          borderRadius: '8px',
                          cursor: 'pointer',
                          border: `2px solid ${checked ? (t.border_color || '#8b5cf6') : (darkMode ? '#374151' : '#e5e7eb')}`,
                          background: checked ? t.bg_color : 'transparent',
                          fontSize: '13px'
                        }}
                      >
                        {checked ? <CheckSquare size={14} color={t.text_color} /> : <Square size={14} color={darkMode ? '#999' : '#999'} />}
                        <span>{t.icon} {t.name}</span>
                      </div>
                    )
                  })}
                </div>
              </Section>

              {/* 6. 审核分类范围 */}
              {hasReviewPermission && (
                <Section title="审核分类范围" icon={<Layers size={16} />} darkMode={darkMode}>
                  <div style={{ fontSize: '12px', opacity: 0.6, marginBottom: '10px' }}>
                    选择该审核员可审核的分类范围。
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginBottom: '10px' }}>
                    {categories.length === 0 ? (
                      <div style={{ fontSize: '12px', opacity: 0.5 }}>暂无分类数据</div>
                    ) : categories.map(cat => {
                      const checked = userReviewCategories.includes(cat.id)
                      return (
                        <div
                          key={cat.id}
                          onClick={() => toggleReviewCategory(cat.id)}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '6px',
                            padding: '6px 12px',
                            borderRadius: '8px',
                            cursor: 'pointer',
                            border: `2px solid ${checked ? (cat.color || '#6366f1') : (darkMode ? '#374151' : '#e5e7eb')}`,
                            background: checked ? `${cat.color || '#6366f1'}20` : 'transparent',
                            fontSize: '13px'
                          }}
                        >
                          {checked ? <CheckSquare size={14} color={cat.color || '#6366f1'} /> : <Square size={14} color={darkMode ? '#999' : '#999'} />}
                          <span>{cat.name}</span>
                        </div>
                      )
                    })}
                  </div>
                  <button onClick={saveReviewCategories} style={{
                    padding: '7px 14px',
                    borderRadius: '8px',
                    border: 'none',
                    background: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
                    color: '#fff',
                    cursor: 'pointer',
                    fontSize: '12px',
                    width: '100%',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '6px'
                  }}>
                    <Save size={14} /> 保存审核分类范围
                  </button>
                </Section>
              )}

              {/* 7. 细粒度权限 */}
              <Section title="细粒度权限" icon={<Shield size={16} />} darkMode={darkMode}>
                <div style={{ fontSize: '12px', opacity: 0.6, marginBottom: '10px' }}>
                  点击权限可三态切换：<span style={{color:'#9ca3af'}}>□ 继承</span> → <span style={{color:'#ef4444'}}>✕ 拒绝</span> → <span style={{color:'#10b981'}}>✓ 允许</span> → <span style={{color:'#9ca3af'}}>□ 继承</span>
                </div>
                <div style={{ display: 'grid', gap: '6px' }}>
                  {permissionsSpec.map(p => {
                    const isEffective = !!effectivePermissions[p.key]
                    const source = permissionSources[p.key]
                    const sourceTag = getPermissionSourceTag(source)
                    const isSuperadmin = source === 'superadmin'
                    const personalOverride = editForm.permissions[p.key]
                    // 确定显示状态
                    let borderColor, bgColor, icon, textColor, cursorStyle
                    if (isSuperadmin) {
                      borderColor = '#a855f7'
                      bgColor = 'rgba(168, 85, 247, 0.1)'
                      icon = <CheckSquare size={14} color="#a855f7" />
                      textColor = undefined
                      cursorStyle = 'not-allowed'
                    } else if (personalOverride === true) {
                      borderColor = '#10b981'
                      bgColor = 'rgba(16,185,129,0.08)'
                      icon = <CheckSquare size={14} color="#10b981" />
                      textColor = undefined
                      cursorStyle = 'pointer'
                    } else if (personalOverride === false) {
                      borderColor = '#ef4444'
                      bgColor = 'rgba(239,68,68,0.08)'
                      icon = <X size={14} color="#ef4444" />
                      textColor = '#ef4444'
                      cursorStyle = 'pointer'
                    } else {
                      // 继承状态
                      borderColor = isEffective ? (darkMode ? '#374151' : '#e5e7eb') : (darkMode ? '#374151' : '#e5e7eb')
                      bgColor = 'transparent'
                      icon = isEffective
                        ? <Square size={14} color={darkMode ? '#9ca3af' : '#9ca3af'} />
                        : <Square size={14} color={darkMode ? '#555' : '#d1d5db'} />
                      textColor = isEffective ? undefined : (darkMode ? '#555' : '#d1d5db')
                      cursorStyle = 'pointer'
                    }
                    return (
                      <div
                        key={p.key}
                        onClick={() => { if (!isSuperadmin) togglePermission(p.key) }}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '8px',
                          padding: '8px 12px',
                          borderRadius: '6px',
                          cursor: cursorStyle,
                          border: `1px solid ${borderColor}`,
                          background: bgColor,
                          opacity: isSuperadmin ? 0.9 : (personalOverride === false ? 0.7 : 1),
                          fontSize: '13px',
                          textDecoration: personalOverride === false ? 'line-through' : 'none',
                          color: textColor || 'inherit'
                        }}
                      >
                        <div style={{ flexShrink: 0 }}>{icon}</div>
                        <div style={{ flex: 1 }}>{p.label}</div>
                        {personalOverride === true && (
                          <span style={{
                            flexShrink: 0, padding: '2px 6px', borderRadius: '10px', fontSize: '10px',
                            fontWeight: 500, background: 'rgba(16,185,129,0.15)', color: '#10b981',
                            border: '1px solid rgba(16,185,129,0.3)'
                          }}>允许</span>
                        )}
                        {personalOverride === false && (
                          <span style={{
                            flexShrink: 0, padding: '2px 6px', borderRadius: '10px', fontSize: '10px',
                            fontWeight: 500, background: 'rgba(239,68,68,0.15)', color: '#ef4444',
                            border: '1px solid rgba(239,68,68,0.3)'
                          }}>拒绝</span>
                        )}
                        {sourceTag && personalOverride === undefined && (
                          <span style={{
                            flexShrink: 0, padding: '2px 6px', borderRadius: '10px', fontSize: '10px',
                            fontWeight: 500, background: sourceTag.bg, color: sourceTag.text,
                            border: `1px solid ${sourceTag.border}`
                          }}>
                            {sourceTag.label}
                          </span>
                        )}
                      </div>
                    )
                  })}
                </div>
              </Section>

              {/* 底部操作 */}
              <div style={{ display: 'flex', gap: '8px', marginTop: '16px', paddingTop: '16px', borderTop: `1px solid ${sidebarBorder}` }}>
                <button onClick={closeEditPanel} style={{
                  flex: 1,
                  padding: '9px',
                  borderRadius: '8px',
                  border: darkMode ? '1px solid #374151' : '1px solid #d1d5db',
                  background: 'transparent',
                  cursor: 'pointer',
                  fontSize: '13px',
                  color: darkMode ? '#fff' : '#333'
                }}>取消</button>
                <button onClick={saveUser} style={{
                  flex: 2,
                  padding: '9px',
                  borderRadius: '8px',
                  border: 'none',
                  background: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
                  color: '#fff',
                  cursor: 'pointer',
                  fontSize: '13px',
                  fontWeight: 500,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '6px'
                }}>
                  <Save size={14} /> 保存所有更改
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

// ============================================================
//  Tab 2 辅助组件: 用户组管理
// ============================================================
function GroupsTab({ darkMode, groups, permissionCategories, permissionsSpec, onRefresh, token }) {
  const [editingId, setEditingId] = useState(null)
  const [editForm, setEditForm] = useState(null)
  const [newGroup, setNewGroup] = useState({ name: '', description: '', color: '#6366f1', permissions: {} })
  const [expandedCats, setExpandedCats] = useState({})

  useEffect(() => {
    const expanded = {}
    ;(permissionCategories || []).forEach(c => { expanded[c.id] = true })
    setExpandedCats(expanded)
  }, [permissionCategories])

  const handleAdd = () => {
    if (!newGroup.name.trim()) { alert('请输入用户组名称'); return }
    fetch('/api/admin/groups', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(newGroup)
    }).then(r => r.json()).then(d => {
      if (d.success) {
        setNewGroup({ name: '', description: '', color: '#6366f1', permissions: {} })
        onRefresh()
      }
    })
  }

  const openEdit = (g) => {
    setEditingId(g.id)
    setEditForm({
      name: g.name, description: g.description || '', color: g.color || '#6366f1',
      permissions: { ...(g.permissions || {}) }, sort_order: g.sort_order || 0, is_system: g.is_system
    })
  }

  const saveEdit = (id) => {
    fetch(`/api/admin/groups/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(editForm)
    }).then(r => r.json()).then(d => { if (d.success) { setEditingId(null); setEditForm(null); onRefresh() } })
  }

  const handleDelete = (id) => {
    if (!confirm('确定删除该用户组？属于该组的用户将自动失去该组权限。')) return
    fetch(`/api/admin/groups/${id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` }
    }).then(r => r.json()).then(d => { if (d.success) onRefresh() })
  }

  const handleMove = (idx, direction) => {
    const sorted = [...groups].sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0))
    if (direction === 'up' && idx === 0) return
    if (direction === 'down' && idx === sorted.length - 1) return
    const swapIdx = direction === 'up' ? idx - 1 : idx + 1
    const orders = [
      { id: sorted[idx].id, sort_order: sorted[swapIdx].sort_order },
      { id: sorted[swapIdx].id, sort_order: sorted[idx].sort_order }
    ]
    fetch('/api/admin/groups/reorder', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ orders })
    }).then(r => r.json()).then(d => { if (d.success) onRefresh() })
  }

  const togglePerm = (permKey, formType) => {
    if (formType === 'edit') {
      setEditForm(prev => ({ ...prev, permissions: { ...prev.permissions, [permKey]: !prev.permissions[permKey] } }))
    } else {
      setNewGroup(prev => ({ ...prev, permissions: { ...prev.permissions, [permKey]: !prev.permissions[permKey] } }))
    }
  }

  const toggleCategory = (catId, formType) => {
    const cat = permissionCategories.find(c => c.id === catId)
    if (!cat) return
    const perms = cat.permissions
    const form = formType === 'edit' ? editForm : newGroup
    const allChecked = perms.every(p => form.permissions[p.key])
    const newPerms = { ...form.permissions }
    perms.forEach(p => { newPerms[p.key] = !allChecked })
    if (formType === 'edit') {
      setEditForm(prev => ({ ...prev, permissions: newPerms }))
    } else {
      setNewGroup(prev => ({ ...prev, permissions: newPerms }))
    }
  }

  const toggleExpand = (catId) => {
    setExpandedCats(prev => ({ ...prev, [catId]: !prev[catId] }))
  }

  const countEnabledPerms = (perms) => Object.values(perms || {}).filter(Boolean).length

  const inputStyle = (extra = {}) => ({
    width: '100%',
    padding: '10px',
    borderRadius: '8px',
    border: darkMode ? '1px solid #374151' : '1px solid #e5e7eb',
    background: darkMode ? '#111827' : '#f8f9fa',
    color: darkMode ? '#fff' : '#000',
    ...extra
  })

  const renderPermissionCategory = (cat, formType) => {
    const form = formType === 'edit' ? editForm : newGroup
    const catPerms = cat.permissions
    const enabledCount = catPerms.filter(p => form.permissions[p.key]).length
    const allChecked = enabledCount === catPerms.length
    const someChecked = enabledCount > 0 && !allChecked
    const isExpanded = expandedCats[cat.id]

    return (
      <div key={cat.id} style={{
        border: darkMode ? '1px solid #374151' : '1px solid #e5e7eb',
        borderRadius: '10px',
        marginBottom: '8px',
        overflow: 'hidden'
      }}>
        <div
          onClick={() => toggleExpand(cat.id)}
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '10px 14px',
            background: darkMode ? 'rgba(99,102,241,0.08)' : 'rgba(99,102,241,0.04)',
            cursor: 'pointer',
            userSelect: 'none'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            {isExpanded ? <ChevronDownIcon size={14} /> : <ChevronRight size={14} />}
            <span style={{ fontSize: '13px', fontWeight: 600 }}>{cat.name}</span>
            <span style={{
              fontSize: '11px',
              padding: '2px 6px',
              borderRadius: '8px',
              background: enabledCount > 0 ? 'rgba(16,185,129,0.15)' : (darkMode ? '#374151' : '#f3f4f6'),
              color: enabledCount > 0 ? '#10b981' : (darkMode ? '#9ca3af' : '#6b7280')
            }}>
              {enabledCount}/{catPerms.length}
            </span>
          </div>
          <div
            onClick={(e) => { e.stopPropagation(); toggleCategory(cat.id, formType) }}
            style={{ display: 'flex', alignItems: 'center', gap: '4px', cursor: 'pointer', fontSize: '11px', color: '#6366f1' }}
          >
            {allChecked
              ? <CheckSquare size={13} color="#10b981" />
              : (someChecked
                  ? <div style={{width:13,height:13,border:'2px solid #6366f1',borderRadius:2,background:'rgba(99,102,241,0.2)'}} />
                  : <Square size={13} />
                )
            }
            全选
          </div>
        </div>
        {isExpanded && (
          <div style={{ padding: '10px 14px' }}>
            <p style={{ fontSize: '11px', opacity: 0.6, margin: '0 0 10px' }}>{cat.description}</p>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: '6px' }}>
              {catPerms.map(p => {
                const checked = !!form.permissions[p.key]
                return (
                  <div
                    key={p.key}
                    onClick={() => togglePerm(p.key, formType)}
                    style={{
                      display: 'flex',
                      alignItems: 'flex-start',
                      gap: '6px',
                      padding: '8px 10px',
                      borderRadius: '6px',
                      cursor: 'pointer',
                      border: `1px solid ${checked ? '#10b981' : (darkMode ? '#374151' : '#e5e7eb')}`,
                      background: checked ? 'rgba(16,185,129,0.08)' : 'transparent',
                      fontSize: '12px'
                    }}
                  >
                    <div style={{ marginTop: '1px' }}>
                      {checked ? <CheckSquare size={13} color="#10b981" /> : <Square size={13} color={darkMode ? '#6b7280' : '#9ca3af'} />}
                    </div>
                    <div style={{ flex: 1 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '4px', fontWeight: 500 }}>
                        {p.label}
                        {p.dangerous && <AlertTriangle size={10} color="#ef4444" />}
                      </div>
                      {p.description && <div style={{ fontSize: '10px', opacity: 0.6, marginTop: '1px' }}>{p.description}</div>}
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        )}
      </div>
    )
  }

  const renderGroupPermissionsBadges = (g) => {
    const enabledKeys = Object.keys(g.permissions || {}).filter(k => g.permissions[k])
    if (enabledKeys.length === 0) {
      return <span style={{ fontSize: '11px', opacity: 0.5 }}>未分配特殊权限</span>
    }
    const catCounts = {}
    enabledKeys.forEach(key => {
      const p = permissionsSpec.find(x => x.key === key)
      const catName = p?.category_name || '其他'
      catCounts[catName] = (catCounts[catName] || 0) + 1
    })
    return (
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px', marginTop: '6px' }}>
        {Object.entries(catCounts).map(([catName, count]) => (
          <span key={catName} style={{
            padding: '2px 8px',
            borderRadius: '6px',
            fontSize: '10px',
            background: 'rgba(99,102,241,0.12)',
            color: '#6366f1'
          }}>
            {catName}: {count}项
          </span>
        ))}
        <span style={{
          padding: '2px 8px',
          borderRadius: '6px',
          fontSize: '10px',
          background: 'rgba(16,185,129,0.12)',
          color: '#10b981'
        }}>
          共 {enabledKeys.length} 项权限
        </span>
      </div>
    )
  }

  const sorted = [...groups].sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0))

  return (
    <div>
      {/* 添加新用户组 */}
      <div className="glass-surface" style={{
        padding: '20px',
        borderRadius: '12px',
        background: darkMode ? '#1f2937' : '#fff',
        border: darkMode ? '1px solid #374151' : '1px solid #e5e7eb',
        marginBottom: '16px'
      }}>
        <h2 style={{ margin: '0 0 14px', fontSize: '16px', display: 'flex', alignItems: 'center', gap: '8px' }}>
          <Plus size={18} color="#667eea" /> 添加新用户组
        </h2>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 100px', gap: '10px', marginBottom: '14px' }}>
          <input placeholder="用户组名称 *" value={newGroup.name} onChange={e => setNewGroup({...newGroup, name: e.target.value})} style={inputStyle()} />
          <input placeholder="描述" value={newGroup.description} onChange={e => setNewGroup({...newGroup, description: e.target.value})} style={inputStyle()} />
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <span style={{ fontSize: '12px', opacity: 0.7 }}>颜色</span>
            <input type="color" value={newGroup.color} onChange={e => setNewGroup({...newGroup, color: e.target.value})} style={{ padding: '4px', borderRadius: '6px', border: darkMode ? '1px solid #374151' : '1px solid #e5e7eb', height: '40px', cursor: 'pointer', flex: 1 }} />
          </div>
        </div>
        <div style={{ marginBottom: '14px' }}>
          <div style={{ fontSize: '12px', opacity: 0.8, marginBottom: '8px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span>权限配置（按模块分类）:</span>
            <span style={{ fontSize: '11px', color: '#6366f1' }}>已选择 {countEnabledPerms(newGroup.permissions)} 项权限</span>
          </div>
          {permissionCategories.map(cat => renderPermissionCategory(cat, 'new'))}
        </div>
        <button onClick={handleAdd} style={{
          padding: '8px 20px',
          borderRadius: '8px',
          border: 'none',
          background: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
          color: '#fff',
          cursor: 'pointer',
          fontSize: '13px',
          fontWeight: 500,
          display: 'inline-flex',
          alignItems: 'center',
          gap: '6px'
        }}>
          <Plus size={14} /> 添加用户组
        </button>
      </div>

      {/* 用户组列表 */}
      <div style={{ display: 'grid', gap: '10px' }}>
        {sorted.length === 0 ? (
          <div className="glass-surface" style={{
            padding: '40px',
            textAlign: 'center',
            borderRadius: '12px',
            background: darkMode ? '#1f2937' : '#fff',
            border: darkMode ? '1px solid #374151' : '1px solid #e5e7eb',
            opacity: 0.6
          }}>
            暂无用户组。请在上方创建。
          </div>
        ) : sorted.map((g, idx) => (
          <div key={g.id} className="glass-surface" style={{
            padding: '18px',
            borderRadius: '10px',
            background: darkMode ? '#1f2937' : '#fff',
            border: darkMode ? '1px solid #374151' : '1px solid #e5e7eb'
          }}>
            {editingId === g.id && editForm ? (
              <div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 100px', gap: '8px', marginBottom: '14px' }}>
                  <input value={editForm.name} onChange={e => setEditForm({...editForm, name: e.target.value})} placeholder="名称" style={inputStyle({ padding: '8px', fontSize: '13px' })} />
                  <input value={editForm.description} onChange={e => setEditForm({...editForm, description: e.target.value})} placeholder="描述" style={inputStyle({ padding: '8px', fontSize: '13px' })} />
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <input type="color" value={editForm.color} onChange={e => setEditForm({...editForm, color: e.target.value})} style={{ padding: '3px', borderRadius: '6px', cursor: 'pointer', flex: 1, height: '36px', border: darkMode ? '1px solid #374151' : '1px solid #e5e7eb' }} />
                  </div>
                </div>
                {editForm.is_system && (
                  <div style={{
                    padding: '6px 10px',
                    borderRadius: '6px',
                    background: 'rgba(59,130,246,0.1)',
                    color: '#3b82f6',
                    fontSize: '11px',
                    marginBottom: '10px'
                  }}>
                    这是系统内置用户组，建议谨慎修改权限
                  </div>
                )}
                <div style={{ marginBottom: '14px' }}>
                  <div style={{ fontSize: '12px', marginBottom: '8px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span>权限设置:</span>
                    <span style={{ fontSize: '11px', color: '#6366f1' }}>已选择 {countEnabledPerms(editForm.permissions)} 项权限</span>
                  </div>
                  {permissionCategories.map(cat => renderPermissionCategory(cat, 'edit'))}
                </div>
                <div style={{ display: 'flex', gap: '8px' }}>
                  <button onClick={() => saveEdit(g.id)} style={{
                    padding: '7px 16px',
                    borderRadius: '6px',
                    border: 'none',
                    background: '#10b981',
                    color: '#fff',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                    fontSize: '13px'
                  }}>
                    <Save size={13} /> 保存
                  </button>
                  <button onClick={() => { setEditingId(null); setEditForm(null) }} style={{
                    padding: '7px 16px',
                    borderRadius: '6px',
                    border: darkMode ? '1px solid #374151' : '1px solid #e5e7eb',
                    background: 'transparent',
                    color: darkMode ? '#fff' : '#333',
                    cursor: 'pointer',
                    fontSize: '13px'
                  }}>
                    取消
                  </button>
                </div>
              </div>
            ) : (
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '10px' }}>
                <div style={{ flex: 1, minWidth: '200px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px', flexWrap: 'wrap' }}>
                    <div style={{ width: '12px', height: '12px', borderRadius: '4px', background: g.color || '#6366f1' }} />
                    <strong style={{ fontSize: '14px' }}>{g.name}</strong>
                    {g.is_system && (
                      <span style={{ padding: '1px 6px', borderRadius: '4px', fontSize: '10px', background: 'rgba(59,130,246,0.15)', color: '#3b82f6' }}>系统组</span>
                    )}
                    <span style={{ padding: '1px 6px', borderRadius: '4px', fontSize: '11px', background: darkMode ? '#374151' : '#f3f4f6', opacity: 0.8 }}>{g.user_count || 0} 名用户</span>
                  </div>
                  {g.description && <div style={{ fontSize: '12px', opacity: 0.7, marginBottom: '4px' }}>{g.description}</div>}
                  {renderGroupPermissionsBadges(g)}
                </div>
                <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                  <button onClick={() => handleMove(idx, 'up')} disabled={idx === 0} style={{
                    padding: '5px 8px', borderRadius: '6px', border: '1px solid #e5e7eb',
                    background: idx === 0 ? '#f3f4f6' : 'transparent',
                    color: darkMode ? '#fff' : '#333',
                    cursor: idx === 0 ? 'not-allowed' : 'pointer',
                    opacity: idx === 0 ? 0.4 : 1
                  }}><ChevronUp size={14} /></button>
                  <button onClick={() => handleMove(idx, 'down')} disabled={idx === sorted.length - 1} style={{
                    padding: '5px 8px', borderRadius: '6px', border: '1px solid #e5e7eb',
                    background: idx === sorted.length - 1 ? '#f3f4f6' : 'transparent',
                    color: darkMode ? '#fff' : '#333',
                    cursor: idx === sorted.length - 1 ? 'not-allowed' : 'pointer',
                    opacity: idx === sorted.length - 1 ? 0.4 : 1
                  }}><ChevronDown size={14} /></button>
                  <button onClick={() => openEdit(g)} style={{
                    padding: '6px 10px', borderRadius: '6px', border: '1px solid #667eea',
                    background: 'transparent', color: '#667eea', cursor: 'pointer',
                    display: 'flex', alignItems: 'center', gap: '4px', fontSize: '12px'
                  }}><Edit size={12} /> 编辑</button>
                {!g.is_system && (
                    <button onClick={() => handleDelete(g.id)} style={{
                      padding: '6px 10px', borderRadius: '6px', border: '1px solid #ef4444',
                      background: 'transparent', color: '#ef4444', cursor: 'pointer',
                      display: 'flex', alignItems: 'center', gap: '4px', fontSize: '12px'
                    }}><Trash2 size={12} /> 删除</button>
                  )}
                </div>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}

// ============================================================
//  Tab 3 辅助组件: 称号库管理
// ============================================================
function TitlesTab({ darkMode, titlesLibrary, onRefresh, token }) {
  const [titles, setTitles] = useState([])
  const [loading, setLoading] = useState(true)
  const [showEditor, setShowEditor] = useState(false)
  const [editing, setEditing] = useState(null)
  const [form, setForm] = useState({ name: '', icon: '🎖️', description: '', bg_color: '#ede9fe', text_color: '#7c3aed', border_color: '#8b5cf6', sort_order: 50 })
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    setTitles(titlesLibrary)
    setLoading(false)
  }, [titlesLibrary])

  const openNew = () => {
    setEditing(null)
    setForm({ name: '', icon: '🎖️', description: '', bg_color: '#ede9fe', text_color: '#7c3aed', border_color: '#8b5cf6', sort_order: (titles.length + 1) * 10 })
    setShowEditor(true)
  }

  const openEdit = (t) => {
    setEditing(t)
    setForm({
      name: t.name || '', icon: t.icon || '🎖️', description: t.description || '',
      bg_color: t.bg_color || '#ede9fe', text_color: t.text_color || '#7c3aed',
      border_color: t.border_color || '#8b5cf6', sort_order: typeof t.sort_order === 'number' ? t.sort_order : 50
    })
    setShowEditor(true)
  }

  const handleSubmit = async () => {
    if (!form.name.trim()) { alert('请填写称号名称'); return }
    setSaving(true)
    try {
      let res, data
      if (editing) {
        res = await fetch(`/api/admin/titles/${editing.id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify(form)
        })
      } else {
        res = await fetch('/api/admin/titles', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify(form)
        })
      }
      data = await res.json()
      if (data.success) {
        setShowEditor(false)
        onRefresh()
      } else {
        alert(data.error || '保存失败')
      }
    } catch (e) { alert('保存失败'); console.error(e) }
    finally { setSaving(false) }
  }

  const handleDelete = async (t) => {
    if (!confirm(`确定删除称号"${t.name}"？拥有此称号的用户也会一并移除。`)) return
    try {
      const res = await fetch(`/api/admin/titles/${t.id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` }
      })
      const data = await res.json()
      if (data.success) onRefresh()
      else alert(data.error || '删除失败')
    } catch (e) { alert('删除失败') }
  }

  const colorPresets = [
    { bg: '#fef3c7', text: '#92400e', border: '#f59e0b', label: '金黄' },
    { bg: '#dbeafe', text: '#1e40af', border: '#3b82f6', label: '蓝色' },
    { bg: '#ede9fe', text: '#7c3aed', border: '#8b5cf6', label: '紫色' },
    { bg: '#ecfdf5', text: '#047857', border: '#10b981', label: '绿色' },
    { bg: '#fff7ed', text: '#c2410c', border: '#f97316', label: '橙色' },
    { bg: '#fdf2f8', text: '#be185d', border: '#ec4899', label: '粉色' },
    { bg: '#fee2e2', text: '#b91c1c', border: '#ef4444', label: '红色' },
    { bg: '#ecfeff', text: '#155e75', border: '#06b6d4', label: '青色' }
  ]

  const applyPreset = (p) => setForm(f => ({ ...f, bg_color: p.bg, text_color: p.text, border_color: p.border }))

  const sortedTitles = [...titles].sort((a, b) => (a.sort_order || 99) - (b.sort_order || 99))

  const cardBg = darkMode ? '#1f2937' : '#fff'
  const cardBorder = darkMode ? '#374151' : '#e5e7eb'
  const mutedText = darkMode ? '#9ca3af' : '#6b7280'
  const inputBg = darkMode ? '#374151' : '#fff'
  const inputBorder = darkMode ? '#4b5563' : '#d1d5db'

  const inputStyle = (bg, border, dm) => ({
    width: '100%', padding: '9px 12px', borderRadius: '8px',
    border: `1px solid ${border}`, background: bg, color: dm ? '#fff' : '#000',
    fontSize: '14px', outline: 'none', boxSizing: 'border-box'
  })

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px', flexWrap: 'wrap', gap: '12px' }}>
        <p style={{ margin: 0, fontSize: '14px', opacity: 0.7 }}>
          在此创建、编辑和删除称号。用户获得的称号会以设定的颜色和图标展示在个人主页。
        </p>
        <button onClick={openNew} style={{
          padding: '8px 16px',
          borderRadius: '8px',
          border: 'none',
          background: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
          color: '#fff',
          cursor: 'pointer',
          fontSize: '13px',
          fontWeight: 500,
          display: 'inline-flex',
          alignItems: 'center',
          gap: '6px'
        }}>
          <Plus size={14} /> 新建称号
        </button>
      </div>

      {loading ? (
        <div style={{ textAlign: 'center', padding: '40px' }}>加载中...</div>
      ) : sortedTitles.length === 0 ? (
        <div style={{ padding: '60px 20px', textAlign: 'center', background: cardBg, borderRadius: '12px', border: `1px solid ${cardBorder}` }} className="glass-surface">
          <Award size={40} color="#8b5cf6" style={{ opacity: 0.4 }} />
          <p style={{ marginTop: '12px', fontSize: '14px', opacity: 0.7 }}>称号库是空的，点击右上角「新建称号」开始创建吧</p>
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: '14px' }}>
          {sortedTitles.map(t => (
            <div key={t.id} className="glass-surface" style={{ background: cardBg, borderRadius: '12px', padding: '16px', border: `1px solid ${cardBorder}`, display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <span style={{
                  display: 'inline-flex', alignItems: 'center', gap: '5px',
                  padding: '5px 12px', borderRadius: '16px', fontSize: '13px',
                  background: t.bg_color, color: t.text_color, border: `1px solid ${t.border_color}`,
                  fontWeight: 600
                }}>
                  <span style={{ fontSize: '15px' }}>{t.icon}</span>{t.name}
                </span>
                <span style={{ fontSize: '10px', opacity: 0.5 }}>ID: {t.id}</span>
              </div>
              {t.description ? (
                <p style={{ margin: 0, fontSize: '12px', opacity: 0.7, minHeight: '28px' }}>{t.description}</p>
              ) : (
                <p style={{ margin: 0, fontSize: '12px', opacity: 0.5, fontStyle: 'italic', minHeight: '28px' }}>无描述</p>
              )}
              <div style={{ display: 'flex', gap: '6px', marginTop: 'auto' }}>
                <button onClick={() => openEdit(t)} style={{
                  flex: 1, padding: '6px 10px', borderRadius: '6px', border: '1px solid #8b5cf6',
                  background: 'transparent', color: '#8b5cf6', cursor: 'pointer', fontSize: '12px',
                  display: 'inline-flex', justifyContent: 'center', alignItems: 'center', gap: '4px'
                }}><Edit size={12} /> 编辑</button>
                <button onClick={() => handleDelete(t)} style={{
                  flex: 1, padding: '6px 10px', borderRadius: '6px', border: '1px solid #ef4444',
                  background: 'transparent', color: '#ef4444', cursor: 'pointer', fontSize: '12px',
                  display: 'inline-flex', justifyContent: 'center', alignItems: 'center', gap: '4px'
                }}><Trash2 size={12} /> 删除</button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* 编辑器弹窗 */}
      {showEditor && (
        <div onClick={() => !saving && setShowEditor(false)} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000 }}>
          <div onClick={e => e.stopPropagation()} className="glass-surface" style={{ background: cardBg, color: darkMode ? '#fff' : '#111', borderRadius: '16px', padding: '24px', width: '480px', maxWidth: '90vw', maxHeight: '85vh', overflowY: 'auto' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '18px' }}>
              <h2 style={{ margin: 0, fontSize: '18px' }}>{editing ? '编辑称号' : '新建称号'}</h2>
              <button onClick={() => setShowEditor(false)} style={{ background: 'transparent', border: 'none', cursor: 'pointer' }}><X size={18} /></button>
            </div>

            {/* 预览 */}
            <div style={{ padding: '14px', borderRadius: '10px', border: `1px dashed ${cardBorder}`, marginBottom: '18px', textAlign: 'center' }}>
              <span style={{ fontSize: '10px', opacity: 0.6, display: 'block', marginBottom: '6px' }}>预览</span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', padding: '5px 12px', borderRadius: '16px', fontSize: '14px', background: form.bg_color, color: form.text_color, border: `1px solid ${form.border_color}`, fontWeight: 600 }}>
                <span style={{ fontSize: '15px' }}>{form.icon || '🎖️'}</span>{form.name || '(称号名称)'}
              </span>
            </div>

            <FormField label="名称" required>
              <input type="text" value={form.name} onChange={e => setForm({...form, name: e.target.value})} placeholder="如：交通工具摄影达人" style={inputStyle(inputBg, inputBorder, darkMode)} />
            </FormField>

            <FormField label="图标 (可粘贴任意 emoji 或符号)">
              <input type="text" value={form.icon} onChange={e => setForm({...form, icon: e.target.value})} placeholder="🎖️" style={{ ...inputStyle(inputBg, inputBorder, darkMode), width: '80px' }} />
              <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap', marginTop: '6px' }}>
                {['🎖️','🏆','⭐','👑','✈️','🛩️','🚀','📷','🔥','💎','🎯','🌟','👁️','🗺️','🎨','⚡'].map(em => (
                  <button key={em} type="button" onClick={() => setForm({...form, icon: em})} style={{ fontSize: '16px', padding: '3px 6px', borderRadius: '6px', border: `1px solid ${inputBorder}`, background: inputBg, cursor: 'pointer', color: darkMode ? '#fff' : '#000' }}>{em}</button>
                ))}
              </div>
            </FormField>

            <FormField label="描述（可选）">
              <textarea value={form.description} onChange={e => setForm({...form, description: e.target.value})} placeholder="简述此称号的意义" rows={2} style={{ ...inputStyle(inputBg, inputBorder, darkMode), resize: 'vertical' }} />
            </FormField>

            <FormField label="配色方案">
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginBottom: '8px' }}>
                {colorPresets.map((p, i) => (
                  <button key={i} type="button" onClick={() => applyPreset(p)} style={{ padding: '3px 8px', fontSize: '11px', borderRadius: '6px', background: p.bg, color: p.text, border: `1px solid ${p.border}`, cursor: 'pointer', fontWeight: 500 }}>{p.label}</button>
                ))}
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '8px' }}>
                <ColorPicker label="背景色" value={form.bg_color} onChange={v => setForm({...form, bg_color: v})} darkMode={darkMode} />
                <ColorPicker label="文字色" value={form.text_color} onChange={v => setForm({...form, text_color: v})} darkMode={darkMode} />
                <ColorPicker label="边框色" value={form.border_color} onChange={v => setForm({...form, border_color: v})} darkMode={darkMode} />
              </div>
            </FormField>

            <FormField label="排序 (数字越小越靠前)">
              <input type="number" value={form.sort_order} onChange={e => setForm({...form, sort_order: Number(e.target.value) || 0})} style={inputStyle(inputBg, inputBorder, darkMode)} />
            </FormField>

            <div style={{ marginTop: '20px', display: 'flex', gap: '10px', justifyContent: 'flex-end' }}>
              <button onClick={() => setShowEditor(false)} disabled={saving} style={{ padding: '8px 16px', borderRadius: '8px', border: `1px solid ${inputBorder}`, background: 'transparent', cursor: 'pointer', fontSize: '13px', color: darkMode ? '#fff' : '#333' }}>取消</button>
              <button onClick={handleSubmit} disabled={saving} style={{ padding: '8px 16px', borderRadius: '8px', border: 'none', background: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)', color: '#fff', cursor: 'pointer', fontSize: '13px', fontWeight: 500, display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                <Check size={14} /> {saving ? '保存中...' : '保存'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

// ============================================================
//  Tab 4 辅助组件: 特权管理
// ============================================================
function PrivilegesTab({ darkMode, onRefresh, token }) {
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
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(privilegeForm)
      })
      if (!res.ok) throw new Error('请求失败: ' + res.status)
      const data = await res.json()
      if (data.success) {
        setMessage('保存成功')
        loadUsers()
        setInterval(() => setMessage(''), 2000)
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
      icon: <Video size={18} />,
      label: '上传视频',
      description: '允许用户上传视频作品',
      color: '#8b5cf6',
      type: 'toggle'
    },
    {
      key: 'skip_moderation',
      icon: <Shield size={18} />,
      label: '免审核发布',
      description: '上传的照片无需审核直接发布',
      color: '#10b981',
      type: 'toggle'
    }
  ]

  return (
    <div>
      {error && (
        <div style={{
          padding: '10px 14px', marginBottom: '16px', borderRadius: '8px',
          background: 'rgba(239, 68, 68, 0.1)', color: '#ef4444',
          display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px'
        }}>
          <AlertTriangle size={16} />
          {error}
        </div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: editingUser ? '1fr 380px' : '1fr', gap: '20px' }}>
        {/* 用户列表 */}
        <div className="glass-surface" style={{ background: cardBg, borderRadius: '14px', border: `1px solid ${cardBorder}`, padding: '18px' }}>
          <div style={{ position: 'relative', marginBottom: '14px' }}>
            <Search size={16} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: subTextColor }} />
            <input
              type="text"
              placeholder="搜索用户名/邮箱..."
              value={searchText}
              onChange={e => setSearchText(e.target.value)}
              style={{
                width: '100%', padding: '10px 12px 10px 40px', borderRadius: '10px',
                border: `1px solid ${cardBorder}`, background: inputBg, color: textColor,
                fontSize: '13px', boxSizing: 'border-box'
              }}
            />
          </div>

          {loading ? (
            <div style={{ textAlign: 'center', padding: '40px', opacity: 0.6 }}>加载中...</div>
          ) : users.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '40px', color: subTextColor }}>
              <User size={28} style={{ opacity: 0.3, marginBottom: '10px' }} />
              <p style={{ fontSize: '13px' }}>暂无用户</p>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              {users.map(u => (
                <div
                  key={u.id}
                  onClick={() => openPrivilegePanel(u)}
                  style={{
                    padding: '12px 14px', borderRadius: '8px',
                    border: `1px solid ${selectedUser?.id === u.id ? '#667eea' : cardBorder}`,
                    background: selectedUser?.id === u.id
                      ? darkMode ? 'rgba(102, 126, 234, 0.1)' : 'rgba(102, 126, 234, 0.05)'
                      : 'transparent',
                    cursor: 'pointer',
                    display: 'flex', alignItems: 'center', justifyContent: 'space-between',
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
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <div style={{
                      width: '36px', height: '36px', borderRadius: '50%',
                      background: 'linear-gradient(135deg, #667eea, #764ba2)',
                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                      color: '#fff', fontWeight: '600', fontSize: '13px'
                    }}>
                      {(u.name || u.username || '?').charAt(0).toUpperCase()}
                    </div>
                    <div>
                      <div style={{ fontWeight: '600', fontSize: '13px' }}>{u.name || u.username}</div>
                      <div style={{ fontSize: '11px', color: subTextColor }}>{u.email || ''}</div>
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    {(u.permissions?.['photos.upload_video'] || u.can_upload_video) && (
                      <span title="视频上传"><Video size={14} style={{ color: '#8b5cf6' }} /></span>
                    )}
                    {(u.priority_pass_count || 0) > 0 && (
                      <span style={{ fontSize: '11px', color: '#f59e0b', fontWeight: '600' }} title="优先次数">
                        ⚡ {u.priority_pass_count}
                      </span>
                    )}
                    <ChevronRight size={16} style={{ color: subTextColor }} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* 特权编辑面板 */}
        {editingUser && (
          <div className="glass-surface" style={{
            background: cardBg, borderRadius: '14px', border: `1px solid ${cardBorder}`,
            padding: '20px', position: 'sticky', top: '20px', height: 'fit-content'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '16px' }}>
              <h3 style={{ margin: 0, fontSize: '16px' }}>编辑特权</h3>
              <button onClick={() => setEditingUser(null)} style={{
                padding: '4px 6px', borderRadius: '6px', border: 'none',
                background: 'transparent', color: subTextColor, cursor: 'pointer'
              }}><X size={18} /></button>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', paddingBottom: '16px', marginBottom: '16px', borderBottom: `1px solid ${cardBorder}` }}>
              <div style={{
                width: '42px', height: '42px', borderRadius: '50%',
                background: 'linear-gradient(135deg, #667eea, #764ba2)',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                color: '#fff', fontWeight: '600', fontSize: '14px'
              }}>
                {(editingUser.name || editingUser.username || '?').charAt(0).toUpperCase()}
              </div>
              <div>
                <div style={{ fontWeight: '600', fontSize: '13px' }}>{editingUser.name || editingUser.username}</div>
                <div style={{ fontSize: '11px', color: subTextColor }}>{editingUser.email || ''}</div>
              </div>
            </div>

            {message && (
              <div style={{
                padding: '8px 12px', borderRadius: '8px', marginBottom: '14px', fontSize: '12px',
                background: message.includes('成功') ? 'rgba(16, 185, 129, 0.1)' : 'rgba(239, 68, 68, 0.1)',
                color: message.includes('成功') ? '#10b981' : '#ef4444'
              }}>
                {message}
              </div>
            )}

            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              {privilegeItems.map(item => (
                <div key={item.key} style={{
                  padding: '14px', borderRadius: '10px', border: `1px solid ${cardBorder}`,
                  background: darkMode ? 'rgba(255,255,255,0.02)' : 'rgba(0,0,0,0.01)'
                }}>
                  <div style={{ display: 'flex', alignItems: 'flex-start', gap: '10px' }}>
                    <div style={{
                      width: '36px', height: '36px', borderRadius: '8px',
                      background: `${item.color}20`, display: 'flex', alignItems: 'center', justifyContent: 'center',
                      color: item.color, flexShrink: 0
                    }}>
                      {item.icon}
                    </div>
                    <div style={{ flex: 1 }}>
                      <div style={{ fontWeight: '600', fontSize: '13px', marginBottom: '2px' }}>{item.label}</div>
                      <div style={{ fontSize: '11px', color: subTextColor, lineHeight: 1.4 }}>{item.description}</div>
                    </div>
                    {item.type === 'toggle' && (
                      <button
                        onClick={() => setPrivilegeForm(prev => ({ ...prev, [item.key]: !prev[item.key] }))}
                        style={{
                          width: '40px', height: '22px', borderRadius: '11px', border: 'none', cursor: 'pointer',
                          position: 'relative', flexShrink: 0,
                          background: privilegeForm[item.key]
                            ? `linear-gradient(135deg, ${item.color}, ${item.color}dd)`
                            : darkMode ? '#374151' : '#d1d5db',
                          transition: 'all 0.2s'
                        }}
                      >
                        <div style={{
                          position: 'absolute', top: '2px',
                          left: privilegeForm[item.key] ? '20px' : '2px',
                          width: '18px', height: '18px', borderRadius: '50%',
                          background: '#fff', transition: 'all 0.2s', boxShadow: '0 1px 3px rgba(0,0,0,0.2)'
                        }} />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>

            <button
              onClick={savePrivileges}
              disabled={saving}
              style={{
                width: '100%', marginTop: '20px', padding: '12px', borderRadius: '10px',
                border: 'none', background: 'linear-gradient(135deg, #667eea, #764ba2)',
                color: '#fff', fontSize: '14px', fontWeight: '600',
                cursor: saving ? 'not-allowed' : 'pointer', opacity: saving ? 0.7 : 1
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

// ============================================================
//  通用小组件
// ============================================================
function Section({ title, icon, children, darkMode }) {
  return (
    <div style={{
      marginBottom: '16px',
      padding: '14px',
      borderRadius: '10px',
      border: darkMode ? '1px solid #374151' : '1px solid #e5e7eb'
    }}>
      <h3 style={{
        margin: '0 0 10px',
        fontSize: '14px',
        display: 'flex',
        alignItems: 'center',
        gap: '6px',
        color: darkMode ? '#e5e7eb' : '#374151'
      }}>
        {icon} {title}
      </h3>
      {children}
    </div>
  )
}

function FormField({ label, required, children }) {
  return (
    <div style={{ marginBottom: '12px' }}>
      <label style={{ display: 'block', fontSize: '12px', fontWeight: 500, marginBottom: '5px' }}>
        {label}{required && <span style={{ color: '#ef4444', marginLeft: '2px' }}>*</span>}
      </label>
      {children}
    </div>
  )
}

function ColorPicker({ label, value, onChange, darkMode }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
      <span style={{ fontSize: '11px', opacity: 0.7 }}>{label}</span>
      <div style={{ display: 'flex', gap: '4px', alignItems: 'center' }}>
        <input type="color" value={value} onChange={e => onChange(e.target.value)} style={{ width: '32px', height: '28px', border: 'none', borderRadius: '4px', cursor: 'pointer', background: 'transparent', padding: 0 }} />
        <input type="text" value={value} onChange={e => onChange(e.target.value)} style={{ flex: 1, padding: '5px 6px', borderRadius: '6px', border: `1px solid ${darkMode ? '#4b5563' : '#d1d5db'}`, background: darkMode ? '#374151' : '#fff', color: darkMode ? '#fff' : '#000', fontSize: '11px', fontFamily: 'monospace' }} />
      </div>
    </div>
  )
}

// ============================================================
//  主组件
// ============================================================
function AdminUserManagement({ darkMode }) {
  const [activeTab, setActiveTab] = useState(0)
  const [users, setUsers] = useState([])
  const [groups, setGroups] = useState([])
  const [titlesLibrary, setTitlesLibrary] = useState([])
  const [permissionsSpec, setPermissionsSpec] = useState([])
  const [permissionCategories, setPermissionCategories] = useState([])
  const [loading, setLoading] = useState(true)
  const token = localStorage.getItem('transphotos_token')

  const loadAll = () => {
    setLoading(true)
    Promise.all([
      fetch('/api/admin/users', { headers: { Authorization: `Bearer ${token}` } }).then(r => r.json()),
      fetch('/api/admin/groups', { headers: { Authorization: `Bearer ${token}` } }).then(r => r.json()),
      fetch('/api/titles').then(r => r.json()),
      fetch('/api/admin/permissions/spec', { headers: { Authorization: `Bearer ${token}` } }).then(r => r.json())
    ]).then(([uData, gData, tData, pData]) => {
      if (uData.success) setUsers(uData.users)
      if (gData && gData.success) setGroups(gData.groups)
      if (tData.success) setTitlesLibrary(tData.titles)
      if (pData && pData.success) {
        setPermissionsSpec(pData.permissions || [])
        setPermissionCategories(pData.categories || [])
      }
      setLoading(false)
    }).catch(() => setLoading(false))
  }

  useEffect(() => { loadAll() }, [])

  const tabs = [
    { label: '用户列表', icon: <Users size={16} /> },
    { label: '用户组', icon: <Shield size={16} /> },
    { label: '称号库', icon: <Award size={16} /> },
    { label: '特权管理', icon: <Zap size={16} /> }
  ]

  return (
    <div style={{ padding: '40px 20px', maxWidth: '1400px', margin: '0 auto', color: darkMode ? '#fff' : '#111' }}>
      {/* 页面标题 */}
      <div style={{ marginBottom: '20px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
        <div>
          <h1 style={{ fontSize: '28px', margin: '0 0 8px', display: 'flex', alignItems: 'center', gap: '10px' }}>
            <UserCog size={28} color="#667eea" /> 综合用户管理
          </h1>
          <Link to="/admin" style={{ color: '#667eea', textDecoration: 'none', fontSize: '14px' }}>← 返回管理中心</Link>
        </div>
      </div>

      {/* Tab 导航 */}
      <div style={{
        display: 'flex',
        gap: '4px',
        marginBottom: '20px',
        padding: '4px',
        borderRadius: '12px',
        background: darkMode ? '#1f2937' : '#f3f4f6',
        border: darkMode ? '1px solid #374151' : '1px solid #e5e7eb'
      }}>
        {tabs.map((tab, idx) => (
          <button
            key={idx}
            onClick={() => setActiveTab(idx)}
            style={{
              flex: 1,
              padding: '10px 16px',
              borderRadius: '10px',
              border: 'none',
              background: activeTab === idx
                ? 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)'
                : 'transparent',
              color: activeTab === idx ? '#fff' : (darkMode ? '#9ca3af' : '#6b7280'),
              cursor: 'pointer',
              fontSize: '14px',
              fontWeight: activeTab === idx ? 600 : 400,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '8px',
              transition: 'all 0.2s'
            }}
          >
            {tab.icon}
            {tab.label}
          </button>
        ))}
      </div>

      {/* Tab 内容 */}
      <div>
        {activeTab === 0 && (
          <UserListTab
            darkMode={darkMode}
            users={users}
            groups={groups}
            titlesLibrary={titlesLibrary}
            permissionsSpec={permissionsSpec}
            loading={loading}
            onRefresh={loadAll}
            token={token}
          />
        )}
        {activeTab === 1 && (
          <GroupsTab
            darkMode={darkMode}
            groups={groups}
            permissionCategories={permissionCategories}
            permissionsSpec={permissionsSpec}
            onRefresh={loadAll}
            token={token}
          />
        )}
        {activeTab === 2 && (
          <TitlesTab
            darkMode={darkMode}
            titlesLibrary={titlesLibrary}
            onRefresh={loadAll}
            token={token}
          />
        )}
        {activeTab === 3 && (
          <PrivilegesTab
            darkMode={darkMode}
            onRefresh={loadAll}
            token={token}
          />
        )}
      </div>
    </div>
  )
}

export default AdminUserManagement