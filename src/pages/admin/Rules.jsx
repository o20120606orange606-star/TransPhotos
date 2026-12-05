import { useState, useEffect, useRef } from 'react'
import { Plus, Eye, FileText, Image, Video, File, Trash2, X } from 'lucide-react'
import '../../pages/Announcements.css'
import RichTextEditor from '../../components/RichTextEditor.jsx'

const CATEGORIES = [
  { value: '用户规则', label: '用户规则' },
  { value: '上传规则', label: '上传规则' },
  { value: '社区规则', label: '社区规则' },
  { value: '版权声明', label: '版权声明' },
  { value: '隐私政策', label: '隐私政策' },
]

const CATEGORY_LABELS = CATEGORIES.reduce((acc, cat) => {
  acc[cat.value] = cat.label
  return acc
}, {})

function formatDate(dateStr) {
  const d = new Date(dateStr)
  return `${d.getFullYear()}-${(d.getMonth() + 1).toString().padStart(2, '0')}-${d.getDate().toString().padStart(2, '0')} ${d.getHours().toString().padStart(2, '0')}:${d.getMinutes().toString().padStart(2, '0')}`
}

function stripHtml(html) {
  const tmp = document.createElement('div')
  tmp.innerHTML = html
  return (tmp.textContent || tmp.innerText || '').substring(0, 80)
}

function formatFileSize(bytes) {
  if (!bytes) return '0 B'
  const k = 1024
  const sizes = ['B', 'KB', 'MB', 'GB']
  const i = Math.floor(Math.log(bytes) / Math.log(k))
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i]
}

function getFileIcon(type) {
  if (type === 'image') return <Image size={20} />
  if (type === 'video') return <Video size={20} />
  return <File size={20} />
}

