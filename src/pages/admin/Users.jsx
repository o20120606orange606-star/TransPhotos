import { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { Users, Shield, Edit, Trash2, Award, Search, Lock, Ban, ChevronRight, CheckSquare, Square, X, UserCog, Key, Zap } from 'lucide-react'
import { useAuth } from '../../contexts/AuthContext.jsx'

function AdminUsers({ darkMode }) {
  const [users, setUsers] = useState([])
  const [groups, setGroups] = useState([])
  const [titlesLibrary, setTitlesLibrary] = useState([])
  const [permissionsSpec, setPermissionsSpec] = useState([])
  const [loading, setLoading] = useState(true)
  const [searchText, setSearchText] = useState('')
  const { user } = useAuth()
  const token = localStorage.getItem('transphotos_token')

  // 编辑面板
  const [editingUser, setEditingUser] = useState(null)
  const [editForm, setEditForm] = useState(null)
  const [effectivePermissions, setEffectivePermissions] = useState({})
  const [permissionSources, setPermissionSources] = useState({})

  useEffect(() => { loadAll() }, [])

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
      if (pData && pData.success) setPermissionsSpec(pData.permissions)
      setLoading(false)
    }).catch(() => setLoading(false))
  }

  const doSearch = () => {
    if (!searchText.trim()) { loadAll(); return }
    fetch(`/api/admin/users/search?q=${encodeURIComponent(searchText)}`, { headers: { Authorization: `Bearer ${token}` } })
      .then(r => r.json()).then(d => { if (d.success) setUsers(d.users) })
  }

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
            title_ids: Array.isArray(detail.titles) ? detail.titles.map(t => typeof t === 'object' ? t.id : parseInt(t)).filter(x => !isNaN(x)) : [],
            priority_pass_count: detail.priority_pass_count || 0
          })
          setEffectivePermissions(detail.effective_permissions || {})
          setPermissionSources(detail.permission_sources || {})
        }
      })
  }

  const closeEditPanel = () => {
    setEditingUser(null)
    setEditForm(null)
    setEffectivePermissions({})
    setPermissionSources({})
  }

  const saveUser = async () => {
    if (!editingUser || !editForm) return
    try {
      // 1. 更新基础字段
      const basicRes = await fetch(`/api/admin/users/${editingUser.id}/update`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          username: editForm.username,
          email: editForm.email,
          role: editForm.role,
          group_ids: editForm.group_ids,
          permissions: editForm.permissions,
          titles: editForm.title_ids
        })
      })
      const basic = await basicRes.json()
      if (!basic.success) { alert(basic.error || '保存失败'); return }
      alert('用户信息已更新')
      loadAll()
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
    if (data.success) { alert('封禁已设置'); loadAll(); closeEditPanel() }
    else alert(data.error || '操作失败')
  }

  const handleUnban = () => {
    if (!editingUser) return
    fetch(`/api/admin/users/${editingUser.id}/unban`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` }
    }).then(() => { loadAll(); closeEditPanel() })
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
    }).then(() => loadAll())
  }

  const togglePermission = (key) => {
    setEditForm(prev => ({ ...prev, permissions: { ...prev.permissions, [key]: !prev.permissions[key] } }))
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

  const toggleGroup = (gid) => {
    setEditForm(prev => ({
      ...prev,
      group_ids: prev.group_ids.includes(gid) ? prev.group_ids.filter(x => x !== gid) : [...prev.group_ids, gid]
    }))
  }

  const toggleTitleInPanel = (titleId) => {
    setEditForm(prev => ({
      ...prev,
      title_ids: prev.title_ids.includes(titleId) ? prev.title_ids.filter(x => x !== titleId) : [...prev.title_ids, titleId]
    }))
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

  return (
    <div style={{padding: '40px 20px', maxWidth: '1400px', margin: '0 auto'}}>
      <div style={{marginBottom: '20px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px'}}>
        <div>
          <h1 style={{fontSize: '28px', margin: '0 0 8px'}}>用户管理</h1>
          <Link to="/admin" style={{color: '#667eea', textDecoration: 'none'}}>← 返回管理中心</Link>
        </div>
        <div style={{display: 'flex', gap: '8px', alignItems: 'center'}}>
          <Search size={18} style={{opacity: 0.6}} />
          <input placeholder="搜索用户名或邮箱..." value={searchText} onChange={e => setSearchText(e.target.value)} onKeyDown={e => e.key === 'Enter' && doSearch()}
            style={{padding: '10px 12px', borderRadius: '8px', border: darkMode ? '1px solid #374151' : '1px solid #e5e7eb', background: darkMode ? '#1f2937' : '#fff', color: darkMode ? '#fff' : '#000', minWidth: '260px'}} />
          <button onClick={doSearch} style={{padding: '10px 16px', borderRadius: '8px', border: 'none', background: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)', color: '#fff', cursor: 'pointer'}}>搜索</button>
          {searchText && <button onClick={() => { setSearchText(''); loadAll() }} style={{padding: '10px 16px', borderRadius: '8px', border: '1px solid #e5e7eb', background: 'transparent', cursor: 'pointer', color: darkMode ? '#fff' : '#333'}}>清除</button>}
        </div>
      </div>

      {loading ? (
        <div style={{textAlign: 'center', padding: '60px'}}>加载中...</div>
      ) : (
        <div className="glass-surface" style={{overflowX: 'auto', background: darkMode ? '#1f2937' : '#fff', borderRadius: '12px', border: darkMode ? '1px solid #374151' : '1px solid #e5e7eb'}}>
          <table style={{width: '100%', borderCollapse: 'collapse'}}>
            <thead>
              <tr style={{borderBottom: darkMode ? '1px solid #374151' : '1px solid #e5e7eb'}}>
                <th style={{padding: '16px', textAlign: 'left'}}>用户名</th>
                <th style={{padding: '16px', textAlign: 'left'}}>邮箱</th>
                <th style={{padding: '16px', textAlign: 'left'}}>角色</th>
                <th style={{padding: '16px', textAlign: 'left'}}>用户组</th>
                <th style={{padding: '16px', textAlign: 'left'}}>状态</th>
                <th style={{padding: '16px', textAlign: 'left'}}>操作</th>
              </tr>
            </thead>
            <tbody>
              {users.map(u => (
                <tr key={u.id} style={{borderBottom: darkMode ? '1px solid #374151' : '1px solid #f3f4f6'}}>
                  <td style={{padding: '16px'}}>
                    <div style={{display: 'flex', alignItems: 'center', gap: '10px'}}>
                      <Users size={18} />
                      <strong>{u.username}</strong>
                    </div>
                  </td>
                  <td style={{padding: '16px', fontSize: '14px', opacity: 0.7}}>{u.email}</td>
                  <td style={{padding: '16px'}}>
                    <span style={{padding: '4px 10px', borderRadius: '6px', fontSize: '12px', background: roleColors[u.role]?.bg || '#f3f4f6', color: roleColors[u.role]?.text || '#374151'}}>
                      {roleColors[u.role]?.label || u.role}
                    </span>
                  </td>
                  <td style={{padding: '16px', fontSize: '13px', opacity: 0.8}}>{displayGroupName(u.group_ids)}</td>
                  <td style={{padding: '16px'}}>
                    <div>
                      <span style={{color: u.status === 'banned' ? '#ef4444' : '#10b981'}}>
                        {u.status === 'banned' ? `已封禁${u.ban_expires_at ? `（至 ${new Date(u.ban_expires_at).toLocaleString()}）` : '（永久）'}` : '正常'}
                      </span>
                    </div>
                  </td>
                  <td style={{padding: '16px'}}>
                    <div style={{display: 'flex', gap: '8px', flexWrap: 'wrap'}}>
                      <button onClick={() => openEditPanel(u)} style={{padding: '6px 10px', borderRadius: '6px', border: '1px solid #667eea', background: 'transparent', color: '#667eea', cursor: 'pointer', fontSize: '12px', display: 'flex', alignItems: 'center', gap: '4px'}}>
                        <Edit size={12} /> 编辑
                      </button>
                      {u.id !== user?.id && (
                        <button onClick={() => handleDelete(u.id)} style={{padding: '6px 10px', borderRadius: '6px', border: '1px solid #ef4444', background: 'transparent', color: '#ef4444', cursor: 'pointer', fontSize: '12px', display: 'flex', alignItems: 'center', gap: '4px'}}>
                          <Trash2 size={12} /> 删除账号
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* 综合编辑面板 */}
      {editingUser && editForm && (() => {
        const u = users.find(x => x.id === editingUser.id) || editingUser
        return (
          <div onClick={closeEditPanel} style={{position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)', display: 'flex', alignItems: 'flex-start', justifyContent: 'center', zIndex: 1000, overflowY: 'auto', padding: '40px 16px'}}>
            <div onClick={e => e.stopPropagation()} className="glass-surface" style={{background: darkMode ? '#1f2937' : '#fff', color: darkMode ? '#fff' : '#111', borderRadius: '16px', padding: '28px', width: '760px', maxWidth: '95vw', boxShadow: '0 20px 60px rgba(0,0,0,0.3)', margin: '0 auto'}}>
              <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px'}}>
                <h2 style={{margin: 0, fontSize: '22px', display: 'flex', alignItems: 'center', gap: '10px'}}>
                  <UserCog size={24} color="#667eea" /> 编辑用户: {u.username}
                </h2>
                <button onClick={closeEditPanel} style={{background: 'transparent', border: 'none', cursor: 'pointer', fontSize: '20px', color: darkMode ? '#fff' : '#666'}}><X size={22} /></button>
              </div>

              {/* 1. 基础信息 */}
              <div style={{marginBottom: '24px', padding: '20px', borderRadius: '12px', border: darkMode ? '1px solid #374151' : '1px solid #e5e7eb'}}>
                <h3 style={{margin: '0 0 12px', fontSize: '16px', display: 'flex', alignItems: 'center', gap: '8px'}}><UserCog size={18} /> 基础信息</h3>
                <div style={{display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginBottom: '12px'}}>
                  <div>
                    <label style={{fontSize: '13px', opacity: 0.7, display: 'block', marginBottom: '4px'}}>用户名</label>
                    <input value={editForm.username} onChange={e => setEditForm({...editForm, username: e.target.value})}
                      style={{width: '100%', padding: '10px', borderRadius: '8px', border: darkMode ? '1px solid #374151' : '1px solid #e5e7eb', background: darkMode ? '#111827' : '#f8f9fa', color: darkMode ? '#fff' : '#000'}} />
                  </div>
                  <div>
                    <label style={{fontSize: '13px', opacity: 0.7, display: 'block', marginBottom: '4px'}}>邮箱</label>
                    <input value={editForm.email} onChange={e => setEditForm({...editForm, email: e.target.value})}
                      style={{width: '100%', padding: '10px', borderRadius: '8px', border: darkMode ? '1px solid #374151' : '1px solid #e5e7eb', background: darkMode ? '#111827' : '#f8f9fa', color: darkMode ? '#fff' : '#000'}} />
                  </div>
                </div>
                <div style={{display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px'}}>
                  <div>
                    <label style={{fontSize: '13px', opacity: 0.7, display: 'block', marginBottom: '4px'}}>角色</label>
                    <select value={editForm.role} onChange={e => setEditForm({...editForm, role: e.target.value})}
                      style={{width: '100%', padding: '10px', borderRadius: '8px', border: darkMode ? '1px solid #374151' : '1px solid #e5e7eb', background: darkMode ? '#111827' : '#f8f9fa', color: darkMode ? '#fff' : '#000'}}>
                      <option value="photographer">摄影师</option>
                      <option value="admin">管理员</option>
                      <option value="superadmin">超级管理员</option>
                    </select>
                  </div>
                  <div>
                    <label style={{fontSize: '13px', opacity: 0.7, display: 'block', marginBottom: '4px'}}>当前状态</label>
                    <div style={{padding: '10px', borderRadius: '8px', background: darkMode ? '#111827' : '#f8f9fa', fontSize: '14px'}}>{u.status === 'banned' ? '⚠️ 已封禁' : '✅ 正常'}</div>
                  </div>
                </div>
              </div>

              {/* 2. 封禁管理 */}
              <div style={{marginBottom: '24px', padding: '20px', borderRadius: '12px', border: darkMode ? '1px solid #374151' : '1px solid #e5e7eb'}}>
                <h3 style={{margin: '0 0 12px', fontSize: '16px', display: 'flex', alignItems: 'center', gap: '8px'}}><Ban size={18} /> 封禁管理</h3>
                {u.status === 'banned' ? (
                  <button onClick={handleUnban} style={{padding: '10px 20px', borderRadius: '8px', border: 'none', background: '#10b981', color: '#fff', cursor: 'pointer'}}>解封该用户</button>
                ) : (
                  <div>
                    <textarea placeholder="封禁原因（可选）" value={editForm.ban_reason} onChange={e => setEditForm({...editForm, ban_reason: e.target.value})} rows={2}
                      style={{width: '100%', padding: '10px', borderRadius: '8px', border: darkMode ? '1px solid #374151' : '1px solid #e5e7eb', background: darkMode ? '#111827' : '#f8f9fa', color: darkMode ? '#fff' : '#000', marginBottom: '10px', fontFamily: 'inherit'}} />
                    <div style={{display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap', marginBottom: '10px'}}>
                      <label style={{display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer'}}>
                        <input type="checkbox" checked={editForm.permanent} onChange={e => setEditForm({...editForm, permanent: e.target.checked})} />
                        <span style={{fontSize: '14px'}}>永久封禁</span>
                      </label>
                      {!editForm.permanent && (
                        <div style={{display: 'flex', alignItems: 'center', gap: '8px'}}>
                          <span style={{fontSize: '14px'}}>时长：</span>
                          <input type="number" min={1} value={editForm.duration_hours} onChange={e => setEditForm({...editForm, duration_hours: parseInt(e.target.value) || 1})}
                            style={{width: '100px', padding: '8px', borderRadius: '6px', border: darkMode ? '1px solid #374151' : '1px solid #e5e7eb', background: darkMode ? '#111827' : '#f8f9fa', color: darkMode ? '#fff' : '#000'}} />
                          <span style={{fontSize: '14px'}}>小时</span>
                        </div>
                      )}
                    </div>
                    <button onClick={handleBan} style={{padding: '10px 20px', borderRadius: '8px', border: 'none', background: '#ef4444', color: '#fff', cursor: 'pointer'}}>🔒 封禁用户</button>
                  </div>
                )}
              </div>

              {/* 3. 密码管理 */}
              <div style={{marginBottom: '24px', padding: '20px', borderRadius: '12px', border: darkMode ? '1px solid #374151' : '1px solid #e5e7eb'}}>
                <h3 style={{margin: '0 0 12px', fontSize: '16px', display: 'flex', alignItems: 'center', gap: '8px'}}><Key size={18} /> 密码管理</h3>
                <div style={{fontSize: '14px', opacity: 0.8, marginBottom: '12px'}}>
                  <Lock size={14} style={{display: 'inline', verticalAlign: 'middle', marginRight: '4px'}} />
                  出于安全考虑，系统不保存密码明文，管理员可以为该用户重置密码。
                </div>
                <button onClick={handlePasswordChange} style={{padding: '10px 20px', borderRadius: '8px', border: '1px solid #667eea', background: 'transparent', color: '#667eea', cursor: 'pointer'}}>
                  <Lock size={14} style={{display: 'inline', verticalAlign: 'middle'}} /> 重置密码
                </button>
              </div>

              

              {/* 4. 用户组 */}
              <div style={{marginBottom: '24px', padding: '20px', borderRadius: '12px', border: darkMode ? '1px solid #374151' : '1px solid #e5e7eb'}}>
                <h3 style={{margin: '0 0 12px', fontSize: '16px', display: 'flex', alignItems: 'center', gap: '8px'}}><Shield size={18} /> 用户组（勾选后用户将继承该组的部分权限）</h3>
                <div style={{display: 'flex', flexWrap: 'wrap', gap: '10px'}}>
                  {groups.length === 0 ? (
                    <div style={{fontSize: '13px', opacity: 0.6}}>暂无用户组，请前往「用户组管理」创建。</div>
                  ) : groups.map(g => {
                    const checked = editForm.group_ids.includes(g.id)
                    return (
                      <div key={g.id} onClick={() => toggleGroup(g.id)} style={{display: 'flex', alignItems: 'center', gap: '8px', padding: '8px 14px', borderRadius: '10px', cursor: 'pointer', border: `2px solid ${checked ? (g.color || '#6366f1') : (darkMode ? '#374151' : '#e5e7eb')}`, background: checked ? `${g.color}20` : 'transparent'}}>
                        {checked ? <CheckSquare size={16} color={g.color} /> : <Square size={16} color={darkMode ? '#999' : '#999'} />}
                        <span style={{fontSize: '14px'}}>{g.name}</span>
                      </div>
                    )
                  })}
                </div>
              </div>

              {/* 5. 称号 */}
              <div style={{marginBottom: '24px', padding: '20px', borderRadius: '12px', border: darkMode ? '1px solid #374151' : '1px solid #e5e7eb'}}>
                <h3 style={{margin: '0 0 12px', fontSize: '16px', display: 'flex', alignItems: 'center', gap: '8px'}}><Award size={18} /> 称号管理</h3>
                <div style={{display: 'flex', flexWrap: 'wrap', gap: '10px'}}>
                  {titlesLibrary.length === 0 ? (
                    <div style={{fontSize: '13px', opacity: 0.6}}>称号库为空。</div>
                  ) : titlesLibrary.map(t => {
                    const checked = editForm.title_ids.includes(t.id)
                    return (
                      <div key={t.id} onClick={() => toggleTitleInPanel(t.id)} style={{display: 'flex', alignItems: 'center', gap: '8px', padding: '8px 14px', borderRadius: '10px', cursor: 'pointer', border: `2px solid ${checked ? (t.border_color || '#8b5cf6') : (darkMode ? '#374151' : '#e5e7eb')}`, background: checked ? t.bg_color : 'transparent'}}>
                        {checked ? <CheckSquare size={16} color={t.text_color} /> : <Square size={16} color={darkMode ? '#999' : '#999'} />}
                        <span style={{fontSize: '14px'}}>{t.icon} {t.name}</span>
                      </div>
                    )
                  })}
                </div>
              </div>

              {/* 6. 细粒度权限 */}
              <div style={{marginBottom: '24px', padding: '20px', borderRadius: '12px', border: darkMode ? '1px solid #374151' : '1px solid #e5e7eb'}}>
                <h3 style={{margin: '0 0 12px', fontSize: '16px', display: 'flex', alignItems: 'center', gap: '8px'}}><Shield size={18} /> 细粒度权限（显示所有有效权限）</h3>
                <div style={{fontSize: '13px', opacity: 0.7, marginBottom: '12px'}}>显示用户实际拥有的所有权限，包括角色、用户组继承的权限。点击可添加/移除个人权限覆盖。</div>
                <div style={{display: 'grid', gridTemplateColumns: '1fr', gap: '8px'}}>
                  {permissionsSpec.map(p => {
                    const isEffective = !!effectivePermissions[p.key]
                    const source = permissionSources[p.key]
                    const sourceTag = getPermissionSourceTag(source)
                    const isSuperadmin = source === 'superadmin'
                    const handleClick = () => {
                      if (isSuperadmin) return
                      togglePermission(p.key)
                    }
                    return (
                      <div
                        key={p.key}
                        onClick={handleClick}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '10px',
                          padding: '10px 14px',
                          borderRadius: '8px',
                          cursor: isSuperadmin ? 'not-allowed' : 'pointer',
                          border: `1px solid ${isEffective ? (isSuperadmin ? '#a855f7' : '#10b981') : (darkMode ? '#374151' : '#e5e7eb')}`,
                          background: isSuperadmin ? 'rgba(168, 85, 247, 0.1)' : (isEffective ? 'rgba(16,185,129,0.08)' : 'transparent'),
                          opacity: isSuperadmin ? 0.9 : 1
                        }}
                      >
                        <div style={{flexShrink: 0}}>
                          {isEffective ? <CheckSquare size={16} color={isSuperadmin ? '#a855f7' : '#10b981'} /> : <Square size={16} color={darkMode ? '#999' : '#999'} />}
                        </div>
                        <div style={{flex: 1, fontSize: '14px'}}>{p.label}</div>
                        {sourceTag && (
                          <span style={{
                            flexShrink: 0,
                            padding: '2px 8px',
                            borderRadius: '12px',
                            fontSize: '11px',
                            fontWeight: 500,
                            background: sourceTag.bg,
                            color: sourceTag.text,
                            border: `1px solid ${sourceTag.border}`
                          }}>
                            {sourceTag.label}
                          </span>
                        )}
                      </div>
                    )
                  })}
                </div>
              </div>

              {/* 底部操作 */}
              <div style={{display: 'flex', gap: '10px', justifyContent: 'flex-end', marginTop: '20px'}}>
                <button onClick={closeEditPanel} style={{padding: '10px 20px', borderRadius: '8px', border: '1px solid #d1d5db', background: 'transparent', cursor: 'pointer', fontSize: '14px', color: darkMode ? '#fff' : '#333'}}>取消</button>
                <button onClick={saveUser} style={{padding: '10px 24px', borderRadius: '8px', border: 'none', background: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)', color: '#fff', cursor: 'pointer', fontSize: '14px', fontWeight: 500}}>💾 保存所有更改</button>
              </div>
            </div>
          </div>
        )
      })()}
    </div>
  )
}

export default AdminUsers
