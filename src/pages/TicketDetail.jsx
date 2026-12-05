import { useState, useEffect, useRef } from 'react'
import { useParams, Link, useNavigate, Navigate } from 'react-router-dom'
import { ArrowLeft, Send, User, Clock, CheckCircle, FileText, AlertTriangle, AlertCircle, Lightbulb, MessageSquare, Package, ChevronDown, ChevronUp } from 'lucide-react'
import { useAuth } from '../contexts/AuthContext.jsx'
import RichTextEditor from '../components/RichTextEditor.jsx'
import { isHtml } from './CreateTicket.jsx'
import './Tickets.css'
import './Announcements.css'

const TYPE_ICONS = {
  suggestion: Lightbulb,
  bug: AlertTriangle,
  complaint: AlertCircle,
  consultation: MessageSquare,
  other: Package
}

const TYPE_COLORS = {
  suggestion: '#f59e0b',
  bug: '#ef4444',
  complaint: '#f97316',
  consultation: '#3b82f6',
  other: '#6b7280'
}

const STATUS_MAP = {
  open: { label: '待处理', color: '#ef4444' },
  replied: { label: '已回复', color: '#f59e0b' },
  closed: { label: '已完结', color: '#10b981' }
}

function renderContent(content, darkMode) {
  if (isHtml(content)) {
    return <div className="ticket-html-content" dangerouslySetInnerHTML={{ __html: content }} />
  }
  return <div style={{ fontSize: '14px', lineHeight: 1.7, whiteSpace: 'pre-wrap' }}>{content}</div>
}

