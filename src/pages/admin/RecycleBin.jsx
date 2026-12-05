import { useState, useEffect } from 'react'
import { Trash2, RotateCcw, AlertTriangle, TrendingUp, RefreshCw } from 'lucide-react'

function AdminRecycleBin({ darkMode }) {
  const [photos, setPhotos] = useState([])
  const [loading, setLoading] = useState(true)
  const [total, setTotal] = useState(0)
  const [message, setMessage] = useState('')
  const token = localStorage.getItem('transphotos_token')

  const loadPhotos = () => {
    setLoading(true)
    fetch('/api/admin/recycle-bin', {
      headers: { 'Authorization': 'Bearer ' + token }
    })
      .then(r => r.json())
      .then(data => {
        if (data.success) {
          setPhotos(data.photos || [])
          setTotal(data.total || 0)
        }
      })
      .finally(() => setLoading(false))
  }

  useEffect(() => { loadPhotos() }, [])

  const handleRestore = (id, title) => {
    if (!window.confirm(`确定恢复 "${title}" 吗？`)) return
    fetch(`/api/admin/recycle-bin/${id}/restore`, {
      method: 'POST',
      headers: { 'Authorization': 'Bearer ' + token }
    })
      .then(r => r.json())
      .then(d => {
        if (d.success) { setMessage('✅ ' + (d.message || '已恢复')); loadPhotos() }
        else setMessage('❌ ' + (d.error || '恢复失败'))
        setTimeout(() => setMessage(''), 3000)
      })
  }

  const handlePermanentDelete = (id, title) => {
    if (!window.confirm(`⚠️ 确定永久删除 "${title}"？\n此操作不可撤销，图片文件将被彻底删除。`)) return
    fetch(`/api/admin/recycle-bin/${id}`, {
      method: 'DELETE',
      headers: { 'Authorization': 'Bearer ' + token }
    })
      .then(r => r.json())
      .then(d => {
        if (d.success) { setMessage('✅ ' + (d.message || '已永久删除')); loadPhotos() }
        else setMessage('❌ ' + (d.error || '删除失败'))
        setTimeout(() => setMessage(''), 3000)
      })
  }

  const handleCleanup = () => {
    if (!window.confirm('确定立即清理所有超过7天的照片？')) return
    fetch('/api/admin/recycle-bin/cleanup', {
      method: 'POST',
      headers: { 'Authorization': 'Bearer ' + token }
    })
      .then(r => r.json())
      .then(d => {
        if (d.success) {
          setMessage(`✅ 已清理 ${d.cleaned_count || 0} 张过期照片`)
          loadPhotos()
        } else setMessage('❌ ' + (d.error || '清理失败'))
        setTimeout(() => setMessage(''), 3000)
      })
  }

  return (
    <div style={{ padding: '40px 20px', maxWidth: '1200px', margin: '0 auto' }}>
      <div style={{ marginBottom: '24px' }}>
        <h1 style={{ fontSize: '28px', margin: '0 0 8px', display: 'flex', alignItems: 'center', gap: '10px' }}>
          <Trash2 size={28} color="#ef4444" /> 回收站
        </h1>
        <p style={{ opacity: 0.7, fontSize: '14px', margin: 0 }}>
          删除的照片将在这里保留 <strong>7 天</strong>，过期后自动永久删除。您可以在此恢复或立即永久删除。
        </p>
        {message && <div style={{
          padding: '10px 14px', marginTop: '12px', borderRadius: '8px',
          background: message.includes('✅') ? 'rgba(16,185,129,0.1)' : 'rgba(239,68,68,0.1)',
          color: message.includes('✅') ? '#047857' : '#b91c1c', fontSize: '14px'
        }}>{message}</div>}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '12px', marginBottom: '20px' }}>
        <div className="glass-surface" style={{ padding: '16px 20px', borderRadius: '12px', background: darkMode ? '#1f2937' : '#fff', border: darkMode ? '1px solid #374151' : '1px solid #e5e7eb' }}>
          <div style={{ fontSize: '12px', opacity: 0.7 }}>回收站总数</div>
          <div style={{ fontSize: '24px', fontWeight: 'bold', color: '#ef4444', marginTop: '4px' }}>{total}</div>
        </div>
        <div className="glass-surface" style={{ padding: '16px 20px', borderRadius: '12px', background: darkMode ? '#1f2937' : '#fff', border: darkMode ? '1px solid #374151' : '1px solid #e5e7eb' }}>
          <div style={{ fontSize: '12px', opacity: 0.7, marginBottom: '10px' }}>操作</div>
          <button onClick={loadPhotos} style={{ padding: '6px 14px', borderRadius: '6px', border: '1px solid #6366f1', background: 'transparent', color: '#6366f1', cursor: 'pointer', fontSize: '13px' }}>
            <RefreshCw size={12} style={{ display: 'inline', verticalAlign: 'middle', marginRight: '4px' }} />刷新
          </button>
          <button onClick={handleCleanup} style={{ marginLeft: '8px', padding: '6px 14px', borderRadius: '6px', border: '1px solid #ef4444', background: 'transparent', color: '#ef4444', cursor: 'pointer', fontSize: '13px' }}>
            <Trash2 size={12} style={{ display: 'inline', verticalAlign: 'middle', marginRight: '4px' }} />清理过期
          </button>
        </div>
      </div>

      {loading ? (
        <div style={{ textAlign: 'center', padding: '60px' }}>加载中...</div>
      ) : photos.length === 0 ? (
        <div className="glass-surface" style={{ textAlign: 'center', padding: '60px 20px', background: darkMode ? '#1f2937' : '#fff', borderRadius: '12px', border: darkMode ? '1px solid #374151' : '1px solid #e5e7eb' }}>
          <Trash2 size={48} style={{ opacity: 0.3, marginBottom: '10px' }} />
          <div style={{ opacity: 0.6 }}>回收站为空</div>
        </div>
      ) : (
        <div style={{ display: 'grid', gap: '12px' }}>
          {photos.map(p => (
            <div key={p.id} className="glass-surface" style={{
              display: 'flex', gap: '16px', padding: '16px',
              borderRadius: '12px',
              background: darkMode ? '#1f2937' : '#fff',
              border: '1px solid ' + (darkMode ? '#374151' : '#e5e7eb')
            }}>
              <img src={p.image_path || '/uploads/placeholder.svg'} alt={p.title}
                style={{ width: '120px', height: '120px', objectFit: 'cover', borderRadius: '8px', background: '#f3f4f6' }}
                onError={(e) => { e.target.style.opacity = '0.3' }} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <h3 style={{ margin: '0 0 6px', fontSize: '16px' }}>{p.title}</h3>
                {p.description && <p style={{ margin: '0 0 8px', opacity: 0.7, fontSize: '13px' }}>{p.description}</p>}
                <div style={{ display: 'flex', gap: '16px', flexWrap: 'wrap', fontSize: '12px', opacity: 0.7 }}>
                  <span>上传者: <strong>{p.uploader}</strong></span>
                  <span>删除者: <strong>{p.deleted_by}</strong></span>
                  <span>分类: <strong>{p.category_name || '未分类'}</strong></span>
                  <span>删除时间: <strong>{new Date(p.deleted_at).toLocaleString('zh-CN')}</strong></span>
                </div>
                <div style={{ marginTop: '10px', padding: '6px 12px', borderRadius: '6px', background: 'rgba(239,68,68,0.1)', color: '#b91c1c', fontSize: '13px', display: 'inline-block' }}>
                  <AlertTriangle size={14} style={{ display: 'inline', verticalAlign: 'middle' }} /> 剩余 {p.remaining_days} 天后永久删除
                </div>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', justifyContent: 'center' }}>
                <button onClick={() => handleRestore(p.id, p.title)} style={{ padding: '8px 16px', borderRadius: '6px', border: '1px solid #10b981', background: 'transparent', color: '#10b981', cursor: 'pointer', fontSize: '13px', whiteSpace: 'nowrap' }}>
                  <RotateCcw size={14} style={{ display: 'inline', verticalAlign: 'middle' }} /> 恢复
                </button>
                <button onClick={() => handlePermanentDelete(p.id, p.title)} style={{ padding: '8px 16px', borderRadius: '6px', border: '1px solid #ef4444', background: '#ef4444', color: '#fff', cursor: 'pointer', fontSize: '13px', whiteSpace: 'nowrap' }}>
                  <Trash2 size={14} style={{ display: 'inline', verticalAlign: 'middle' }} /> 永久删除
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

export default AdminRecycleBin
