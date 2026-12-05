import { useState, useEffect } from 'react'
import { Link, useNavigate, Navigate } from 'react-router-dom'
import { Plus, FileText, Clock, CheckCircle, MessageCircle, ArrowRight, Inbox, Filter } from 'lucide-react'
import { useAuth } from '../contexts/AuthContext.jsx'
import './Tickets.css'

function MyTickets({ darkMode }) {
  const { user, isAdmin, loading } = useAuth()
  const navigate = useNavigate()
  const [tickets, setTickets] = useState([])
  const [types, setTypes] = useState([])
  const [pageLoading, setPageLoading] = useState(true)
  const [filterStatus, setFilterStatus] = useState('all')
  const [filterType, setFilterType] = useState('all')

  useEffect(() => {
    if (loading || !user) return
    fetchTickets()
  }, [loading, user])

  const fetchTickets = () => {
    const t = localStorage.getItem('transphotos_token')
    setPageLoading(true)
    Promise.all([
      fetch('/api/tickets/my', { headers: { Authorization: `Bearer ${t}` } }).then(r => r.json()),
      fetch('/api/tickets/types', { headers: { Authorization: `Bearer ${t}` } }).then(r => r.json())
    ]).then(([tData, tyData]) => {
      if (tData.success) setTickets(tData.tickets)
      if (tyData.success) setTypes(tyData.types)
      setPageLoading(false)
    }).catch(() => setPageLoading(false))
  }

  if (loading) return <div style={{ padding: '60px', textAlign: 'center', background: darkMode ? '#0f172a' : '#f8fafc', minHeight: '100vh' }}>加载中...</div>
  if (!user) return <Navigate to="/login" />

  const filteredTickets = tickets.filter(t => {
    if (filterStatus !== 'all' && t.status !== filterStatus) return false
    if (filterType !== 'all' && t.type !== filterType) return false
    return true
  })

  const getStatusIcon = (status) => {
    switch (status) {
      case 'open': return <Clock size={16} color="#ef4444" />
      case 'replied': return <MessageCircle size={16} color="#f59e0b" />
      case 'closed': return <CheckCircle size={16} color="#10b981" />
      default: return <FileText size={16} />
    }
  }

  const formatDate = (dateStr) => {
    const d = new Date(dateStr)
    return `${d.getMonth() + 1}/${d.getDate()} ${d.getHours().toString().padStart(2, '0')}:${d.getMinutes().toString().padStart(2, '0')}`
  }

  const cardStyle = {
    borderRadius: '12px',
    padding: '16px',
    marginBottom: '12px',
    border: darkMode ? '1px solid #334155' : '1px solid #e5e7eb',
    cursor: 'pointer',
    transition: 'all 0.2s',
    ...(darkMode ? { background: '#1e293b' } : {})
  }

  const btnStyle = (active, color) => ({
    padding: '6px 14px',
    borderRadius: '20px',
    border: active ? 'none' : `1px solid ${darkMode ? '#475569' : '#e5e7eb'}`,
    background: active ? color : 'transparent',
    color: active ? '#fff' : (darkMode ? '#cbd5e1' : '#475569'),
    fontSize: '13px',
    cursor: 'pointer'
  })

  const pageTitle = '我的工单'
  const pageDesc = `共 ${filteredTickets.length} 个工单，待处理 ${filteredTickets.filter(t => t.status === 'open').length} 个`

  return (
    <div className="tickets-page" style={{ background: darkMode ? '#0f172a' : 'var(--page-bg, #f8fafc)', minHeight: '100vh', padding: '40px 20px' }}>
      <div style={{ maxWidth: '900px', margin: '0 auto' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '24px', flexWrap: 'wrap', gap: '12px' }}>
          <div>
            <h1 style={{ margin: '0 0 6px', fontSize: '28px', display: 'flex', alignItems: 'center', gap: '12px' }}>
              <Inbox size={28} color="#6366f1" /> {pageTitle}
            </h1>
            <p style={{ margin: 0, opacity: 0.7, fontSize: '14px' }}>{pageDesc}</p>
          </div>
          <div style={{ display: 'flex', gap: '10px' }}>
            {isAdmin && (
              <button
                onClick={() => navigate('/admin/tickets')}
                style={{
                  padding: '10px 16px', borderRadius: '10px', border: 'none',
                  background: darkMode ? '#334155' : '#f1f5f9', color: darkMode ? '#e2e8f0' : '#475569',
                  cursor: 'pointer', fontSize: '14px',
                  display: 'flex', alignItems: 'center', gap: '6px'
                }}
              >
                <Filter size={14} /> 管理所有工单
              </button>
            )}
            <Link to="/tickets/create" style={{
              padding: '10px 20px', borderRadius: '10px', border: 'none',
              background: 'linear-gradient(135deg, #6366f1 0%, #8b5cf6 100%)',
              color: '#fff', textDecoration: 'none', fontSize: '14px',
              display: 'flex', alignItems: 'center', gap: '6px'
            }}>
              <Plus size={16} /> 提交新工单
            </Link>
          </div>
        </div>

        {/* 筛选 */}
        <div style={{ marginBottom: '20px', display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
          <button onClick={() => setFilterStatus('all')} style={btnStyle(filterStatus === 'all', '#6366f1')}>全部</button>
          <button onClick={() => setFilterStatus('open')} style={btnStyle(filterStatus === 'open', '#ef4444')}>待处理</button>
          <button onClick={() => setFilterStatus('replied')} style={btnStyle(filterStatus === 'replied', '#f59e0b')}>已回复</button>
          <button onClick={() => setFilterStatus('closed')} style={btnStyle(filterStatus === 'closed', '#10b981')}>已完结</button>
          <div style={{ width: 1, background: darkMode ? '#334155' : '#e5e7eb', margin: '0 8px' }} />
          <select
            value={filterType}
            onChange={e => setFilterType(e.target.value)}
            style={{ padding: '6px 12px', borderRadius: '20px', border: `1px solid ${darkMode ? '#475569' : '#e5e7eb'}`, background: darkMode ? '#1e293b' : '#fff', color: darkMode ? '#fff' : '#000', fontSize: '13px' }}
          >
            <option value="all">所有类型</option>
            {types.map(t => <option key={t.key} value={t.key}>{t.icon} {t.name}</option>)}
          </select>
        </div>

        {pageLoading ? (
          <div style={{ textAlign: 'center', padding: '60px', opacity: 0.6 }}>加载中...</div>
        ) : filteredTickets.length === 0 ? (
          <div className="glass-surface" style={{ textAlign: 'center', padding: '60px', background: darkMode ? '#1e293b' : '#fff', borderRadius: '16px', border: darkMode ? '1px solid #334155' : '1px solid #e5e7eb' }}>
            <Inbox size={48} style={{ opacity: 0.3, marginBottom: '12px' }} />
            <p style={{ opacity: 0.6 }}>暂无工单记录</p>
            <Link to="/tickets/create" style={{ color: '#6366f1', textDecoration: 'none' }}>点击提交第一个工单 →</Link>
          </div>
        ) : (
          <div>
            {filteredTickets.map(t => (
              <div
                key={t.id}
                className="glass-surface"
                style={cardStyle}
                onClick={() => navigate(`/tickets/${t.id}`)}
                onMouseEnter={e => e.currentTarget.style.transform = 'translateY(-2px)'}
                onMouseLeave={e => e.currentTarget.style.transform = 'translateY(0)'}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '12px' }}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px', flexWrap: 'wrap' }}>
                      <span style={{ fontSize: '12px', fontFamily: 'monospace', padding: '2px 8px', borderRadius: '4px', background: darkMode ? '#334155' : '#f1f5f9', color: darkMode ? '#94a3b8' : '#64748b' }}>
                        {t.ticket_no}
                      </span>
                      <span style={{ fontSize: '12px', padding: '2px 8px', borderRadius: '4px', background: t.type_color + '20', color: t.type_color }}>
                        {t.type_icon} {t.type_name}
                      </span>
                      <span style={{ fontSize: '12px', padding: '2px 8px', borderRadius: '4px', background: t.status_color + '20', color: t.status_color, display: 'flex', alignItems: 'center', gap: '4px' }}>
                        {getStatusIcon(t.status)} {t.status_name}
                      </span>
                    </div>
                    <h3 style={{ margin: '0 0 6px', fontSize: '16px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{t.title}</h3>
                    <p style={{ margin: 0, fontSize: '13px', opacity: 0.7, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{t.content ? t.content.replace(/<[^>]*>/g, '') : ''}</p>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '8px', flexShrink: 0 }}>
                    <span style={{ fontSize: '12px', opacity: 0.5 }}>{formatDate(t.updated_at)}</span>
                    {t.replies && t.replies.length > 0 && (
                      <span style={{ fontSize: '12px', display: 'flex', alignItems: 'center', gap: '4px', color: '#6366f1' }}>
                        <MessageCircle size={12} /> {t.replies.length} 条回复
                      </span>
                    )}
                    <ArrowRight size={16} style={{ opacity: 0.3 }} />
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

export default MyTickets
