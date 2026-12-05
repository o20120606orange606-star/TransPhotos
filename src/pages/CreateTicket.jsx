import { useState, useEffect } from 'react'
import { Link, useNavigate, useSearchParams, Navigate } from 'react-router-dom'
import { Send, Image, X, FileText, AlertTriangle, Upload, ArrowLeft } from 'lucide-react'
import { useAuth } from '../contexts/AuthContext.jsx'
import RichTextEditor from '../components/RichTextEditor.jsx'
import './Tickets.css'
import './Announcements.css'

function isHtml(str) {
  if (!str) return false
  return /<[a-z][\s\S]*>/i.test(str)
}

function renderContent(content) {
  if (isHtml(content)) {
    return <div className="ticket-html-content" dangerouslySetInnerHTML={{ __html: content }} />
  }
  return <div style={{ fontSize: '14px', lineHeight: 1.7, whiteSpace: 'pre-wrap' }}>{content}</div>
}

function CreateTicket({ darkMode }) {
  const { user, loading } = useAuth()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const [types, setTypes] = useState([])
  const [selectedType, setSelectedType] = useState(searchParams.get('type') || '')
  const [title, setTitle] = useState('')
  const [content, setContent] = useState('')
  const [attachments, setAttachments] = useState([])
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [typesLoading, setTypesLoading] = useState(true)
  const token = localStorage.getItem('transphotos_token')

  useEffect(() => {
    if (loading || !user) return
    setTypesLoading(true)
    fetch('/api/tickets/types', { headers: { Authorization: `Bearer ${token}` } })
      .then(r => r.json())
      .then(d => {
        if (d.success) setTypes(d.types)
      })
      .catch(() => {})
      .finally(() => setTypesLoading(false))
  }, [loading, user])

  if (loading) return <div style={{ padding: '60px', textAlign: 'center', background: darkMode ? '#0f172a' : '#f8fafc', minHeight: '100vh' }}>加载中...</div>
  if (!user) return <Navigate to="/login" />

  const handleFileSelect = (e) => {
    const files = Array.from(e.target.files)
    const newFiles = files.map(f => ({
      file: f,
      name: f.name,
      size: f.size,
      preview: f.type.startsWith('image/') ? URL.createObjectURL(f) : null
    }))
    setAttachments(prev => [...prev, ...newFiles].slice(0, 5))
  }

  const removeAttachment = (idx) => {
    setAttachments(prev => {
      const newArr = [...prev]
      if (newArr[idx].preview) URL.revokeObjectURL(newArr[idx].preview)
      newArr.splice(idx, 1)
      return newArr
    })
  }

  const getPlainText = (html) => {
    const tmp = document.createElement('div')
    tmp.innerHTML = html
    return (tmp.textContent || tmp.innerText || '').trim()
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')
    if (!selectedType) { setError('请选择工单类型'); return }
    if (!title.trim()) { setError('请输入工单标题'); return }
    if (!getPlainText(content)) { setError('请输入工单内容'); return }

    setSubmitting(true)
    try {
      const formData = new FormData()
      formData.append('type', selectedType)
      formData.append('title', title.trim())
      formData.append('content', content)
      attachments.forEach(a => formData.append('attachments', a.file))

      const res = await fetch('/api/tickets', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: formData
      })
      const d = await res.json()
      if (d.success) {
        navigate(`/tickets/${d.ticket.id}`)
      } else {
        setError(d.error || '提交失败')
      }
    } catch (err) {
      setError('网络错误，请重试')
    } finally {
      setSubmitting(false)
    }
  }

  const inputStyle = (extra = {}) => ({
    padding: '12px',
    borderRadius: '10px',
    border: darkMode ? '1px solid #374151' : '1px solid #e5e7eb',
    background: darkMode ? '#111827' : '#f8f9fa',
    color: darkMode ? '#fff' : '#000',
    fontSize: '14px',
    width: '100%',
    boxSizing: 'border-box',
    ...extra
  })

  return (
    <div className="tickets-page" style={{ background: darkMode ? '#0f172a' : 'var(--page-bg, #f8fafc)', minHeight: '100vh', padding: '40px 20px' }}>
      <div style={{ maxWidth: '800px', margin: '0 auto' }}>
        <Link to="/tickets" style={{ color: '#6366f1', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: '6px', marginBottom: '20px' }}>
          <ArrowLeft size={16} /> 返回工单列表
        </Link>

        <div className="glass-surface" style={{ background: darkMode ? '#1e293b' : '#fff', borderRadius: '16px', padding: '32px', boxShadow: darkMode ? '0 4px 20px rgba(0,0,0,0.3)' : '0 4px 20px rgba(0,0,0,0.08)' }}>
          <h1 style={{ margin: '0 0 8px', fontSize: '28px', display: 'flex', alignItems: 'center', gap: '12px' }}>
            <FileText size={28} color="#6366f1" /> 提交工单
          </h1>
          <p style={{ margin: '0 0 24px', opacity: 0.7, fontSize: '14px' }}>
            请选择工单类型并详细描述您的问题，我们会尽快处理。工单提交后可在「我的工单」中查看进度。
          </p>

          {error && (
            <div style={{ padding: '12px 16px', borderRadius: '10px', background: 'rgba(239,68,68,0.1)', color: '#ef4444', marginBottom: '20px', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <AlertTriangle size={18} /> {error}
            </div>
          )}

          <form onSubmit={handleSubmit}>
            <div style={{ marginBottom: '20px' }}>
              <label style={{ display: 'block', marginBottom: '10px', fontSize: '14px', fontWeight: 500 }}>工单类型 <span style={{ color: '#ef4444' }}>*</span></label>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))', gap: '10px' }}>
                {types.map(t => (
                  <div
                    key={t.key}
                    onClick={() => setSelectedType(t.key)}
                    style={{
                      padding: '14px',
                      borderRadius: '10px',
                      border: `2px solid ${selectedType === t.key ? t.color : (darkMode ? '#374151' : '#e5e7eb')}`,
                      background: selectedType === t.key ? t.color + '15' : 'transparent',
                      cursor: 'pointer',
                      transition: 'all 0.2s',
                      textAlign: 'center'
                    }}
                  >
                    <div style={{ fontSize: '24px', marginBottom: '6px' }}>{t.icon}</div>
                    <div style={{ fontSize: '14px', fontWeight: 500, color: selectedType === t.key ? t.color : 'inherit' }}>{t.name}</div>
                    <div style={{ fontSize: '11px', opacity: 0.6, marginTop: '4px' }}>{t.description}</div>
                  </div>
                ))}
              </div>
            </div>

            <div style={{ marginBottom: '20px' }}>
              <label style={{ display: 'block', marginBottom: '10px', fontSize: '14px', fontWeight: 500 }}>标题 <span style={{ color: '#ef4444' }}>*</span></label>
              <input
                type="text"
                placeholder="请简要描述您的问题"
                value={title}
                onChange={e => setTitle(e.target.value)}
                style={inputStyle()}
                maxLength={100}
              />
            </div>

            <div style={{ marginBottom: '20px' }}>
              <label style={{ display: 'block', marginBottom: '10px', fontSize: '14px', fontWeight: 500 }}>详细描述 <span style={{ color: '#ef4444' }}>*</span></label>
              <div style={darkMode ? {
                '--text-primary': '#f1f5f9',
                '--text-secondary': '#94a3b8',
                '--card-bg': '#1e293b',
                '--bg-secondary': '#0f172a',
                '--bg-hover': '#334155',
                '--border-color': '#475569',
                '--primary': '#6366f1',
                '--primary-light': '#818cf8',
                background: '#0f172a'
              } : {}}>
                <RichTextEditor
                  value={content}
                  onChange={setContent}
                  placeholder="请详细描述您遇到的问题、建议或投诉内容，可使用工具栏进行文字格式化..."
                  token={token}
                  uploadUrl="/api/tickets/upload"
                  minHeight={180}
                />
              </div>
            </div>

            <div style={{ marginBottom: '24px' }}>
              <label style={{ display: 'block', marginBottom: '10px', fontSize: '14px', fontWeight: 500 }}>
                附件图片 <span style={{ opacity: 0.6, fontWeight: 'normal' }}>(最多5张，可选)</span>
              </label>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
                {attachments.map((att, idx) => (
                  <div key={idx} style={{ position: 'relative', width: '100px', height: '100px', borderRadius: '8px', overflow: 'hidden', border: darkMode ? '1px solid #374151' : '1px solid #e5e7eb' }}>
                    {att.preview ? (
                      <img src={att.preview} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                    ) : (
                      <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', background: darkMode ? '#374151' : '#f3f4f6' }}>
                        <FileText size={24} />
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={() => removeAttachment(idx)}
                      style={{ position: 'absolute', top: '4px', right: '4px', width: '20px', height: '20px', borderRadius: '50%', background: 'rgba(0,0,0,0.6)', color: '#fff', border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                    >
                      <X size={12} />
                    </button>
                  </div>
                ))}
                {attachments.length < 5 && (
                  <label style={{ width: '100px', height: '100px', borderRadius: '8px', border: `2px dashed ${darkMode ? '#374151' : '#d1d5db'}`, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', gap: '4px' }}>
                    <Upload size={20} style={{ opacity: 0.5 }} />
                    <span style={{ fontSize: '11px', opacity: 0.6 }}>添加图片</span>
                    <input type="file" accept="image/*" multiple onChange={handleFileSelect} style={{ display: 'none' }} />
                  </label>
                )}
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              style={{
                width: '100%',
                padding: '14px',
                borderRadius: '10px',
                border: 'none',
                background: submitting ? '#94a3b8' : 'linear-gradient(135deg, #6366f1 0%, #8b5cf6 100%)',
                color: '#fff',
                fontSize: '16px',
                fontWeight: 500,
                cursor: submitting ? 'not-allowed' : 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '8px'
              }}
            >
              <Send size={18} /> {submitting ? '提交中...' : '提交工单'}
            </button>
          </form>
        </div>
      </div>
    </div>
  )
}

export { renderContent, isHtml }
export default CreateTicket