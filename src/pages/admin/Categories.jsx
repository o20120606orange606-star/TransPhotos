import { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { Tag, Plus, Edit2, Trash2, Save, ChevronUp, ChevronDown, X, ChevronRight, Settings, PlusCircle, Type, CheckSquare } from 'lucide-react'

const ICON_OPTIONS = [
  { key: 'car', label: '汽车' },
  { key: 'train', label: '火车' },
  { key: 'plane', label: '飞机' },
  { key: 'ship', label: '船舶' },
  { key: 'bike', label: '摩托' },
  { key: 'truck', label: '卡车' },
  { key: 'moon', label: '夜景' },
  { key: 'sun', label: '风光' },
  { key: 'tag', label: '标签' },
  { key: 'camera', label: '相机' },
  { key: 'globe', label: '地球' },
  { key: 'image', label: '图片' }
]

const COLORS = ['#f97316', '#eab308', '#3b82f6', '#0ea5e9', '#ef4444', '#8b5cf6', '#6366f1', '#f59e0b', '#64748b', '#10b981', '#ec4899', '#14b8a6']

const FIELD_TYPES = [
  { key: 'text', label: '单行文本' },
  { key: 'textarea', label: '多行文本' },
  { key: 'number', label: '数字' },
  { key: 'select', label: '下拉选择' }
]

function AdminCategories({ darkMode }) {
  const [categories, setCategories] = useState([])
  const [loading, setLoading] = useState(true)
  const [expandedCats, setExpandedCats] = useState({})
  const [editingFieldCat, setEditingFieldCat] = useState(null)
  const token = localStorage.getItem('transphotos_token')

  const [newParent, setNewParent] = useState({ name: '', description: '', icon: 'tag', color: '#667eea' })
  const [newChild, setNewChild] = useState({ parent_id: null, name: '', icon: 'tag', color: '#667eea' })
  const [showChildForm, setShowChildForm] = useState(null)

  const [editingId, setEditingId] = useState(null)
  const [editForm, setEditForm] = useState({})

  useEffect(() => { loadCategories() }, [])

  const loadCategories = () => {
    setLoading(true)
    fetch('/api/categories')
      .then(res => res.json())
      .then(data => {
        if (data.success) {
          setCategories(data.categories)
          const expanded = {}
          data.categories.forEach(c => { expanded[c.id] = true })
          setExpandedCats(expanded)
        }
        setLoading(false)
      })
      .catch(() => setLoading(false))
  }

  const apiCall = (url, method, body) => {
    return fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: body ? JSON.stringify(body) : undefined
    }).then(res => res.json())
  }

  const handleAddParent = () => {
    if (!newParent.name.trim()) return
    apiCall('/api/categories', 'POST', { ...newParent, parent_id: null })
      .then(data => {
        if (data.success) {
          loadCategories()
          setNewParent({ name: '', description: '', icon: 'tag', color: '#667eea' })
        } else {
          alert(data.error || '添加失败')
        }
      })
  }

  const handleAddChild = (parentId) => {
    if (!newChild.name.trim()) return
    apiCall('/api/categories', 'POST', { ...newChild, parent_id: parentId })
      .then(data => {
        if (data.success) {
          loadCategories()
          setNewChild({ parent_id: null, name: '', icon: 'tag', color: '#667eea' })
          setShowChildForm(null)
        } else {
          alert(data.error || '添加失败')
        }
      })
  }

  const handleEdit = (cat) => {
    setEditingId(cat.id)
    setEditForm({
      name: cat.name,
      description: cat.description || '',
      icon: cat.icon || 'tag',
      color: cat.color || '#667eea',
      parent_id: cat.parent_id
    })
  }

  const handleSave = (id) => {
    apiCall(`/api/categories/${id}`, 'PUT', editForm)
      .then(data => {
        if (data.success) {
          loadCategories()
          setEditingId(null)
        } else {
          alert(data.error || '保存失败')
        }
      })
  }

  const handleDelete = (cat) => {
    const childCount = cat.children?.length || 0
    const msg = childCount > 0
      ? `确定删除二级分类"${cat.name}"？`
      : `确定删除一级分类"${cat.name}"？${childCount > 0 ? '\n该分类下有子分类，请先删除子分类。' : ''}`
    if (!confirm(msg)) return
    apiCall(`/api/categories/${cat.id}`, 'DELETE')
      .then(data => {
        if (data.success) loadCategories()
        else alert(data.error || '删除失败')
      })
  }

  const handleMove = (id, direction) => {
    apiCall(`/api/categories/${id}/move`, 'POST', { direction })
      .then(data => { if (data.success) loadCategories() })
  }

  const toggleExpand = (id) => {
    setExpandedCats(prev => ({ ...prev, [id]: !prev[id] }))
  }

  const cardStyle = (isDark) => ({
    padding: '20px',
    borderRadius: '12px',
    background: isDark ? '#1f2937' : '#fff',
    border: `1px solid ${isDark ? '#374151' : '#e5e7eb'}`
  })

  const inputStyle = (isDark) => ({
    padding: '10px 12px',
    borderRadius: '8px',
    border: `1px solid ${isDark ? '#374151' : '#d1d5db'}`,
    background: isDark ? '#111827' : '#f9fafb',
    color: isDark ? '#fff' : '#000',
    fontSize: '14px',
    outline: 'none',
    transition: 'border-color 0.2s'
  })

  const btnPrimary = {
    padding: '10px 20px',
    borderRadius: '8px',
    border: 'none',
    background: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
    color: '#fff',
    cursor: 'pointer',
    fontSize: '14px',
    fontWeight: '500',
    display: 'inline-flex',
    alignItems: 'center',
    gap: '6px'
  }

  const btnSm = (bg, color) => ({
    padding: '6px 12px',
    borderRadius: '6px',
    border: `1px solid ${bg}`,
    background: 'transparent',
    color: bg,
    cursor: 'pointer',
    fontSize: '13px',
    display: 'inline-flex',
    alignItems: 'center',
    gap: '4px'
  })

  const btnDanger = {
    padding: '6px 12px',
    borderRadius: '6px',
    border: '1px solid #ef4444',
    background: 'transparent',
    color: '#ef4444',
    cursor: 'pointer',
    fontSize: '13px',
    display: 'inline-flex',
    alignItems: 'center',
    gap: '4px'
  }

  const iconBtn = (disabled) => ({
    padding: '6px 8px',
    borderRadius: '6px',
    border: `1px solid ${darkMode ? '#374151' : '#e5e7eb'}`,
    background: disabled ? (darkMode ? '#1f2937' : '#f3f4f6') : 'transparent',
    color: darkMode ? '#9ca3af' : '#6b7280',
    cursor: disabled ? 'not-allowed' : 'pointer',
    opacity: disabled ? 0.5 : 1
  })

  return (
    <div style={{ padding: '40px 20px', maxWidth: '1200px', margin: '0 auto' }}>
      <div style={{ marginBottom: '24px' }}>
        <h1 style={{ fontSize: '28px', margin: '0 0 8px', display: 'flex', alignItems: 'center', gap: '10px' }}>
          <Tag size={28} color="#667eea" />
          分类管理
        </h1>
        <Link to="/admin" style={{ color: '#667eea', textDecoration: 'none', fontSize: '14px' }}>← 返回管理中心</Link>
        <p style={{ opacity: 0.7, fontSize: '14px', marginTop: '8px', margin: '8px 0 0' }}>
          管理一级和二级分类，为每个分类配置自定义字段（如车型、注册号、航班号等），上传照片时将显示对应的填写项。
        </p>
      </div>

      {/* 添加一级分类 */}
      <div className="glass-surface" style={{ ...cardStyle(darkMode), marginBottom: '20px' }}>
        <h2 style={{ margin: '0 0 16px', fontSize: '18px', display: 'flex', alignItems: 'center', gap: '8px' }}>
          <PlusCircle size={20} color="#667eea" /> 添加一级分类
        </h2>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '12px', marginBottom: '12px' }}>
          <input
            placeholder="分类名称 *"
            value={newParent.name}
            onChange={e => setNewParent({ ...newParent, name: e.target.value })}
            style={inputStyle(darkMode)}
          />
          <input
            placeholder="描述（可选）"
            value={newParent.description}
            onChange={e => setNewParent({ ...newParent, description: e.target.value })}
            style={inputStyle(darkMode)}
          />
          <select
            value={newParent.icon}
            onChange={e => setNewParent({ ...newParent, icon: e.target.value })}
            style={inputStyle(darkMode)}
          >
            {ICON_OPTIONS.map(opt => <option key={opt.key} value={opt.key}>{opt.label}</option>)}
          </select>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span style={{ fontSize: '13px', opacity: 0.7 }}>颜色:</span>
            <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
              {COLORS.map(c => (
                <button
                  key={c}
                  onClick={() => setNewParent({ ...newParent, color: c })}
                  style={{
                    width: '28px', height: '28px', borderRadius: '50%',
                    background: c, border: newParent.color === c ? '3px solid #fff' : '2px solid transparent',
                    boxShadow: newParent.color === c ? `0 0 0 2px ${c}` : 'none',
                    cursor: 'pointer'
                  }}
                />
              ))}
            </div>
          </div>
        </div>
        <button onClick={handleAddParent} style={btnPrimary}>
          <Plus size={16} /> 添加一级分类
        </button>
      </div>

      {loading ? (
        <div style={{ textAlign: 'center', padding: '40px', opacity: 0.6 }}>加载中...</div>
      ) : (
        <div style={{ display: 'grid', gap: '16px' }}>
          {categories.map((cat, idx) => (
            <div key={cat.id} className="glass-surface" style={cardStyle(darkMode)}>
              {/* 一级分类头部 */}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '12px' }}>
                {editingId === cat.id ? (
                  <div style={{ display: 'flex', gap: '8px', flex: 1, flexWrap: 'wrap', alignItems: 'center' }}>
                    <input
                      value={editForm.name}
                      onChange={e => setEditForm({ ...editForm, name: e.target.value })}
                      placeholder="名称"
                      style={{ ...inputStyle(darkMode), minWidth: '120px' }}
                    />
                    <input
                      value={editForm.description}
                      onChange={e => setEditForm({ ...editForm, description: e.target.value })}
                      placeholder="描述"
                      style={{ ...inputStyle(darkMode), minWidth: '150px' }}
                    />
                    <div style={{ display: 'flex', gap: '4px' }}>
                      {COLORS.slice(0, 6).map(c => (
                        <button key={c} onClick={() => setEditForm({ ...editForm, color: c })}
                          style={{ width: '24px', height: '24px', borderRadius: '50%', background: c, border: editForm.color === c ? '2px solid #fff' : 'none', boxShadow: editForm.color === c ? `0 0 0 2px ${c}` : 'none', cursor: 'pointer' }} />
                      ))}
                    </div>
                    <button onClick={() => handleSave(cat.id)} style={{ ...btnPrimary, padding: '8px 16px' }}>
                      <Save size={14} /> 保存
                    </button>
                    <button onClick={() => setEditingId(null)} style={{ ...btnSm('#6b7280', '#6b7280') }}>
                      <X size={14} /> 取消
                    </button>
                  </div>
                ) : (
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                    <button
                      onClick={() => toggleExpand(cat.id)}
                      style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'inherit', padding: '4px' }}
                    >
                      <ChevronRight
                        size={20}
                        style={{
                          transform: expandedCats[cat.id] ? 'rotate(90deg)' : 'rotate(0deg)',
                          transition: 'transform 0.2s',
                          opacity: (cat.children?.length || 0) > 0 ? 1 : 0.3
                        }}
                      />
                    </button>
                    <div style={{
                      width: '40px', height: '40px', borderRadius: '10px',
                      background: `linear-gradient(135deg, ${cat.color} 0%, ${cat.color}aa 100%)`,
                      display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff'
                    }}>
                      <Tag size={20} />
                    </div>
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                        <strong style={{ fontSize: '18px' }}>{cat.name}</strong>
                        <span style={{
                          fontSize: '11px', padding: '2px 8px', borderRadius: '10px',
                          background: cat.color + '20', color: cat.color, fontWeight: '500'
                        }}>
                          {cat.children?.length || 0} 个子分类
                        </span>
                        <span style={{ fontSize: '12px', opacity: 0.5 }}>{cat.photo_count} 张照片</span>
                        {(cat.fields?.length || 0) > 0 && (
                          <span style={{ fontSize: '11px', padding: '2px 8px', borderRadius: '10px', background: '#8b5cf620', color: '#8b5cf6' }}>
                            {cat.fields.length} 个自定义字段
                          </span>
                        )}
                      </div>
                      {cat.description && <div style={{ fontSize: '13px', opacity: 0.6, marginTop: '2px' }}>{cat.description}</div>}
                    </div>
                  </div>
                )}

                {editingId !== cat.id && (
                  <div style={{ display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap' }}>
                    <button onClick={() => handleMove(cat.id, 'up')} disabled={idx === 0} style={iconBtn(idx === 0)} title="上移">
                      <ChevronUp size={16} />
                    </button>
                    <button onClick={() => handleMove(cat.id, 'down')} disabled={idx === categories.length - 1} style={iconBtn(idx === categories.length - 1)} title="下移">
                      <ChevronDown size={16} />
                    </button>
                    <button onClick={() => { setShowChildForm(cat.id); setNewChild({ ...newChild, parent_id: cat.id, color: cat.color }) }} style={btnSm('#10b981', '#10b981')}>
                      <Plus size={14} /> 添加子分类
                    </button>
                    <button onClick={() => setEditingFieldCat(editingFieldCat === cat.id ? null : cat.id)} style={btnSm('#8b5cf6', '#8b5cf6')}>
                      <Settings size={14} /> 字段配置
                    </button>
                    <button onClick={() => handleEdit(cat)} style={btnSm('#667eea', '#667eea')}>
                      <Edit2 size={14} /> 编辑
                    </button>
                    <button onClick={() => handleDelete(cat)} style={btnDanger}>
                      <Trash2 size={14} /> 删除
                    </button>
                  </div>
                )}
              </div>

              {/* 自定义字段配置 */}
              {editingFieldCat === cat.id && (
                <FieldEditor
                  category={cat}
                  darkMode={darkMode}
                  token={token}
                  onSave={() => { loadCategories(); setEditingFieldCat(null) }}
                  onCancel={() => setEditingFieldCat(null)}
                  inputStyle={inputStyle}
                />
              )}

              {/* 添加子分类表单 */}
              {showChildForm === cat.id && (
                <div style={{
                  marginTop: '12px', padding: '16px', borderRadius: '10px',
                  background: darkMode ? '#111827' : '#f3f4f6',
                  display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center'
                }}>
                  <input
                    placeholder="子分类名称 *"
                    value={newChild.name}
                    onChange={e => setNewChild({ ...newChild, name: e.target.value })}
                    style={{ ...inputStyle(darkMode), flex: 1, minWidth: '150px' }}
                    autoFocus
                  />
                  <div style={{ display: 'flex', gap: '4px' }}>
                    {COLORS.slice(0, 6).map(c => (
                      <button key={c} onClick={() => setNewChild({ ...newChild, color: c })}
                        style={{ width: '24px', height: '24px', borderRadius: '50%', background: c, border: newChild.color === c ? '2px solid #fff' : 'none', boxShadow: newChild.color === c ? `0 0 0 2px ${c}` : 'none', cursor: 'pointer' }} />
                    ))}
                  </div>
                  <button onClick={() => handleAddChild(cat.id)} style={btnPrimary}>
                    <Plus size={14} /> 添加
                  </button>
                  <button onClick={() => setShowChildForm(null)} style={btnSm('#6b7280', '#6b7280')}>
                    <X size={14} /> 取消
                  </button>
                </div>
              )}

              {/* 二级分类列表 */}
              {expandedCats[cat.id] && cat.children && cat.children.length > 0 && (
                <div style={{ marginTop: '16px', marginLeft: '52px', display: 'grid', gap: '10px' }}>
                  {cat.children.map((child, cIdx) => (
                    <div key={child.id} style={{
                      padding: '14px 16px', borderRadius: '10px',
                      background: darkMode ? '#111827' : '#f9fafb',
                      border: `1px solid ${darkMode ? '#374151' : '#e5e7eb'}`,
                      display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px'
                    }}>
                      {editingId === child.id ? (
                        <div style={{ display: 'flex', gap: '8px', flex: 1, flexWrap: 'wrap', alignItems: 'center' }}>
                          <input
                            value={editForm.name}
                            onChange={e => setEditForm({ ...editForm, name: e.target.value })}
                            placeholder="子分类名称"
                            style={{ ...inputStyle(darkMode), minWidth: '120px' }}
                          />
                          <button onClick={() => handleSave(child.id)} style={{ ...btnPrimary, padding: '6px 14px', fontSize: '13px' }}>
                            <Save size={12} /> 保存
                          </button>
                          <button onClick={() => setEditingId(null)} style={btnSm('#6b7280', '#6b7280')}>
                            <X size={12} /> 取消
                          </button>
                        </div>
                      ) : (
                        <>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                            <div style={{
                              width: '8px', height: '8px', borderRadius: '50%',
                              background: child.color || cat.color
                            }} />
                            <span style={{ fontSize: '15px', fontWeight: '500' }}>{child.name}</span>
                            <span style={{ fontSize: '12px', opacity: 0.5 }}>{child.photo_count} 张照片</span>
                            {(child.fields?.length || 0) > 0 && (
                              <span style={{ fontSize: '11px', padding: '1px 6px', borderRadius: '8px', background: '#8b5cf620', color: '#8b5cf6' }}>
                                {child.fields.length} 字段
                              </span>
                            )}
                          </div>
                          <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                            <button onClick={() => handleMove(child.id, 'up')} disabled={cIdx === 0} style={iconBtn(cIdx === 0)}>
                              <ChevronUp size={14} />
                            </button>
                            <button onClick={() => handleMove(child.id, 'down')} disabled={cIdx === cat.children.length - 1} style={iconBtn(cIdx === cat.children.length - 1)}>
                              <ChevronDown size={14} />
                            </button>
                            <button onClick={() => setEditingFieldCat(editingFieldCat === child.id ? null : child.id)} style={{ ...btnSm('#8b5cf6', '#8b5cf6'), padding: '4px 10px', fontSize: '12px' }}>
                              <Settings size={12} /> 字段
                            </button>
                            <button onClick={() => handleEdit(child)} style={{ ...btnSm('#667eea', '#667eea'), padding: '4px 10px', fontSize: '12px' }}>
                              <Edit2 size={12} /> 编辑
                            </button>
                            <button onClick={() => handleDelete(child)} style={{ ...btnDanger, padding: '4px 10px', fontSize: '12px' }}>
                              <Trash2 size={12} /> 删除
                            </button>
                          </div>
                        </>
                      )}

                      {editingFieldCat === child.id && (
                        <FieldEditor
                          category={child}
                          darkMode={darkMode}
                          token={token}
                          onSave={() => { loadCategories(); setEditingFieldCat(null) }}
                          onCancel={() => setEditingFieldCat(null)}
                          inputStyle={inputStyle}
                          isChild
                        />
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

function FieldEditor({ category, darkMode, token, onSave, onCancel, inputStyle, isChild }) {
  const [fields, setFields] = useState(category.fields ? [...category.fields] : [])

  const addField = () => {
    setFields([...fields, { key: '', label: '', type: 'text', required: false, placeholder: '', options: [] }])
  }

  const updateField = (idx, updates) => {
    setFields(fields.map((f, i) => i === idx ? { ...f, ...updates } : f))
  }

  const removeField = (idx) => {
    setFields(fields.filter((_, i) => i !== idx))
  }

  const handleSave = () => {
    const validFields = fields.filter(f => f.key && f.label)
    fetch(`/api/categories/${category.id}/fields`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ fields: validFields })
    })
      .then(res => res.json())
      .then(data => {
        if (data.success) onSave()
        else alert(data.error || '保存失败')
      })
  }

  return (
    <div style={{
      marginTop: '16px', padding: '18px', borderRadius: '10px',
      background: darkMode ? '#0f172a' : 'var(--page-bg, #f0f4ff)',
      border: `1px solid ${darkMode ? '#374151' : '#c7d2fe'}`
    }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
        <h4 style={{ margin: 0, fontSize: '15px', display: 'flex', alignItems: 'center', gap: '8px' }}>
          <Type size={16} color="#8b5cf6" />
          自定义字段配置 {isChild && <span style={{ fontSize: '12px', opacity: 0.6 }}>- {category.name}</span>}
        </h4>
        <div style={{ display: 'flex', gap: '8px' }}>
          <button onClick={addField} style={{
            padding: '6px 12px', borderRadius: '6px', border: '1px dashed #8b5cf6',
            background: 'transparent', color: '#8b5cf6', cursor: 'pointer', fontSize: '13px',
            display: 'flex', alignItems: 'center', gap: '4px'
          }}>
            <Plus size={14} /> 添加字段
          </button>
          <button onClick={handleSave} style={{
            padding: '6px 16px', borderRadius: '6px', border: 'none',
            background: 'linear-gradient(135deg, #8b5cf6 0%, #7c3aed 100%)',
            color: '#fff', cursor: 'pointer', fontSize: '13px'
          }}>保存字段</button>
          <button onClick={onCancel} style={{
            padding: '6px 12px', borderRadius: '6px', border: '1px solid #6b7280',
            background: 'transparent', color: '#6b7280', cursor: 'pointer', fontSize: '13px'
          }}>取消</button>
        </div>
      </div>

      <p style={{ fontSize: '12px', opacity: 0.6, margin: '0 0 14px' }}>
        配置上传该分类照片时需要填写的额外信息字段，例如车型、注册号、航班号等。用户上传照片时这些字段将动态显示。
      </p>

      {fields.length === 0 ? (
        <div style={{ textAlign: 'center', padding: '24px', opacity: 0.5, fontSize: '14px' }}>
          暂无自定义字段，点击「添加字段」开始配置
        </div>
      ) : (
        <div style={{ display: 'grid', gap: '10px' }}>
          {fields.map((field, idx) => (
            <div key={idx} className="glass-surface" style={{
              padding: '12px', borderRadius: '8px',
              background: darkMode ? '#1e293b' : '#fff',
              border: `1px solid ${darkMode ? '#475569' : '#e2e8f0'}`,
              display: 'grid', gridTemplateColumns: '1fr 1fr 120px 100px auto', gap: '10px', alignItems: 'center'
            }}>
              <input
                placeholder="字段标识 (英文, 如: model)"
                value={field.key}
                onChange={e => updateField(idx, { key: e.target.value.replace(/\s/g, '_') })}
                style={{ ...inputStyle(darkMode), padding: '8px 10px', fontSize: '13px' }}
              />
              <input
                placeholder="显示名称 (如: 车型)"
                value={field.label}
                onChange={e => updateField(idx, { label: e.target.value })}
                style={{ ...inputStyle(darkMode), padding: '8px 10px', fontSize: '13px' }}
              />
              <select
                value={field.type}
                onChange={e => updateField(idx, { type: e.target.value })}
                style={{ ...inputStyle(darkMode), padding: '8px 10px', fontSize: '13px' }}
              >
                {FIELD_TYPES.map(t => <option key={t.key} value={t.key}>{t.label}</option>)}
              </select>
              <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '13px', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={field.required}
                  onChange={e => updateField(idx, { required: e.target.checked })}
                  style={{ width: '16px', height: '16px' }}
                />
                必填
              </label>
              <button onClick={() => removeField(idx)} style={{
                padding: '6px 10px', borderRadius: '6px', border: '1px solid #ef4444',
                background: 'transparent', color: '#ef4444', cursor: 'pointer'
              }}>
                <X size={14} />
              </button>
              <input
                placeholder="占位提示文字 (可选)"
                value={field.placeholder || ''}
                onChange={e => updateField(idx, { placeholder: e.target.value })}
                style={{ ...inputStyle(darkMode), padding: '8px 10px', fontSize: '13px', gridColumn: '1 / -1' }}
              />
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

export default AdminCategories
