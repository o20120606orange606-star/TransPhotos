import { useState, useEffect, useRef } from 'react'
import { Plus } from 'lucide-react'
import '../../pages/Announcements.css'
import RichTextEditor from '../../components/RichTextEditor.jsx'

function formatDate(dateStr) {
  const d = new Date(dateStr)
  return `${d.getFullYear()}-${(d.getMonth() + 1).toString().padStart(2, '0')}-${d.getDate().toString().padStart(2, '0')} ${d.getHours().toString().padStart(2, '0')}:${d.getMinutes().toString().padStart(2, '0')}`
}

function stripHtml(html) {
  const tmp = document.createElement('div')
  tmp.innerHTML = html
  return (tmp.textContent || tmp.innerText || '').substring(0, 80)
}

function AnnouncementEditor({ editing, onClose, onSave, token }) {
  const [title, setTitle] = useState(editing?.title || '')
  const [content, setContent] = useState(editing?.content || '')
  const [images, setImages] = useState(editing?.images ? [...editing.images] : [])
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [uploading, setUploading] = useState(false)
  const [uploadingMap, setUploadingMap] = useState({})
  const fileInputRef = useRef(null)

  const handleImageUpload = async (e) => {
    const files = Array.from(e.target.files || [])
    if (files.length === 0) return
    for (const file of files) {
      const uid = Date.now() + '_' + Math.random().toString(36).slice(2, 8)
      setUploading(true)
      setUploadingMap(prev => ({ ...prev, [uid]: { name: file.name, percent: 0 } }))
      const formData = new FormData()
      formData.append('image', file)
      try {
        const data = await new Promise((resolve, reject) => {
          const xhr = new XMLHttpRequest()
          xhr.open('POST', '/api/admin/announcements/upload')
          xhr.setRequestHeader('Authorization', `Bearer ${token}`)
          xhr.upload.onprogress = (ev) => {
            if (ev.lengthComputable) setUploadingMap(prev => ({ ...prev, [uid]: { name: file.name, percent: Math.round((ev.loaded / ev.total) * 100) } }))
          }
          xhr.onload = () => {
            if (xhr.status >= 200 && xhr.status < 300) {
              try { resolve(JSON.parse(xhr.responseText)) }
              catch { reject(new Error('服务器响应格式错误')) }
            } else {
              try { reject(new Error(JSON.parse(xhr.responseText).error || '上传失败（状态码: ' + xhr.status + '）')) }
              catch { reject(new Error('上传失败（状态码: ' + xhr.status + '）')) }
            }
          }
          xhr.onerror = () => reject(new Error('网络错误，上传失败'))
          xhr.send(formData)
        })
        setUploadingMap(prev => ({ ...prev, [uid]: { name: file.name, percent: 100 } }))
        if (data.success) {
          setImages(prev => [...prev, { path: data.url, filename: data.filename, originalname: file.name }])
        } else {
          setError(data.error || '图片上传失败')
        }
      } catch (err) {
        console.error('图片上传失败:', err)
        setError(err.message || '图片上传失败')
      }
      setTimeout(() => setUploadingMap(prev => { const n = { ...prev }; delete n[uid]; return n }), 400)
    }
    setUploading(false)
    e.target.value = ''
  }

  const removeImage = (index) => {
    setImages(prev => prev.filter((_, i) => i !== index))
  }

  const insertImageToEditor = (url) => {
    setContent(prev => prev + `<img src="${url}" alt="" />`)
  }

  const handleSave = async () => {
    if (!title.trim()) { setError('请输入标题'); return }
    if (!content || !content.trim() || content === '<br>' || content === '<p></p>') {
      setError('请输入内容'); return
    }
    setSaving(true)
    setError('')
    try {
      let url, method
      if (editing) {
        url = `/api/admin/announcements/${editing.id}`
        method = 'PUT'
      } else {
        url = '/api/admin/announcements'
        method = 'POST'
      }
      const formData = new FormData()
      formData.append('title', title.trim())
      formData.append('content', content)
      formData.append('image_urls', JSON.stringify(images))
      const resp = await fetch(url, {
        method,
        headers: { Authorization: `Bearer ${token}` },
        body: formData
      })
      const data = await resp.json()
      if (data.success) {
        onSave()
        onClose()
      } else {
        setError(data.error || '保存失败')
      }
    } catch { setError('网络错误') }
    setSaving(false)
  }

  return (
    <div className="announcement-modal-overlay">
      <div className="editor-modal">
        <div className="editor-header">
          <h2>{editing ? '编辑公告' : '发布公告'}</h2>
          <button className="close-btn" onClick={onClose}>✕</button>
        </div>
        <div className="editor-body">
          <div className="field">
            <label>公告标题</label>
            <input
              type="text"
              value={title}
              onChange={e => setTitle(e.target.value)}
              placeholder="请输入公告标题"
              maxLength={100}
            />
          </div>
          <div className="field">
            <label>公告内容</label>
            <RichTextEditor
              value={content}
              onChange={setContent}
              placeholder="请输入公告内容，可以使用工具栏进行文字格式化..."
              token={token}
            />
          </div>
          <div className="ann-images-upload">
            <label style={{ fontSize: '14px', fontWeight: 600, color: 'var(--text-primary, #1a1a2e)', marginBottom: '8px', display: 'block' }}>附图（可选）</label>
            <div className="ann-images-list">
              {images.map((img, i) => (
                <div key={i} className="ann-image-item">
                  <img src={img.path} alt="" />
                  <button className="remove-img" onClick={() => removeImage(i)}>✕</button>
                </div>
              ))}
              {Object.entries(uploadingMap).map(([uid, u]) => (
                <div key={uid} className="ann-image-item" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '6px', background: 'var(--bg-secondary, #f9fafb)' }}>
                  <div style={{ width: '40px', height: '40px', border: '3px solid var(--border-color, #e5e7eb)', borderTopColor: 'var(--primary, #6366f1)', borderRadius: '50%', animation: 'spin 0.8s linear infinite' }} />
                  <div style={{ width: '100%', height: '6px', borderRadius: '3px', background: 'var(--border-color, #e5e7eb)', overflow: 'hidden' }}>
                    <div style={{ width: (u.percent || 0) + '%', height: '100%', background: 'linear-gradient(90deg, #6366f1, #818cf8)', borderRadius: '3px', transition: 'width 0.2s' }} />
                  </div>
                  <div style={{ fontSize: '11px', color: 'var(--text-secondary, #6b7280)', maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {u.name} {u.percent}%
                  </div>
                </div>
              ))}
              <div className="upload-img-btn" onClick={() => fileInputRef.current?.click()}>
                <span>+</span>
                <span>添加图片</span>
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                multiple
                style={{ display: 'none' }}
                onChange={handleImageUpload}
              />
            </div>
          </div>
        </div>
        <div className="editor-footer">
          <div className="error">{error}</div>
          <div className="buttons">
            <button className="btn-cancel" onClick={onClose}>取消</button>
            <button className="btn-save" onClick={handleSave} disabled={saving}>
              {saving ? '保存中...' : (editing ? '保存修改' : '发布公告')}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

export default function AdminAnnouncements({ darkMode }) {
  const [announcements, setAnnouncements] = useState([])
  const [loading, setLoading] = useState(true)
  const [showEditor, setShowEditor] = useState(false)
  const [editing, setEditing] = useState(null)
  const token = localStorage.getItem('transphotos_token')

  useEffect(() => { loadData() }, [])

  const loadData = async () => {
    setLoading(true)
    try {
      const res = await fetch('/api/admin/announcements', {
        headers: { Authorization: `Bearer ${token}` }
      })
      const data = await res.json()
      if (data.success) setAnnouncements(data.announcements)
    } catch {}
    setLoading(false)
  }

  const handleDelete = async (id) => {
    if (!confirm('确定要删除这条公告吗？')) return
    try {
      const res = await fetch(`/api/admin/announcements/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` }
      })
      const data = await res.json()
      if (data.success) loadData()
    } catch {}
  }

  const openNew = () => {
    setEditing(null)
    setShowEditor(true)
  }

  const openEdit = (ann) => {
    setEditing(ann)
    setShowEditor(true)
  }

  return (
    <div className="admin-announcements">
      <div className="page-header">
        <h1>📢 公告管理</h1>
        <button className="btn-primary" onClick={openNew}>
          <Plus size={18} />
          发布公告
        </button>
      </div>

      {loading ? (
        <div style={{ textAlign: 'center', padding: '60px', color: 'var(--text-secondary, #6b7280)' }}>加载中...</div>
      ) : announcements.length === 0 ? (
        <div style={{ textAlign: 'center', padding: '60px', color: 'var(--text-secondary, #6b7280)' }}>
          <div style={{ fontSize: 48, marginBottom: 16 }}>📝</div>
          <p>还没有发布任何公告，点击上方按钮发布第一条公告吧！</p>
        </div>
      ) : (
        <div className="ann-list">
          {announcements.map(ann => (
            <div key={ann.id} className="admin-ann-item">
              <div className="info">
                <h3>{ann.title}</h3>
                <div className="meta">
                  <span>👤 {ann.creator_name}</span>
                  <span>·</span>
                  <span>{formatDate(ann.created_at)}</span>
                  {ann.updated_at !== ann.created_at && (
                    <>
                      <span>·</span>
                      <span>更新于 {formatDate(ann.updated_at)}</span>
                    </>
                  )}
                  {ann.images && ann.images.length > 0 && (
                    <>
                      <span>·</span>
                      <span>🖼 {ann.images.length}张</span>
                    </>
                  )}
                </div>
                <div style={{ fontSize: 13, color: 'var(--text-secondary, #6b7280)', marginTop: 6, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {stripHtml(ann.content)}...
                </div>
              </div>
              <div className="actions">
                <button onClick={() => openEdit(ann)}>编辑</button>
                <button className="danger" onClick={() => handleDelete(ann.id)}>删除</button>
              </div>
            </div>
          ))}
        </div>
      )}

      {showEditor && (
        <AnnouncementEditor
          editing={editing}
          token={token}
          onClose={() => { setShowEditor(false); setEditing(null) }}
          onSave={loadData}
        />
      )}
    </div>
  )
}