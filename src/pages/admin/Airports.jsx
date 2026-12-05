import { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { Plane, Plus, Edit2, Trash2, Save, Search, X } from 'lucide-react'

function AdminAirports({ darkMode }) {
  const [airports, setAirports] = useState([])
  const [search, setSearch] = useState('')
  const [region, setRegion] = useState('')
  const [editingId, setEditingId] = useState(null)
  const [editForm, setEditForm] = useState({})
  const [showAdd, setShowAdd] = useState(false)
  const [newAirport, setNewAirport] = useState({
    code: '', name: '', city: '', region: '', country: '', description: ''
  })

  useEffect(() => { loadAirports() }, [])

  const loadAirports = () => {
    const token = localStorage.getItem('transphotos_token')
    fetch('/api/airports', {
      headers: token ? { Authorization: `Bearer ${token}` } : {}
    })
      .then(res => res.json())
      .then(data => { if (data.success) setAirports(data.airports) })
  }

  const handleAdd = () => {
    const token = localStorage.getItem('transphotos_token')
    if (!newAirport.code.trim() || !newAirport.name.trim()) return
    fetch('/api/airports', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(newAirport)
    })
      .then(res => res.json())
      .then(data => {
        if (data.success) {
          loadAirports()
          setNewAirport({ code: '', name: '', city: '', region: '', country: '', description: '' })
          setShowAdd(false)
        }
      })
  }

  const handleEdit = (ap) => {
    setEditingId(ap.id)
    setEditForm({
      code: ap.code, name: ap.name, city: ap.city,
      region: ap.region, country: ap.country, description: ap.description || ''
    })
  }

  const handleSave = (id) => {
    const token = localStorage.getItem('transphotos_token')
    if (!editForm.code.trim() || !editForm.name.trim()) return
    fetch(`/api/airports/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(editForm)
    })
      .then(res => res.json())
      .then(data => { if (data.success) { loadAirports(); setEditingId(null) } })
  }

  const handleDelete = (id) => {
    const token = localStorage.getItem('transphotos_token')
    if (!confirm('确定删除该机场？')) return
    fetch(`/api/airports/${id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` }
    })
      .then(res => res.json())
      .then(data => { if (data.success) loadAirports() })
  }

  const filtered = airports.filter(a => {
    if (search) {
      const haystack = `${a.code || ''}${a.name || ''}${a.city || ''}${a.country || ''}`.toLowerCase()
      if (!haystack.includes(search.toLowerCase())) return false
    }
    if (region && a.region !== region) return false
    return true
  }).sort((a, b) => {
    if (a.region !== b.region) return (a.region || '').localeCompare(b.region || '')
    return (a.code || '').localeCompare(b.code || '')
  })

  const regions = [...new Set(airports.map(a => a.region).filter(Boolean))]

  const cardStyle = {
    padding: '24px',
    borderRadius: '12px',
    background: darkMode ? '#1f2937' : '#fff',
    border: darkMode ? '1px solid #374151' : '1px solid #e5e7eb'
  }

  const inputStyle = {
    padding: '10px 12px',
    borderRadius: '8px',
    border: darkMode ? '1px solid #374151' : '1px solid #e5e7eb',
    background: darkMode ? '#111827' : '#f8f9fa',
    color: darkMode ? '#fff' : '#000'
  }

  return (
    <div style={{ padding: '40px 20px', maxWidth: '1200px', margin: '0 auto' }}>
      <div style={{ marginBottom: '20px' }}>
        <h1 style={{ fontSize: '28px', margin: '0 0 8px' }}>机场管理</h1>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
          <Link to="/admin" style={{ color: '#667eea', textDecoration: 'none' }}>← 返回管理中心</Link>
          <span style={{ opacity: 0.7 }}>共 {airports.length} 个机场</span>
        </div>
      </div>

      <div className="glass-surface" style={{ ...cardStyle, marginBottom: '20px', display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
        <div style={{ position: 'relative', flex: 1, minWidth: '200px' }}>
          <Search size={16} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', opacity: 0.5 }} />
          <input placeholder="搜索代码/名称/城市/国家" value={search} onChange={e => setSearch(e.target.value)} style={{ ...inputStyle, width: '100%', paddingLeft: '36px', boxSizing: 'border-box' }} />
        </div>
        <select value={region} onChange={e => setRegion(e.target.value)} style={{ ...inputStyle, minWidth: 150 }}>
          <option value="">全部地区</option>
          {regions.map(r => <option key={r} value={r}>{r}</option>)}
        </select>
        <button onClick={() => { setShowAdd(!showAdd); setEditingId(null) }}
          style={{ padding: '10px 20px', borderRadius: '8px', border: 'none', background: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)', color: '#fff', cursor: 'pointer' }}>
          <Plus size={16} style={{ display: 'inline', verticalAlign: 'middle' }} /> 添加机场
        </button>
      </div>

      {showAdd && (
        <div className="glass-surface" style={{ ...cardStyle, marginBottom: '20px' }}>
          <h2 style={{ margin: '0 0 16px' }}>添加新机场</h2>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '12px', marginBottom: '12px' }}>
            <input placeholder="四字代码" value={newAirport.code} onChange={e => setNewAirport({ ...newAirport, code: e.target.value.toUpperCase() })} style={inputStyle} maxLength={4} />
            <input placeholder="机场名称" value={newAirport.name} onChange={e => setNewAirport({ ...newAirport, name: e.target.value })} style={inputStyle} />
            <input placeholder="城市" value={newAirport.city} onChange={e => setNewAirport({ ...newAirport, city: e.target.value })} style={inputStyle} />
            <input placeholder="地区 (例：华北/东亚/欧洲/北美)" value={newAirport.region} onChange={e => setNewAirport({ ...newAirport, region: e.target.value })} style={inputStyle} />
            <input placeholder="国家" value={newAirport.country} onChange={e => setNewAirport({ ...newAirport, country: e.target.value })} style={inputStyle} />
          </div>
          <input placeholder="简介/描述" value={newAirport.description} onChange={e => setNewAirport({ ...newAirport, description: e.target.value })} style={{ ...inputStyle, width: '100%', marginBottom: '12px' }} />
          <div style={{ display: 'flex', gap: '8px' }}>
            <button onClick={handleAdd} style={{ padding: '10px 20px', borderRadius: '8px', border: 'none', background: '#10b981', color: '#fff', cursor: 'pointer' }}>
              <Save size={14} style={{ display: 'inline', verticalAlign: 'middle' }} /> 保存
            </button>
            <button onClick={() => setShowAdd(false)} style={{ padding: '10px 20px', borderRadius: '8px', border: '1px solid #667eea', background: 'transparent', color: '#667eea', cursor: 'pointer' }}>取消</button>
          </div>
        </div>
      )}

      <div style={{ display: 'grid', gap: '12px' }}>
        {filtered.map(ap => (
          <div key={ap.id} className="glass-surface" style={{ ...cardStyle, padding: '16px 20px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
            {editingId === ap.id ? (
              <div style={{ flex: 1, display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '8px' }}>
                <input value={editForm.code} onChange={e => setEditForm({ ...editForm, code: e.target.value.toUpperCase() })} placeholder="四字代码" style={inputStyle} maxLength={4} />
                <input value={editForm.name} onChange={e => setEditForm({ ...editForm, name: e.target.value })} placeholder="名称" style={inputStyle} />
                <input value={editForm.city} onChange={e => setEditForm({ ...editForm, city: e.target.value })} placeholder="城市" style={inputStyle} />
                <input value={editForm.region} onChange={e => setEditForm({ ...editForm, region: e.target.value })} placeholder="地区" style={inputStyle} />
                <input value={editForm.country} onChange={e => setEditForm({ ...editForm, country: e.target.value })} placeholder="国家" style={inputStyle} />
                <button onClick={() => handleSave(ap.id)} style={{ padding: '8px 16px', borderRadius: '6px', border: 'none', background: '#10b981', color: '#fff', cursor: 'pointer' }}>
                  <Save size={14} style={{ display: 'inline', verticalAlign: 'middle' }} /> 保存
                </button>
              </div>
            ) : (
              <>
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flex: 1, minWidth: 0 }}>
                  <Plane size={18} color="#667eea" />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap', marginBottom: '4px' }}>
                      <span style={{ fontFamily: 'Courier New, monospace', background: '#dbeafe', color: '#1e40af', padding: '2px 8px', borderRadius: '4px', fontSize: '13px', fontWeight: 'bold' }}>{ap.code}</span>
                      <strong style={{ fontSize: '16px' }}>{ap.name}</strong>
                    </div>
                    <div style={{ fontSize: '13px', opacity: 0.7 }}>{ap.city}{ap.city && ap.country ? ', ' : ''}{ap.country}</div>
                  </div>
                </div>
                <div style={{ fontSize: '12px', opacity: 0.5, marginRight: '12px' }}>{ap.region}</div>
                <div style={{ display: 'flex', gap: '8px' }}>
                  <button onClick={() => handleEdit(ap)} style={{ padding: '8px 12px', borderRadius: '6px', border: '1px solid #667eea', background: 'transparent', color: '#667eea', cursor: 'pointer' }}>
                    <Edit2 size={14} style={{ display: 'inline', verticalAlign: 'middle' }} /> 编辑
                  </button>
                  <button onClick={() => handleDelete(ap.id)} style={{ padding: '8px 12px', borderRadius: '6px', border: '1px solid #ef4444', background: 'transparent', color: '#ef4444', cursor: 'pointer' }}>
                    <Trash2 size={14} style={{ display: 'inline', verticalAlign: 'middle' }} /> 删除
                  </button>
                </div>
              </>
            )}
          </div>
        ))}
        {filtered.length === 0 && (
          <div style={{ textAlign: 'center', padding: '40px', opacity: 0.6 }}>没有找到匹配的机场</div>
        )}
      </div>
    </div>
  )
}

export default AdminAirports