export default function TicketDetail({ darkMode, socket }) {
  const { id } = useParams()
  const { user, loading } = useAuth()
  const navigate = useNavigate()
  const [ticket, setTicket] = useState(null)
  const [replies, setReplies] = useState([])
  const [replyContent, setReplyContent] = useState('')
  const [replyFiles, setReplyFiles] = useState([])
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const [loadingData, setLoadingData] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [imageModal, setImageModal] = useState(null)
  const [showAll, setShowAll] = useState(false)
  const token = localStorage.getItem('transphotos_token')
  const repliesEndRef = useRef(null)

  const fetchData = async () => {
    try {
      const ticketRes = await fetch(`/api/tickets/${id}`, { headers: { Authorization: `Bearer ${token}` } })
      const td = await ticketRes.json()
      if (td.success) {
        setTicket(td.ticket)
        setReplies(td.ticket.replies || [])
        setLoadError('')
      } else {
        setLoadError(td.error || '工单不存在')
      }
    } catch (err) {
      setLoadError('网络错误，无法加载工单')
    } finally {
      setLoadingData(false)
    }
  }

  useEffect(() => {
    if (loading || !user) return
    fetchData()
  }, [id, loading, user])

  useEffect(() => {
    if (!socket || !id) return
    const onReply = (data) => {
      if (data.ticket_id === parseInt(id)) {
        setReplies(prev => [...prev, data.reply])
        setTicket(prev => prev ? { ...prev, status: data.reply.status || prev.status } : prev)
      }
    }
    socket.on('ticket:reply', onReply)
    return () => socket.off('ticket:reply', onReply)
  }, [socket, id])

  const getPlainText = (html) => {
    const tmp = document.createElement('div')
    tmp.innerHTML = html
    return (tmp.textContent || tmp.innerText || '').trim()
  }

  const handleReplyFile = (e) => {
    const files = Array.from(e.target.files)
    setReplyFiles(prev => [...prev, ...files].slice(0, 5))
  }

  const handleReply = async (e) => {
    e.preventDefault()
    if (!getPlainText(replyContent) && replyFiles.length === 0) return
    setSending(true)
    setError('')
    try {
      const formData = new FormData()
      formData.append('content', replyContent)
      replyFiles.forEach(f => formData.append('attachments', f))
      const res = await fetch(`/api/tickets/${id}/replies`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: formData
      })
      const d = await res.json()
      if (d.success) {
        setReplyContent('')
        setReplyFiles([])
        fetchData()
      } else {
        setError(d.error || '发送失败')
      }
    } catch (err) {
      setError('网络错误')
    } finally {
      setSending(false)
    }
  }

  const handleClose = async () => {
    if (!confirm('确定要关闭工单吗？关闭后将无法继续回复。')) return
    try {
      await fetch(`/api/tickets/${id}/close`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` }
      })
      fetchData()
    } catch (err) {
      console.error('关闭失败:', err)
    }
  }

  if (loading) return <div style={{ padding: '60px', textAlign: 'center', background: darkMode ? '#0f172a' : '#f8fafc', minHeight: '100vh' }}>加载中...</div>
  if (!user) return <Navigate to="/login" />
  if (loadingData) return <div style={{ padding: '60px', textAlign: 'center', background: darkMode ? '#0f172a' : '#f8fafc', minHeight: '100vh' }}>加载工单详情...</div>
  if (!ticket) return (
    <div style={{ padding: '60px', textAlign: 'center', background: darkMode ? '#0f172a' : '#f8fafc', minHeight: '100vh' }}>
      <div style={{ fontSize: '48px', marginBottom: '16px' }}>😕</div>
      <p style={{ fontSize: '16px', color: darkMode ? '#94a3b8' : '#64748b', marginBottom: '20px' }}>{loadError || '工单不存在'}</p>
      <button
        onClick={() => navigate('/tickets')}
        style={{
          padding: '10px 24px', borderRadius: '8px', border: 'none',
          background: '#6366f1', color: '#fff', cursor: 'pointer', fontSize: '14px'
        }}
      >返回工单列表</button>
    </div>
  )

  const isOwner = ticket.user_id === user.id
  const isAdmin = user.role === 'admin' || user.role === 'superadmin'
  const canReply = ticket.status !== 'closed' && (isOwner || isAdmin)
  const TypeIcon = TYPE_ICONS[ticket.type] || Package
  const typeColor = TYPE_COLORS[ticket.type] || '#6b7280'
  const statusInfo = STATUS_MAP[ticket.status] || STATUS_MAP.pending

  const displayedReplies = showAll ? replies : replies.slice(0, 50)

  return (
    <div className="tickets-page" style={{ background: darkMode ? '#0f172a' : 'var(--page-bg, #f8fafc)', minHeight: '100vh', padding: '20px' }}>
      <div style={{ maxWidth: '860px', margin: '0 auto' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '20px', flexWrap: 'wrap' }}>
          <Link to="/tickets" style={{ color: '#6366f1', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
            <ArrowLeft size={16} /> 返回
          </Link>
          <span style={{ opacity: 0.3 }}>|</span>
          <span style={{ fontSize: '13px', opacity: 0.6 }}>#{ticket.id}</span>
          <div style={{ flex: 1 }} />
          {isOwner && ticket.status !== 'closed' && (
            <button onClick={handleClose} style={{
              padding: '8px 16px', borderRadius: '8px', border: 'none',
              background: 'rgba(239,68,68,0.1)', color: '#ef4444', cursor: 'pointer',
              fontSize: '13px', display: 'flex', alignItems: 'center', gap: '6px'
            }}>
              <CheckCircle size={14} /> 关闭工单
            </button>
          )}
          {isAdmin && ticket.status !== 'closed' && (
            <button onClick={async () => {
              const next = ticket.status === 'replied' ? 'closed' : 'replied'
              await fetch(`/api/tickets/${id}/status`, {
                method: 'POST',
                headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
                body: JSON.stringify({ status: next })
              })
              fetchData()
            }} style={{
              padding: '8px 16px', borderRadius: '8px', border: 'none',
              background: ticket.status === 'replied' ? 'rgba(239,68,68,0.1)' : 'rgba(99,102,241,0.1)',
              color: ticket.status === 'replied' ? '#ef4444' : '#6366f1',
              cursor: 'pointer', fontSize: '13px', display: 'flex', alignItems: 'center', gap: '6px'
            }}>
              {ticket.status === 'replied' ? <><CheckCircle size={14} /> 完结工单</> : '标记已回复'}
            </button>
          )}
        </div>

        <div className="glass-surface" style={{ background: darkMode ? '#1e293b' : '#fff', borderRadius: '16px', padding: '24px', marginBottom: '16px', boxShadow: darkMode ? '0 2px 10px rgba(0,0,0,0.3)' : '0 2px 10px rgba(0,0,0,0.06)' }}>
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: '16px', marginBottom: '16px', flexWrap: 'wrap' }}>
            <div style={{ width: '48px', height: '48px', borderRadius: '12px', background: typeColor + '20', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
              <TypeIcon size={24} color={typeColor} />
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <h1 style={{ margin: '0 0 8px', fontSize: '22px', wordBreak: 'break-word' }}>{ticket.title}</h1>
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
                <span style={{ padding: '3px 10px', borderRadius: '20px', fontSize: '12px', background: typeColor + '20', color: typeColor }}>{ticket.type_name}</span>
                <span style={{ padding: '3px 10px', borderRadius: '20px', fontSize: '12px', background: statusInfo.color + '20', color: statusInfo.color }}>
                  {statusInfo.label}
                </span>
                <span style={{ fontSize: '12px', opacity: 0.5, display: 'flex', alignItems: 'center', gap: '4px' }}>
                  <Clock size={12} /> {new Date(ticket.created_at).toLocaleString('zh-CN')}
                </span>
              </div>
            </div>
          </div>

          <div style={{ padding: '16px', borderRadius: '12px', background: darkMode ? '#0f172a' : '#f8fafc', marginBottom: '16px' }}>
            {renderContent(ticket.content, darkMode)}
            {ticket.attachments && ticket.attachments.length > 0 && (
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '12px' }}>
                {ticket.attachments.map((att, i) => (
                  att.url && (
                    <img key={i} src={att.url} alt="" onClick={() => setImageModal(att.url)}
                      style={{ width: '120px', height: '120px', objectFit: 'cover', borderRadius: '8px', cursor: 'zoom-in' }} />
                  )
                ))}
              </div>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px', opacity: 0.8 }}>
            {ticket.user_avatar ? (
              <img src={ticket.user_avatar} alt="" style={{ width: '28px', height: '28px', borderRadius: '50%', objectFit: 'cover' }} />
            ) : (
              <div style={{ width: '28px', height: '28px', borderRadius: '50%', background: darkMode ? '#374151' : '#e5e7eb', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <User size={14} />
              </div>
            )}
            <span style={{ fontWeight: 500 }}>
              {isOwner ? '我' : (ticket.user_name || '未知用户')}
            </span>
            {isAdmin && !isOwner && <span style={{ opacity: 0.6, fontSize: '12px' }}>ID: {ticket.user_id}</span>}
          </div>
        </div>

        <div style={{ marginBottom: '16px' }}>
          <h3 style={{ margin: '0 0 12px', fontSize: '16px', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <MessageSquare size={18} /> 回复 ({replies.length})
          </h3>
          {replies.length === 0 && (
            <div className="glass-surface" style={{ textAlign: 'center', padding: '30px', opacity: 0.5, fontSize: '14px', background: darkMode ? '#1e293b' : '#fff', borderRadius: '12px' }}>
              暂无回复
            </div>
          )}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            {displayedReplies.map(reply => {
              const isAdminReply = reply.is_admin
              const isMe = reply.user_id === user.id
              return (
                <div key={reply.id} className="glass-surface" style={{
                  background: darkMode ? '#1e293b' : '#fff',
                  borderRadius: '12px', padding: '16px',
                  boxShadow: darkMode ? '0 2px 8px rgba(0,0,0,0.2)' : '0 2px 8px rgba(0,0,0,0.04)',
                  borderLeft: `3px solid ${isAdminReply ? '#6366f1' : '#10b981'}`
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '10px', fontSize: '13px' }}>
                    {reply.user_avatar ? (
                      <img src={reply.user_avatar} alt="" style={{ width: '28px', height: '28px', borderRadius: '50%', objectFit: 'cover' }} />
                    ) : (
                      <div style={{
                        width: '28px', height: '28px', borderRadius: '50%',
                        background: isAdminReply ? 'rgba(99,102,241,0.2)' : 'rgba(16,185,129,0.2)',
                        display: 'flex', alignItems: 'center', justifyContent: 'center'
                      }}>
                        <User size={14} color={isAdminReply ? '#6366f1' : '#10b981'} />
                      </div>
                    )}
                    <span style={{ fontWeight: 500 }}>
                      {isAdminReply ? (reply.user_name || '管理员') : (isMe ? '我' : (reply.user_name || '用户'))}
                    </span>
                    {isAdminReply && <span style={{ padding: '1px 6px', borderRadius: '4px', fontSize: '11px', background: 'rgba(99,102,241,0.15)', color: '#6366f1' }}>官方</span>}
                    <span style={{ opacity: 0.4, fontSize: '12px', marginLeft: 'auto' }}>
                      {new Date(reply.created_at).toLocaleString('zh-CN')}
                    </span>
                  </div>
                  {renderContent(reply.content, darkMode)}
                  {reply.attachments && reply.attachments.length > 0 && (
                    <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '10px' }}>
                      {reply.attachments.map((att, i) => (
                        att.url && (
                          <img key={i} src={att.url} alt="" onClick={() => setImageModal(att.url)}
                            style={{ width: '100px', height: '100px', objectFit: 'cover', borderRadius: '8px', cursor: 'zoom-in' }} />
                        )
                      ))}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
          {replies.length > 50 && (
            <button onClick={() => setShowAll(!showAll)} style={{
              width: '100%', padding: '10px', marginTop: '12px',
              background: darkMode ? '#1e293b' : '#fff', border: 'none', borderRadius: '8px',
              cursor: 'pointer', fontSize: '13px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px'
            }}>
              {showAll ? <><ChevronUp size={14} /> 收起</> : <><ChevronDown size={14} /> 显示全部 {replies.length} 条</>}
            </button>
          )}
          <div ref={repliesEndRef} />
        </div>

        {canReply && (
          <div className="glass-surface" style={{ background: darkMode ? '#1e293b' : '#fff', borderRadius: '16px', padding: '20px', boxShadow: darkMode ? '0 2px 10px rgba(0,0,0,0.3)' : '0 2px 10px rgba(0,0,0,0.06)' }}>
            <h3 style={{ margin: '0 0 12px', fontSize: '16px' }}>
              {isAdmin ? '回复工单' : '补充信息'}
            </h3>
            <form onSubmit={handleReply}>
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
                  value={replyContent}
                  onChange={setReplyContent}
                  placeholder={isAdmin ? "请输入回复内容..." : "请输入您要补充的内容..."}
                  token={token}
                  uploadUrl="/api/tickets/upload"
                  minHeight={120}
                />
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginTop: '12px', flexWrap: 'wrap' }}>
                <label style={{ padding: '8px 14px', borderRadius: '8px', border: darkMode ? '1px solid #374151' : '1px solid #e5e7eb', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '13px' }}>
                  <FileText size={14} /> 添加图片
                  <input type="file" accept="image/*" multiple onChange={handleReplyFile} style={{ display: 'none' }} />
                </label>
                {replyFiles.length > 0 && (
                  <span style={{ fontSize: '12px', opacity: 0.6 }}>已选 {replyFiles.length} 张</span>
                )}
                {error && <span style={{ color: '#ef4444', fontSize: '12px', marginLeft: 'auto', marginRight: '10px' }}>{error}</span>}
                <button
                  type="submit"
                  disabled={sending}
                  style={{
                    marginLeft: error ? '0' : 'auto',
                    padding: '10px 24px',
                    borderRadius: '8px',
                    border: 'none',
                    background: sending ? '#94a3b8' : 'linear-gradient(135deg, #6366f1 0%, #8b5cf6 100%)',
                    color: '#fff',
                    cursor: sending ? 'not-allowed' : 'pointer',
                    fontSize: '14px',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                    fontWeight: 500
                  }}
                >
                  <Send size={15} /> {sending ? '发送中...' : '发送'}
                </button>
              </div>
            </form>
          </div>
        )}

        {ticket.status === 'closed' && (
          <div className="glass-surface" style={{ textAlign: 'center', padding: '20px', opacity: 0.5, fontSize: '14px', background: darkMode ? '#1e293b' : '#fff', borderRadius: '12px' }}>
            工单已关闭，无法继续回复
          </div>
        )}
      </div>

      {imageModal && (
        <div onClick={() => setImageModal(null)} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.85)', zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'zoom-out', padding: '20px' }}>
          <img src={imageModal} alt="" style={{ maxWidth: '90%', maxHeight: '90%', borderRadius: '8px' }} onClick={e => e.stopPropagation()} />
        </div>
      )}
    </div>
  )
}