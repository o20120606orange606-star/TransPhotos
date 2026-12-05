import { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { Plus, Edit2, Trash2, Save, ChevronUp, ChevronDown, CheckSquare, Square, ChevronRight, ChevronDown as ChevronDownIcon, Shield, AlertTriangle } from 'lucide-react'

function AdminGroups({ darkMode }) {
  const [groups, setGroups] = useState([])
  const [permissionCategories, setPermissionCategories] = useState([])
  const [flatPermissions, setFlatPermissions] = useState([])
  const [loading, setLoading] = useState(true)
  const [editingId, setEditingId] = useState(null)
  const [editForm, setEditForm] = useState(null)
  const [newGroup, setNewGroup] = useState({ name: '', description: '', color: '#6366f1', permissions: {} })
  const [expandedCats, setExpandedCats] = useState({}) // 展开/折叠分类
  const token = localStorage.getItem('transphotos_token')

  useEffect(() => { loadAll() }, [])

  const loadAll = () => {
    setLoading(true)
    Promise.all([
      fetch('/api/admin/groups', { headers: { Authorization: `Bearer ${token}` } }).then(r => r.json()),
      fetch('/api/admin/permissions/spec', { headers: { Authorization: `Bearer ${token}` } }).then(r => r.json())
    ]).then(([gData, pData]) => {
      if (gData && gData.success) setGroups(gData.groups)
      if (pData && pData.success) {
        setPermissionCategories(pData.categories || [])
        setFlatPermissions(pData.permissions || [])
        // 默认展开所有分类
        const expanded = {}
        ;(pData.categories || []).forEach(c => { expanded[c.id] = true })
        setExpandedCats(expanded)
      }
      setLoading(false)
    }).catch(() => setLoading(false))
  }

  const handleAdd = () => {
    if (!newGroup.name.trim()) { alert('请输入用户组名称'); return }
    fetch('/api/admin/groups', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(newGroup)
    }).then(r => r.json()).then(d => {
      if (d.success) {
        setNewGroup({ name: '', description: '', color: '#6366f1', permissions: {} })
        loadAll()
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
    }).then(r => r.json()).then(d => { if (d.success) { setEditingId(null); setEditForm(null); loadAll() } })
  }

  const handleDelete = (id) => {
    if (!confirm('确定删除该用户组？属于该组的用户将自动失去该组权限。')) return
    fetch(`/api/admin/groups/${id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` }
    }).then(r => r.json()).then(d => { if (d.success) loadAll() })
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
    }).then(r => r.json()).then(d => { if (d.success) loadAll() })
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
    perms.forEach(p => {
      newPerms[p.key] = !allChecked
    })
    if (formType === 'edit') {
      setEditForm(prev => ({ ...prev, permissions: newPerms }))
    } else {
      setNewGroup(prev => ({ ...prev, permissions: newPerms }))
    }
  }

  const toggleExpand = (catId) => {
    setExpandedCats(prev => ({ ...prev, [catId]: !prev[catId] }))
  }

  const countEnabledPerms = (perms) => {
    return Object.values(perms || {}).filter(Boolean).length
  }

  const inputStyle = (extra = {}) => ({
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
        marginBottom: '10px',
        overflow: 'hidden'
      }}>
        <div 
          onClick={() => toggleExpand(cat.id)}
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '12px 16px',
            background: darkMode ? 'rgba(99,102,241,0.08)' : 'rgba(99,102,241,0.04)',
            cursor: 'pointer',
            userSelect: 'none'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            {isExpanded ? <ChevronDownIcon size={16} /> : <ChevronRight size={16} />}
            <span style={{ fontSize: '14px', fontWeight: 600 }}>{cat.name}</span>
            <span style={{ 
              fontSize: '12px', 
              padding: '2px 8px', 
              borderRadius: '10px',
              background: enabledCount > 0 ? 'rgba(16,185,129,0.15)' : (darkMode ? '#374151' : '#f3f4f6'),
              color: enabledCount > 0 ? '#10b981' : (darkMode ? '#9ca3af' : '#6b7280')
            }}>
              {enabledCount}/{catPerms.length}
            </span>
          </div>
          <div 
            onClick={(e) => { e.stopPropagation(); toggleCategory(cat.id, formType) }}
            style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer', fontSize: '12px', color: '#6366f1' }}
          >
            {allChecked ? <CheckSquare size={14} color="#10b981" /> : (someChecked ? <div style={{width:14,height:14,border:'2px solid #6366f1',borderRadius:3,background:'rgba(99,102,241,0.2)'}} /> : <Square size={14} />)}
            {allChecked ? '全选' : '全选'}
          </div>
        </div>
        {isExpanded && (
          <div style={{ padding: '12px 16px' }}>
            <p style={{ fontSize: '12px', opacity: 0.6, margin: '0 0 12px' }}>{cat.description}</p>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: '8px' }}>
              {catPerms.map(p => {
                const checked = !!form.permissions[p.key]
                return (
                  <div 
                    key={p.key} 
                    onClick={() => togglePerm(p.key, formType)}
                    style={{
                      display: 'flex',
                      alignItems: 'flex-start',
                      gap: '8px',
                      padding: '10px 12px',
                      borderRadius: '8px',
                      cursor: 'pointer',
                      border: `1px solid ${checked ? '#10b981' : (darkMode ? '#374151' : '#e5e7eb')}`,
                      background: checked ? 'rgba(16,185,129,0.08)' : 'transparent',
                      transition: 'all 0.15s'
                    }}
                  >
                    <div style={{ marginTop: '2px' }}>
                      {checked ? <CheckSquare size={16} color="#10b981" /> : <Square size={16} color={darkMode ? '#6b7280' : '#9ca3af'} />}
                    </div>
                    <div style={{ flex: 1 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '13px', fontWeight: 500 }}>
                        {p.label}
                        {p.dangerous && <AlertTriangle size={12} color="#ef4444" />}
                      </div>
                      {p.description && <div style={{ fontSize: '11px', opacity: 0.6, marginTop: '2px' }}>{p.description}</div>}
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
      return <span style={{ fontSize: '12px', opacity: 0.5 }}>未分配特殊权限</span>
    }
    // 按分类统计
    const catCounts = {}
    enabledKeys.forEach(key => {
      const p = flatPermissions.find(x => x.key === key)
      const catName = p?.category_name || '其他'
      catCounts[catName] = (catCounts[catName] || 0) + 1
    })
    return (
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginTop: '8px' }}>
        {Object.entries(catCounts).map(([catName, count]) => (
          <span key={catName} style={{
            padding: '3px 10px',
            borderRadius: '8px',
            fontSize: '11px',
            background: 'rgba(99,102,241,0.12)',
            color: '#6366f1'
          }}>
            {catName}: {count}项
          </span>
        ))}
        <span style={{
          padding: '3px 10px',
          borderRadius: '8px',
          fontSize: '11px',
          background: 'rgba(16,185,129,0.12)',
          color: '#10b981'
        }}>
          共 {enabledKeys.length} 项权限
        </span>
      </div>
    )
  }

  if (loading) return <div style={{padding: '60px', textAlign: 'center'}}>加载中...</div>

  const sorted = [...groups].sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0))

  return (
    <div style={{padding: '40px 20px', maxWidth: '1200px', margin: '0 auto'}}>
      <div style={{marginBottom: '20px'}}>
        <h1 style={{fontSize: '28px', margin: '0 0 8px', display: 'flex', alignItems: 'center', gap: '10px'}}>
          <Shield size={28} color="#6366f1" /> 用户组管理
        </h1>
        <Link to="/admin" style={{color: '#667eea', textDecoration: 'none'}}>← 返回管理中心</Link>
        <p style={{opacity: 0.7, fontSize: '14px', marginTop: '8px'}}>
          创建用户组并为每个组按模块分类设置细粒度权限。用户加入组后将自动继承这些权限，也可在用户管理面板中单独覆盖。
        </p>
      </div>

      {/* 添加新用户组 */}
      <div className="glass-surface" style={{
        padding: '24px',
        borderRadius: '12px',
        background: darkMode ? '#1f2937' : '#fff',
        border: darkMode ? '1px solid #374151' : '1px solid #e5e7eb',
        marginBottom: '20px'
      }}>
        <h2 style={{margin: '0 0 16px', fontSize: '18px'}}>➕ 添加新用户组</h2>
        <div style={{display: 'grid', gridTemplateColumns: '1fr 1fr 120px', gap: '12px', marginBottom: '16px'}}>
          <input 
            placeholder="用户组名称 *" 
            value={newGroup.name} 
            onChange={e => setNewGroup({...newGroup, name: e.target.value})}
            style={inputStyle()}
          />
          <input 
            placeholder="描述" 
            value={newGroup.description} 
            onChange={e => setNewGroup({...newGroup, description: e.target.value})}
            style={inputStyle()}
          />
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span style={{ fontSize: '13px', opacity: 0.7 }}>颜色</span>
            <input 
              type="color" 
              value={newGroup.color} 
              onChange={e => setNewGroup({...newGroup, color: e.target.value})}
              style={{padding: '4px', borderRadius: '8px', border: darkMode ? '1px solid #374151' : '1px solid #e5e7eb', height: '44px', cursor: 'pointer', flex: 1}}
            />
          </div>
        </div>
        <div style={{marginBottom: '16px'}}>
          <div style={{fontSize: '13px', opacity: 0.8, marginBottom: '10px', display: 'flex', justifyContent: 'space-between', alignItems: 'center'}}>
            <span>权限配置（按模块分类）:</span>
            <span style={{fontSize: '12px', color: '#6366f1'}}>
              已选择 {countEnabledPerms(newGroup.permissions)} 项权限
            </span>
          </div>
          {permissionCategories.map(cat => renderPermissionCategory(cat, 'new'))}
        </div>
        <button 
          onClick={handleAdd} 
          style={{
            padding: '10px 24px',
            borderRadius: '8px',
            border: 'none',
            background: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
            color: '#fff',
            cursor: 'pointer',
            fontSize: '14px',
            fontWeight: 500
          }}
        >
          <Plus size={16} style={{display: 'inline', verticalAlign: 'middle', marginRight: '6px'}} /> 添加用户组
        </button>
      </div>

      {/* 用户组列表 */}
      <div style={{display: 'grid', gap: '12px'}}>
        {sorted.length === 0 ? (
          <div className="glass-surface" style={{
            padding: '40px',
            textAlign: 'center',
            borderRadius: '12px',
            background: darkMode ? '#1f2937' : '#fff',
            border: darkMode ? '1px solid #374151' : '1px solid #e5e7eb'
          }}>
            暂无用户组。请在上方创建。
          </div>
        ) : sorted.map((g, idx) => (
          <div key={g.id} className="glass-surface" style={{
            padding: '20px',
            borderRadius: '12px',
            background: darkMode ? '#1f2937' : '#fff',
            border: darkMode ? '1px solid #374151' : '1px solid #e5e7eb'
          }}>
            {editingId === g.id && editForm ? (
              <div>
                <div style={{display: 'grid', gridTemplateColumns: '1fr 1fr 120px', gap: '10px', marginBottom: '16px'}}>
                  <input 
                    value={editForm.name} 
                    onChange={e => setEditForm({...editForm, name: e.target.value})} 
                    placeholder="名称"
                    style={inputStyle({ padding: '8px' })}
                  />
                  <input 
                    value={editForm.description} 
                    onChange={e => setEditForm({...editForm, description: e.target.value})} 
                    placeholder="描述"
                    style={inputStyle({ padding: '8px' })}
                  />
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <input 
                      type="color" 
                      value={editForm.color} 
                      onChange={e => setEditForm({...editForm, color: e.target.value})}
                      style={{padding: '4px', borderRadius: '6px', cursor: 'pointer', flex: 1, height: '38px', border: darkMode ? '1px solid #374151' : '1px solid #e5e7eb'}}
                    />
                  </div>
                </div>
                {editForm.is_system && (
                  <div style={{
                    padding: '8px 12px',
                    borderRadius: '8px',
                    background: 'rgba(59,130,246,0.1)',
                    color: '#3b82f6',
                    fontSize: '12px',
                    marginBottom: '12px'
                  }}>
                    ℹ️ 这是系统内置用户组，建议谨慎修改权限
                  </div>
                )}
                <div style={{marginBottom: '16px'}}>
                  <div style={{fontSize: '13px', marginBottom: '10px', display: 'flex', justifyContent: 'space-between', alignItems: 'center'}}>
                    <span>权限设置:</span>
                    <span style={{fontSize: '12px', color: '#6366f1'}}>
                      已选择 {countEnabledPerms(editForm.permissions)} 项权限
                    </span>
                  </div>
                  {permissionCategories.map(cat => renderPermissionCategory(cat, 'edit'))}
                </div>
                <div style={{ display: 'flex', gap: '8px' }}>
                  <button 
                    onClick={() => saveEdit(g.id)} 
                    style={{
                      padding: '8px 20px',
                      borderRadius: '6px',
                      border: 'none',
                      background: '#10b981',
                      color: '#fff',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '6px'
                    }}
                  >
                    <Save size={14} /> 保存
                  </button>
                  <button 
                    onClick={() => { setEditingId(null); setEditForm(null) }}
                    style={{
                      padding: '8px 20px',
                      borderRadius: '6px',
                      border: darkMode ? '1px solid #374151' : '1px solid #e5e7eb',
                      background: 'transparent',
                      color: darkMode ? '#fff' : '#333',
                      cursor: 'pointer'
                    }}
                  >
                    取消
                  </button>
                </div>
              </div>
            ) : (
              <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '12px'}}>
                <div style={{flex: 1, minWidth: '260px'}}>
                  <div style={{display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '6px', flexWrap: 'wrap'}}>
                    <div style={{width: '14px', height: '14px', borderRadius: '4px', background: g.color || '#6366f1'}} />
                    <strong style={{fontSize: '16px'}}>{g.name}</strong>
                    {g.is_system && (
                      <span style={{
                        padding: '2px 8px',
                        borderRadius: '4px',
                        fontSize: '11px',
                        background: 'rgba(59,130,246,0.15)',
                        color: '#3b82f6'
                      }}>系统组</span>
                    )}
                    <span style={{
                      padding: '2px 8px',
                      borderRadius: '4px',
                      fontSize: '12px',
                      background: darkMode ? '#374151' : '#f3f4f6',
                      opacity: 0.8
                    }}>{g.user_count || 0} 名用户</span>
                  </div>
                  {g.description && <div style={{fontSize: '13px', opacity: 0.7, marginBottom: '6px'}}>{g.description}</div>}
                  {renderGroupPermissionsBadges(g)}
                </div>
                <div style={{display: 'flex', gap: '8px', alignItems: 'center'}}>
                  <button 
                    onClick={() => handleMove(idx, 'up')} 
                    disabled={idx === 0}
                    style={{
                      padding: '6px 10px',
                      borderRadius: '6px',
                      border: '1px solid #e5e7eb',
                      background: idx === 0 ? '#f3f4f6' : 'transparent',
                      color: darkMode ? '#fff' : '#333',
                      cursor: idx === 0 ? 'not-allowed' : 'pointer',
                      opacity: idx === 0 ? 0.4 : 1
                    }}
                  >
                    <ChevronUp size={16} />
                  </button>
                  <button 
                    onClick={() => handleMove(idx, 'down')} 
                    disabled={idx === sorted.length - 1}
                    style={{
                      padding: '6px 10px',
                      borderRadius: '6px',
                      border: '1px solid #e5e7eb',
                      background: idx === sorted.length - 1 ? '#f3f4f6' : 'transparent',
                      color: darkMode ? '#fff' : '#333',
                      cursor: idx === sorted.length - 1 ? 'not-allowed' : 'pointer',
                      opacity: idx === sorted.length - 1 ? 0.4 : 1
                    }}
                  >
                    <ChevronDown size={16} />
                  </button>
                  <button 
                    onClick={() => openEdit(g)} 
                    style={{
                      padding: '8px 12px',
                      borderRadius: '6px',
                      border: '1px solid #667eea',
                      background: 'transparent',
                      color: '#667eea',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '6px'
                    }}
                  >
                    <Edit2 size={14} /> 编辑
                  </button>
                  {!g.is_system && (
                    <button 
                      onClick={() => handleDelete(g.id)} 
                      style={{
                        padding: '8px 12px',
                        borderRadius: '6px',
                        border: '1px solid #ef4444',
                        background: 'transparent',
                        color: '#ef4444',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '6px'
                      }}
                    >
                      <Trash2 size={14} /> 删除
                    </button>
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

export default AdminGroups