function RuleEditor({ editing, onClose, onSave, token }) {
  const [title, setTitle] = useState(editing?.title || '')
  const [category, setCategory] = useState(editing?.category || '用户规则')
  const [content, setContent] = useState(editing?.content || '')
  const [files, setFiles] = useState(editing?.files ? [...editing.files] : [])
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [uploadingFiles, setUploadingFiles] = useState([])
  const fileInputRef = useRef(null)

  const getFileType = (file) => {
    if (file.type?.startsWith('image/')) return 'image'
    if (file.type?.startsWith('video/')) return 'video'
    return 'file'
  }

  const handleFileUpload = async (e) => {
    const selectedFiles = Array.from(e.target.files || [])
    if (selectedFiles.length === 0) return

    const newUploadingFiles = selectedFiles.map((f, idx) => ({
      id: Date.now() + idx,
      name: f.name,
      progress: 0,
    }))
    setUploadingFiles(prev => [...prev, ...newUploadingFiles])

    for (let i = 0; i < selectedFiles.length; i++) {
      const file = selectedFiles[i]
      const uploadId = newUploadingFiles[i].id
      const formData = new FormData()
      formData.append('file', file)

      const updateProgress = (pct) => {
        setUploadingFiles(prev =>
          prev.map(u => u.id === uploadId ? { ...u, progress: pct } : u)
        )
      }

      try {
        const data = await new Promise((resolve, reject) => {
          const xhr = new XMLHttpRequest()
          xhr.open('POST', '/api/admin/rules/upload')
          xhr.setRequestHeader('Authorization', `Bearer ${token}`)
          xhr.upload.onprogress = (e) => {
            if (e.lengthComputable) updateProgress(Math.round((e.loaded / e.total) * 100))
          }
          xhr.onload = () => {
            if (xhr.status >= 200 && xhr.status < 300) {
              try { resolve(JSON.parse(xhr.responseText)) }
              catch { reject(new Error('服务器响应格式错误')) }
            } else {
              try {
                const err = JSON.parse(xhr.responseText)
                reject(new Error(err.error || '上传失败（状态码: ' + xhr.status + '）'))
              } catch {
                reject(new Error('上传失败（状态码: ' + xhr.status + '）'))
              }
            }
          }
          xhr.onerror = () => reject(new Error('网络错误，上传失败'))
          xhr.send(formData)
        })
        if (data.success) {
          updateProgress(100)
          setFiles(prev => [...prev, {
            path: data.url,
            url: data.url,
            filename: data.filename,
            originalname: file.name,
            size: data.size || file.size,
            type: data.type || getFileType(file),
          }])
        } else {
          throw new Error(data.error || '上传失败')
        }
      } catch (err) {
        console.error('文件上传失败:', err)
        updateProgress(-1)
      }

      setTimeout(() => {
        setUploadingFiles(prev => prev.filter(f => f.id !== uploadId))
      }, 500)
    }

    e.target.value = ''
  }

  const removeFile = (index) => {
    setFiles(prev => prev.filter((_, i) => i !== index))
  }

  const insertFileToEditor = (file) => {
    if (file.type === 'image') {
      setContent(prev => prev + `<img src="${file.url}" alt="${file.originalname || ''}" />`)
    } else if (file.type === 'video') {
      setContent(prev => prev + `<video controls preload="metadata" playsInline style="max-width:100%;border-radius:8px;"><source src="${file.url}" type="video/mp4"></video>`)
    } else {
      setContent(prev => prev + `<a href="${file.url}" target="_blank">${file.originalname || file.filename}</a>`)
    }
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
        url = `/api/admin/rules/${editing.id}`
        method = 'PUT'
      } else {
        url = '/api/admin/rules'
        method = 'POST'
      }
      const formData = new FormData()
      formData.append('title', title.trim())
      formData.append('content', content)
      formData.append('category', category)
      const fileList = files.map(f => ({
        filename: f.filename || f.originalname,
        path: f.url || f.path,
        size: f.size,
        type: f.type
      }))
      formData.append('file_list', JSON.stringify(fileList))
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
      <div className="editor-modal" style={{ maxWidth: '820px' }}>
        <div className="editor-header">
          <h2>{editing ? '编辑规则' : '创建规则'}</h2>
          <button className="close-btn" onClick={onClose}><X size={18} /></button>
        </div>
        <div className="editor-body">
          <div style={{ display: 'flex', gap: '16px', marginBottom: '16px' }}>
            <div className="field" style={{ flex: 2, marginBottom: 0 }}>
              <label>规则标题</label>
              <input
                type="text"
                value={title}
                onChange={e => setTitle(e.target.value)}
                placeholder="请输入规则标题"
                maxLength={100}
              />
            </div>
            <div className="field" style={{ flex: 1, marginBottom: 0 }}>
              <label>分类</label>
              <select
                value={category}
                onChange={e => setCategory(e.target.value)}
                style={{
                  width: '100%',
                  padding: '10px 14px',
                  borderRadius: '10px',
                  border: '1px solid var(--border-color, #e5e7eb)',
                  background: 'var(--bg-secondary, #f9fafb)',
                  fontSize: '15px',
                  color: 'var(--text-primary, #1a1a2e)',
                  outline: 'none',
                  cursor: 'pointer',
                  boxSizing: 'border-box',
                }}
              >
                {CATEGORIES.map(cat => (
                  <option key={cat.value} value={cat.value}>{cat.label}</option>
                ))}
              </select>
            </div>
          </div>
          <div className="field">
            <label>规则内容</label>
            <RichTextEditor
              value={content}
              onChange={setContent}
              placeholder="请输入规则内容，可以使用工具栏进行文字格式化..."
              token={token}
              uploadUrl="/api/admin/rules/upload"
              minHeight={240}
            />
          </div>
          <div className="ann-images-upload">
            <label style={{ fontSize: '14px', fontWeight: 600, color: 'var(--text-primary, #1a1a2e)', marginBottom: '8px', display: 'block' }}>
              附件（可选，支持图片、视频、普通文件）
            </label>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', marginTop: '10px' }}>
              {files.map((file, i) => (
                <div
                  key={i}
                  style={{
                    position: 'relative',
                    width: '120px',
                    borderRadius: '10px',
                    overflow: 'hidden',
                    border: '1px solid var(--border-color, #e5e7eb)',
                    background: 'var(--bg-secondary, #f9fafb)',
                  }}
                >
                  {file.type === 'image' ? (
                    <img
                      src={file.url}
                      alt=""
                      style={{ width: '100%', height: '80px', objectFit: 'cover', cursor: 'pointer' }}
                      onClick={() => insertFileToEditor(file)}
                      title="点击插入到编辑器"
                    />
                  ) : file.type === 'video' ? (
                    <div
                      style={{
                        width: '100%',
                        height: '80px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        background: 'linear-gradient(135deg, #667eea, #764ba2)',
                        color: 'white',
                        cursor: 'pointer',
                      }}
                      onClick={() => insertFileToEditor(file)}
                      title="点击插入到编辑器"
                    >
                      <Video size={28} />
                    </div>
                  ) : (
                    <div
                      style={{
                        width: '100%',
                        height: '80px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        background: 'linear-gradient(135deg, #f093fb, #f5576c)',
                        color: 'white',
                        cursor: 'pointer',
                      }}
                      onClick={() => insertFileToEditor(file)}
                      title="点击插入到编辑器"
                    >
                      <FileText size={28} />
                    </div>
                  )}
                  <div style={{ padding: '6px 8px', fontSize: '12px', color: 'var(--text-primary, #1a1a2e)' }}>
                    <div style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {file.originalname || file.filename}
                    </div>
                    <div style={{ fontSize: '11px', color: 'var(--text-secondary, #6b7280)', marginTop: '2px' }}>
                      {formatFileSize(file.size)}
                    </div>
                  </div>
                  <button
                    onClick={() => removeFile(i)}
                    style={{
                      position: 'absolute',
                      top: '4px',
                      right: '4px',
                      width: '22px',
                      height: '22px',
                      borderRadius: '50%',
                      background: 'rgba(0,0,0,0.6)',
                      color: 'white',
                      border: 'none',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: '14px',
                      lineHeight: 1,
                    }}
                  >
                    <X size={14} />
                  </button>
                </div>
              ))}
              {uploadingFiles.map(uf => (
                <div
                  key={uf.id}
                  style={{
                    width: '120px',
                    height: '120px',
                    borderRadius: '10px',
                    border: '1px solid var(--border-color, #e5e7eb)',
                    background: 'var(--bg-secondary, #f9fafb)',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '8px',
                    padding: '8px',
                    boxSizing: 'border-box',
                  }}
                >
                  {uf.progress === -1 ? (
                    <div style={{ fontSize: '12px', color: '#ef4444', textAlign: 'center', lineHeight: 1.4 }}>上传失败</div>
                  ) : (
                    <>
                      <div style={{ width: '32px', height: '32px', border: '3px solid var(--border-color, #e5e7eb)', borderTopColor: 'var(--primary, #6366f1)', borderRadius: '50%', animation: 'spin 0.8s linear infinite' }} />
                      <div style={{ fontSize: '12px', color: 'var(--text-secondary, #6b7280)' }}>上传中</div>
                      <div style={{ width: '100%', maxWidth: '90px', height: '6px', borderRadius: '3px', background: 'var(--border-color, #e5e7eb)', overflow: 'hidden' }}>
                        <div style={{ width: (uf.progress || 0) + '%', height: '100%', background: 'linear-gradient(90deg, #6366f1, #818cf8)', borderRadius: '3px', transition: 'width 0.2s' }} />
                      </div>
                      <div style={{ fontSize: '11px', fontWeight: 600, color: 'var(--primary, #6366f1)' }}>{uf.progress || 0}%</div>
                    </>
                  )}
                </div>
              ))}
              <div
                onClick={() => fileInputRef.current?.click()}
                style={{
                  width: '120px',
                  height: '120px',
                  borderRadius: '10px',
                  border: '2px dashed var(--border-color, #e5e7eb)',
                  background: 'var(--bg-secondary, #f9fafb)',
                  cursor: 'pointer',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '4px',
                  color: 'var(--text-secondary, #6b7280)',
                  fontSize: '12px',
                  transition: 'all 0.2s',
                }}
                onMouseEnter={e => {
                  e.currentTarget.style.borderColor = 'var(--primary, #6366f1)'
                  e.currentTarget.style.color = 'var(--primary, #6366f1)'
                  e.currentTarget.style.background = 'var(--primary-bg, #eef2ff)'
                }}
                onMouseLeave={e => {
                  e.currentTarget.style.borderColor = 'var(--border-color, #e5e7eb)'
                  e.currentTarget.style.color = 'var(--text-secondary, #6b7280)'
                  e.currentTarget.style.background = 'var(--bg-secondary, #f9fafb)'
                }}
              >
                <Plus size={24} />
                <span>添加文件</span>
              </div>
              <input
                ref={fileInputRef}
                type="file"
                multiple
                style={{ display: 'none' }}
                onChange={handleFileUpload}
              />
            </div>
            <div style={{ fontSize: '12px', color: 'var(--text-secondary, #6b7280)', marginTop: '8px' }}>
              支持图片、视频、文档等多种文件类型，点击文件缩略图可插入到编辑器中
            </div>
          </div>
        </div>
        <div className="editor-footer">
          <div className="error">{error}</div>
          <div className="buttons">
            <button className="btn-cancel" onClick={onClose}>取消</button>
            <button className="btn-save" onClick={handleSave} disabled={saving}>
              {saving ? '保存中...' : (editing ? '保存修改' : '创建规则')}
            </button>
          </div>
        </div>
      </div>
      <style>{`
        @keyframes spin {
          to { transform: rotate(360deg); }
        }
      `}</style>
    </div>
  )
}

export default function AdminRules({ darkMode }) {
  const [rules, setRules] = useState([])
  const [loading, setLoading] = useState(true)
  const [showEditor, setShowEditor] = useState(false)
  const [editing, setEditing] = useState(null)
  const [filterCategory, setFilterCategory] = useState('all')
  const token = localStorage.getItem('transphotos_token')

  useEffect(() => { loadData() }, [])

  const loadData = async () => {
    setLoading(true)
    try {
      const res = await fetch('/api/admin/rules', {
        headers: { Authorization: `Bearer ${token}` }
      })
      const data = await res.json()
      if (data.success) setRules(data.rules || data.data || [])
    } catch {}
    setLoading(false)
  }

  const handleDelete = async (id) => {
    if (!confirm('确定要删除这条规则吗？')) return
    try {
      const res = await fetch(`/api/admin/rules/${id}`, {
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

  const openEdit = (rule) => {
    setEditing(rule)
    setShowEditor(true)
  }

  const filteredRules = filterCategory === 'all'
    ? rules
    : rules.filter(r => r.category === filterCategory)

  return (
    <div className="admin-announcements">
      <div className="page-header">
        <h1>📋 规则管理</h1>
        <button className="btn-primary" onClick={openNew}>
          <Plus size={18} />
          创建规则
        </button>
      </div>

      <div style={{
        display: 'flex',
        gap: '8px',
        marginBottom: '20px',
        flexWrap: 'wrap',
      }}>
        <button
          onClick={() => setFilterCategory('all')}
          style={{
            padding: '6px 16px',
            borderRadius: '20px',
            border: '1px solid var(--border-color, #e5e7eb)',
            background: filterCategory === 'all' ? 'linear-gradient(135deg, var(--primary, #6366f1), var(--primary-light, #818cf8))' : 'var(--card-bg, #ffffff)',
            color: filterCategory === 'all' ? 'white' : 'var(--text-primary, #1a1a2e)',
            fontSize: '13px',
            fontWeight: 500,
            cursor: 'pointer',
            transition: 'all 0.2s',
          }}
        >
          全部
        </button>
        {CATEGORIES.map(cat => (
          <button
            key={cat.value}
            onClick={() => setFilterCategory(cat.value)}
            style={{
              padding: '6px 16px',
              borderRadius: '20px',
              border: '1px solid var(--border-color, #e5e7eb)',
              background: filterCategory === cat.value ? 'linear-gradient(135deg, var(--primary, #6366f1), var(--primary-light, #818cf8))' : 'var(--card-bg, #ffffff)',
              color: filterCategory === cat.value ? 'white' : 'var(--text-primary, #1a1a2e)',
              fontSize: '13px',
              fontWeight: 500,
              cursor: 'pointer',
              transition: 'all 0.2s',
            }}
          >
            {cat.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div style={{ textAlign: 'center', padding: '60px', color: 'var(--text-secondary, #6b7280)' }}>加载中...</div>
      ) : filteredRules.length === 0 ? (
        <div style={{ textAlign: 'center', padding: '60px', color: 'var(--text-secondary, #6b7280)' }}>
          <div style={{ fontSize: 48, marginBottom: 16 }}>📋</div>
          <p>还没有创建任何规则，点击上方按钮创建第一条规则吧！</p>
        </div>
      ) : (
        <div className="ann-list">
          {filteredRules.map(rule => (
            <div key={rule.id} className="admin-ann-item">
              <div className="info">
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '6px' }}>
                  <h3 style={{ margin: 0 }}>{rule.title}</h3>
                  <span style={{
                    padding: '2px 10px',
                    borderRadius: '12px',
                    fontSize: '12px',
                    fontWeight: 500,
                    background: 'var(--primary-bg, #eef2ff)',
                    color: 'var(--primary, #6366f1)',
                  }}>
                    {CATEGORY_LABELS[rule.category] || rule.category}
                  </span>
                </div>
                <div className="meta">
                  <span>{formatDate(rule.created_at)}</span>
                  <span>·</span>
                  <span style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                    <Eye size={14} />
                    {rule.view_count || rule.views || 0}
                  </span>
                  {rule.files && rule.files.length > 0 && (
                    <>
                      <span>·</span>
                      <span style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                        <FileText size={14} />
                        {rule.files.length}个附件
                      </span>
                    </>
                  )}
                </div>
                <div style={{ fontSize: 13, color: 'var(--text-secondary, #6b7280)', marginTop: 6, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {stripHtml(rule.content)}...
                </div>
              </div>
              <div className="actions">
                <button onClick={() => openEdit(rule)}>编辑</button>
                <button className="danger" onClick={() => handleDelete(rule.id)}>删除</button>
              </div>
            </div>
          ))}
        </div>
      )}

      {showEditor && (
        <RuleEditor
          editing={editing}
          token={token}
          onClose={() => { setShowEditor(false); setEditing(null) }}
          onSave={loadData}
        />
      )}
    </div>
  )
}
