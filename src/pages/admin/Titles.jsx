import { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { Award, Plus, Edit2, Trash2, X, Check, Palette, Type } from 'lucide-react'

function AdminTitles({ darkMode }) {
  const [titles, setTitles] = useState([])
  const [loading, setLoading] = useState(true)
  const [showEditor, setShowEditor] = useState(false)
  const [editing, setEditing] = useState(null) // null = 新建, 对象 = 编辑
  const [form, setForm] = useState({ name: '', icon: '🎖️', description: '', bg_color: '#ede9fe', text_color: '#7c3aed', border_color: '#8b5cf6', sort_order: 50 })
  const [saving, setSaving] = useState(false)

  const token = localStorage.getItem('transphotos_token')

  useEffect(() => { loadTitles() }, [])

  const loadTitles = () => {
    fetch('/api/titles')
      .then(r => r.json())
      .then(d => { if (d.success) setTitles(d.titles); setLoading(false) })
      .catch(() => setLoading(false))
  }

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
        loadTitles()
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
      if (data.success) loadTitles()
      else alert(data.error || '删除失败')
    } catch (e) { alert('删除失败') }
  }

  // 一些配色预设，方便快速选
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

  return (
    <div style={{padding: '40px 20px', maxWidth: '1400px', margin: '0 auto', color: darkMode ? '#fff' : '#111'}}>
      <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '24px', flexWrap: 'wrap', gap: '16px'}}>
        <div>
          <h1 style={{fontSize: '28px', margin: '0 0 8px', display: 'flex', alignItems: 'center', gap: '10px'}}>
            <Award size={28} color="#8b5cf6" /> 称号库
          </h1>
          <p style={{margin: 0, fontSize: '14px', color: mutedText}}>在此创建、编辑和删除称号。用户获得的称号会以设定的颜色和图标展示在个人主页。</p>
          <Link to="/admin" style={{color: '#667eea', textDecoration: 'none', fontSize: '14px', marginTop: '8px', display: 'inline-block'}}>← 返回管理中心</Link>
        </div>
        <button
          onClick={openNew}
          style={{padding: '10px 18px', borderRadius: '10px', border: 'none', background: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)', color: '#fff', cursor: 'pointer', fontSize: '14px', fontWeight: 500, display: 'inline-flex', alignItems: 'center', gap: '8px'}}
        >
          <Plus size={16} /> 新建称号
        </button>
      </div>

      {loading ? (
        <div style={{textAlign: 'center', padding: '60px'}}>加载中...</div>
      ) : sortedTitles.length === 0 ? (
        <div className="glass-surface" style={{padding: '80px 20px', textAlign: 'center', background: cardBg, borderRadius: '16px', border: `1px solid ${cardBorder}`}}>
          <Award size={48} color="#8b5cf6" style={{opacity: 0.4}} />
          <p style={{marginTop: '16px', fontSize: '16px', opacity: 0.7}}>称号库是空的，点击右上角「新建称号」开始创建吧</p>
        </div>
      ) : (
        <div style={{display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: '16px'}}>
          {sortedTitles.map(t => (
            <div key={t.id} className="glass-surface" style={{background: cardBg, borderRadius: '14px', padding: '18px', border: `1px solid ${cardBorder}`, display: 'flex', flexDirection: 'column', gap: '12px'}}>
              <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start'}}>
                <span
                  style={{
                    display: 'inline-flex', alignItems: 'center', gap: '6px',
                    padding: '6px 14px', borderRadius: '20px', fontSize: '14px',
                    background: t.bg_color, color: t.text_color, border: `1px solid ${t.border_color}`,
                    fontWeight: 600
                  }}
                >
                  <span style={{fontSize: '16px'}}>{t.icon}</span>{t.name}
                </span>
                <span style={{fontSize: '11px', color: mutedText}}>ID: {t.id}</span>
              </div>
              {t.description ? (
                <p style={{margin: 0, fontSize: '13px', color: mutedText, minHeight: '32px'}}>{t.description}</p>
              ) : (
                <p style={{margin: 0, fontSize: '13px', color: mutedText, fontStyle: 'italic', minHeight: '32px'}}>无描述</p>
              )}
              <div style={{display: 'flex', gap: '8px', marginTop: 'auto'}}>
                <button
                  onClick={() => openEdit(t)}
                  style={{flex: 1, padding: '7px 10px', borderRadius: '8px', border: '1px solid #8b5cf6', background: 'transparent', color: '#8b5cf6', cursor: 'pointer', fontSize: '13px', display: 'inline-flex', justifyContent: 'center', alignItems: 'center', gap: '6px'}}
                >
                  <Edit2 size={13} /> 编辑
                </button>
                <button
                  onClick={() => handleDelete(t)}
                  style={{flex: 1, padding: '7px 10px', borderRadius: '8px', border: '1px solid #ef4444', background: 'transparent', color: '#ef4444', cursor: 'pointer', fontSize: '13px', display: 'inline-flex', justifyContent: 'center', alignItems: 'center', gap: '6px'}}
                >
                  <Trash2 size={13} /> 删除
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* 编辑器弹窗 */}
      {showEditor && (
        <div
          onClick={() => !saving && setShowEditor(false)}
          style={{position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000}}
        >
          <div
            onClick={e => e.stopPropagation()}
            className="glass-surface"
            style={{background: cardBg, color: darkMode ? '#fff' : '#111', borderRadius: '16px', padding: '24px', width: '520px', maxWidth: '90vw', maxHeight: '88vh', overflowY: 'auto'}}
          >
            <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px'}}>
              <h2 style={{margin: 0, fontSize: '20px'}}>{editing ? '编辑称号' : '新建称号'}</h2>
              <button onClick={() => setShowEditor(false)} style={{background: 'transparent', border: 'none', cursor: 'pointer'}}><X size={20} /></button>
            </div>

            {/* 预览 */}
            <div style={{padding: '16px', borderRadius: '10px', border: `1px dashed ${cardBorder}`, marginBottom: '20px', textAlign: 'center'}}>
              <span style={{fontSize: '11px', color: mutedText, display: 'block', marginBottom: '8px'}}>预览</span>
              <span style={{display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '6px 14px', borderRadius: '20px', fontSize: '14px', background: form.bg_color, color: form.text_color, border: `1px solid ${form.border_color}`, fontWeight: 600}}>
                <span style={{fontSize: '16px'}}>{form.icon || '🎖️'}</span>{form.name || '(称号名称)'}
              </span>
            </div>

            <FormField label="名称" required>
              <input type="text" value={form.name} onChange={e => setForm({...form, name: e.target.value})} placeholder="如：交通工具摄影达人" style={inputStyle(inputBg, inputBorder, darkMode)} />
            </FormField>

            <FormField label="图标 (可粘贴任意 emoji 或符号)">
              <input type="text" value={form.icon} onChange={e => setForm({...form, icon: e.target.value})} placeholder="🎖️" style={{...inputStyle(inputBg, inputBorder, darkMode), width: '80px'}} />
              <div style={{display: 'flex', gap: '6px', flexWrap: 'wrap', marginTop: '8px'}}>
                {['🎖️','🏆','⭐','👑','✈️','🛩️','🚀','📷','🔥','💎','🎯','🌟','👁️','🗺️','🎨','⚡'].map(em => (
                  <button key={em} type="button" onClick={() => setForm({...form, icon: em})} style={{fontSize: '18px', padding: '4px 8px', borderRadius: '8px', border: `1px solid ${inputBorder}`, background: inputBg, cursor: 'pointer', color: darkMode ? '#fff' : '#000'}}>{em}</button>
                ))}
              </div>
            </FormField>

            <FormField label="描述（可选）">
              <textarea value={form.description} onChange={e => setForm({...form, description: e.target.value})} placeholder="简述此称号的意义" rows={2} style={{...inputStyle(inputBg, inputBorder, darkMode), resize: 'vertical'}} />
            </FormField>

            <FormField label="配色方案">
              <div style={{display: 'flex', flexWrap: 'wrap', gap: '8px', marginBottom: '10px'}}>
                {colorPresets.map((p, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => applyPreset(p)}
                    style={{padding: '4px 10px', fontSize: '12px', borderRadius: '8px', background: p.bg, color: p.text, border: `1px solid ${p.border}`, cursor: 'pointer', fontWeight: 500}}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
              <div style={{display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '10px'}}>
                <ColorPicker label="背景色" value={form.bg_color} onChange={v => setForm({...form, bg_color: v})} darkMode={darkMode} />
                <ColorPicker label="文字色" value={form.text_color} onChange={v => setForm({...form, text_color: v})} darkMode={darkMode} />
                <ColorPicker label="边框色" value={form.border_color} onChange={v => setForm({...form, border_color: v})} darkMode={darkMode} />
              </div>
            </FormField>

            <FormField label="排序 (数字越小越靠前)">
              <input type="number" value={form.sort_order} onChange={e => setForm({...form, sort_order: Number(e.target.value) || 0})} style={inputStyle(inputBg, inputBorder, darkMode)} />
            </FormField>

            <div style={{marginTop: '24px', display: 'flex', gap: '10px', justifyContent: 'flex-end'}}>
              <button onClick={() => setShowEditor(false)} disabled={saving} style={{padding: '9px 18px', borderRadius: '8px', border: `1px solid ${inputBorder}`, background: 'transparent', cursor: 'pointer', fontSize: '14px', color: darkMode ? '#fff' : '#333'}}>取消</button>
              <button onClick={handleSubmit} disabled={saving} style={{padding: '9px 18px', borderRadius: '8px', border: 'none', background: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)', color: '#fff', cursor: 'pointer', fontSize: '14px', fontWeight: 500, display: 'inline-flex', alignItems: 'center', gap: '6px'}}>
                <Check size={16} /> {saving ? '保存中...' : '保存'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function FormField({ label, required, children }) {
  return (
    <div style={{marginBottom: '14px'}}>
      <label style={{display: 'block', fontSize: '13px', fontWeight: 500, marginBottom: '6px'}}>{label}{required && <span style={{color: '#ef4444', marginLeft: '2px'}}>*</span>}</label>
      {children}
    </div>
  )
}

function ColorPicker({ label, value, onChange, darkMode }) {
  return (
    <div style={{display: 'flex', flexDirection: 'column', gap: '4px'}}>
      <span style={{fontSize: '12px', opacity: 0.7}}>{label}</span>
      <div style={{display: 'flex', gap: '6px', alignItems: 'center'}}>
        <input type="color" value={value} onChange={e => onChange(e.target.value)} style={{width: '36px', height: '32px', border: 'none', borderRadius: '6px', cursor: 'pointer', background: 'transparent', padding: 0}} />
        <input type="text" value={value} onChange={e => onChange(e.target.value)} style={{flex: 1, padding: '6px 8px', borderRadius: '6px', border: `1px solid ${darkMode ? '#4b5563' : '#d1d5db'}`, background: darkMode ? '#374151' : '#fff', color: darkMode ? '#fff' : '#000', fontSize: '12px', fontFamily: 'monospace'}} />
      </div>
    </div>
  )
}

function inputStyle(bg, border, darkMode) {
  return {
    width: '100%', padding: '9px 12px', borderRadius: '8px',
    border: `1px solid ${border}`, background: bg, color: darkMode ? '#fff' : '#000',
    fontSize: '14px', outline: 'none', boxSizing: 'border-box'
  }
}

export default AdminTitles
