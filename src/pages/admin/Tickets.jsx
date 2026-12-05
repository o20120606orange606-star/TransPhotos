import { useState, useEffect } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import { FileText, Clock, CheckCircle, MessageCircle, ArrowRight, Inbox, Users, Plus, CheckSquare, Square, Trash2, X, Reply } from 'lucide-react'
import { useAuth } from '../../contexts/AuthContext.jsx'
import '../Tickets.css'

function AdminTickets({ darkMode }) {
  const navigate = useNavigate()
  const { user } = useAuth()
  const [tickets, setTickets] = useState([])
  const [types, setTypes] = useState([])
  const [stats, setStats] = useState(null)
  const [loading, setLoading] = useState(true)
  const [filterStatus, setFilterStatus] = useState('all')
  const [filterType, setFilterType] = useState('all')
  const [batchMode, setBatchMode] = useState(false)
  const [selectedIds, setSelectedIds] = useState([])
  const [batchProcessing, setBatchProcessing] = useState(false)

  const loadData = () => {
    const t = localStorage.getItem('transphotos_token')
    setLoading(true)
    Promise.all([
      fetch('/api/admin/tickets', { headers: { Authorization: `Bearer ${t}` } }).then(r => r.json()),
      fetch('/api/tickets/types', { headers: { Authorization: `Bearer ${t}` } }).then(r => r.json()),
      fetch('/api/admin/tickets/stats', { headers: { Authorization: `Bearer ${t}` } }).then(r => r.json())
    ]).then(([tData, tyData, sData]) => {
      if (tData.success) setTickets(tData.tickets)
      if (tyData.success) setTypes(tyData.types)
      if (sData.success) setStats(sData.stats)
      setLoading(false)
    }).catch(() => setLoading(false))
  }

  useEffect(() => { loadData() }, [])

  const toggleSelect = (id, e) => {
    if (e) e.stopPropagation()
    setSelectedIds(prev => {
      if (prev.includes(id)) return prev.filter(i => i !== id)
      return [...prev, id]
    })
  }

  const toggleSelectAll = () => {
    if (selectedIds.length === filteredTickets.length) {
      setSelectedIds([])
    } else {
      setSelectedIds(filteredTickets.map(t => t.id))
    }
  }

  const exitBatchMode = () => {
    setBatchMode(false)
    setSelectedIds([])
  }

  const handleBatchStatus = async (status) => {
    if (selectedIds.length === 0) return
    const statusText = { open: '重新打开', replied: '标记已回复', closed: '完结' }
    if (!confirm(`确定要将选中的 ${selectedIds.length} 个工单${statusText[status]}吗？`)) return
    setBatchProcessing(true)
    try {
      const token = localStorage.getItem('transphotos_token')
      const res = await fetch('/api/admin/tickets/batch/status', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids: selectedIds, status })
      })
      const d = await res.json()
      if (d.success) {
        alert(d.message)
        exitBatchMode()
        loadData()
      } else {
        alert(d.error || '操作失败')
      }
    } catch (e) {
      alert('网络错误')
    } finally {
      setBatchProcessing(false)
    }
  }

  const handleBatchDelete = async () => {
    if (selectedIds.length === 0) return
    if (!confirm(`确定要删除选中的 ${selectedIds.length} 个工单吗？此操作不可恢复！`)) return
    setBatchProcessing(true)
    try {
      const token = localStorage.getItem('transphotos_token')
      const res = await fetch('/api/admin/tickets/batch/delete', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids: selectedIds })
      })
      const d = await res.json()
      if (d.success) {
        alert(d.message)
        exitBatchMode()
        loadData()
      } else {
        alert(d.error || '删除失败')
      }
    } catch (e) {
      alert('网络错误')
    } finally {
      setBatchProcessing(false)
    }
  }

  const filteredTickets = tickets.filter(t => {
    if (filterStatus !== 'all' && t.status !== filterStatus) return false
    if (filterType !== 'all' && t.type !== filterType) return false
    return true
  })

  const allSelected = filteredTickets.length > 0 && selectedIds.length === filteredTickets.length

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
    background: darkMode ? '#1e293b' : '#fff',
    borderRadius: '12px',
    padding: '16px',
    marginBottom: '12px',
    border: darkMode ? '1px solid #334155' : '1px solid #e5e7eb',
    cursor: 'pointer',
    transition: 'all 0.2s'
  }

  const cardSelectedStyle = {
    ...cardStyle,
    border: `2px solid #6366f1`,
    background: darkMode ? 'rgba(99,102,241,0.08)' : 'rgba(99,102,241,0.04)'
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

  const actionBtnStyle = (color, disabled) => ({
    padding: '8px 14px',
    borderRadius: '8px',
    border: 'none',
    background: disabled ? (darkMode ? '#334155' : '#e5e7eb') : color,
    color: '#fff',
    cursor: disabled ? 'not-allowed' : 'pointer',
    fontSize: '13px',
    display: 'flex',
    alignItems: 'center',
    gap: '6px',
    opacity: disabled ? 0.5 : 1
  })

  const statCardStyle = {
    background: darkMode ? '#1e293b' : '#fff',
    borderRadius: '12px',
    padding: '20px',
    flex: '1',
    minWidth: '140px',
    border: darkMode ? '1px solid #334155' : '1px solid #e5e7eb'
  }

  return (
    <div className="admin-page" style={{ background: darkMode ? '#0f172a' : '#f8fafc', minHeight: '100vh', padding: '20px' }}>
      <div style={{ maxWidth: '1200px', margin: '0 auto' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '24px', flexWrap: 'wrap', gap: '12px' }}>
          <div>
            <h1 style={{ margin: '0 0 6px', fontSize: '28px', display: 'flex', alignItems: 'center', gap: '12px' }}>
              <FileText size={28} color="#6366f1" /> 工单管理
            </h1>
            <p style={{ margin: 0, opacity: 0.7, fontSize: '14px' }}>管理所有用户提交的工单</p>
          </div>
          <div style={{ display: 'flex', gap: '10px' }}>
            {batchMode ? (
              <button
                onClick={exitBatchMode}
                disabled={batchProcessing}
                style={{
                  padding: '10px 16px', borderRadius: '10px', border: `1px solid ${darkMode ? '#475569' : '#e5e7eb'}`,
                  background: darkMode ? '#1e293b' : '#fff', color: darkMode ? '#cbd5e1' : '#475569',
                  cursor: batchProcessing ? 'not-allowed' : 'pointer', fontSize: '14px',
                  display: 'flex', alignItems: 'center', gap: '6px'
                }}
              >
                <X size={16} /> 退出批量管理
              </button>
            ) : (
              <button
                onClick={() => setBatchMode(true)}
                style={{
                  padding: '10px 16px', borderRadius: '10px', border: 'none',
                  background: darkMode ? '#334155' : '#f1f5f9', color: darkMode ? '#e2e8f0' : '#475569',
                  cursor: 'pointer', fontSize: '14px',
                  display: 'flex', alignItems: 'center', gap: '6px'
                }}
              >
                <CheckSquare size={16} /> 批量管理
              </button>
            )}
            <Link to="/tickets/create" style={{
              padding: '10px 20px', borderRadius: '10px', border: 'none',
              background: 'linear-gradient(135deg, #6366f1 0%, #8b5cf6 100%)',
              color: '#fff', textDecoration: 'none', fontSize: '14px',
              display: 'flex', alignItems: 'center', gap: '6px'
            }}>
              <Plus size={16} /> 提交工单
            </Link>
          </div>
        </div>

        {/* 统计卡片 */}
        {stats && !batchMode && (
          <div style={{ display: 'flex', gap: '12px', marginBottom: '24px', flexWrap: 'wrap' }}>
            <div className="glass-surface" style={statCardStyle}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px' }}>
                <Inbox size={18} style={{ opacity: 0.6 }} />
                <span style={{ fontSize: '13px', opacity: 0.7 }}>总工单</span>
              </div>
              <div style={{ fontSize: '28px', fontWeight: 700 }}>{stats.total}</div>
            </div>
            <div className="glass-surface" style={{ ...statCardStyle, borderLeft: '4px solid #ef4444' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px' }}>
                <Clock size={18} color="#ef4444" />
                <span style={{ fontSize: '13px', opacity: 0.7 }}>待处理</span>
              </div>
              <div style={{ fontSize: '28px', fontWeight: 700, color: '#ef4444' }}>{stats.open}</div>
            </div>
            <div className="glass-surface" style={{ ...statCardStyle, borderLeft: '4px solid #f59e0b' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px' }}>
                <MessageCircle size={18} color="#f59e0b" />
                <span style={{ fontSize: '13px', opacity: 0.7 }}>已回复</span>
              </div>
              <div style={{ fontSize: '28px', fontWeight: 700, color: '#f59e0b' }}>{stats.replied}</div>
            </div>
            <div className="glass-surface" style={{ ...statCardStyle, borderLeft: '4px solid #10b981' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px' }}>
                <CheckCircle size={18} color="#10b981" />
                <span style={{ fontSize: '13px', opacity: 0.7 }}>已完结</span>
              </div>
              <div style={{ fontSize: '28px', fontWeight: 700, color: '#10b981' }}>{stats.closed}</div>
            </div>
          </div>
        )}

        {/* 筛选和批量操作栏 */}
        <div style={{ marginBottom: '20px', display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
          {batchMode && (
            <div
              onClick={toggleSelectAll}
              style={{
                display: 'flex', alignItems: 'center', gap: '6px', padding: '6px 10px',
                borderRadius: '8px', cursor: batchProcessing ? 'not-allowed' : 'pointer', fontSize: '13px',
                color: allSelected ? '#6366f1' : (darkMode ? '#94a3b8' : '#64748b'),
                userSelect: 'none'
              }}
            >
              {allSelected ? <CheckSquare size={16} /> : <Square size={16} />}
              全选
            </div>
          )}
          <button onClick={() => setFilterStatus('all')} style={btnStyle(filterStatus === 'all', '#6366f1')}>全部 ({stats?.total || 0})</button>
          <button onClick={() => setFilterStatus('open')} style={btnStyle(filterStatus === 'open', '#ef4444')}>待处理</button>
          <button onClick={() => setFilterStatus('replied')} style={btnStyle(filterStatus === 'replied', '#f59e0b')}>已回复</button>
          <button onClick={() => setFilterStatus('closed')} style={btnStyle(filterStatus === 'closed', '#10b981')}>已完结</button>
          <div style={{ width: 1, height: '28px', background: darkMode ? '#334155' : '#e5e7eb', margin: '0 8px' }} />
          <select
            value={filterType}
            onChange={e => setFilterType(e.target.value)}
            style={{ padding: '6px 12px', borderRadius: '20px', border: `1px solid ${darkMode ? '#475569' : '#e5e7eb'}`, background: darkMode ? '#1e293b' : '#fff', color: darkMode ? '#fff' : '#000', fontSize: '13px' }}
          >
            <option value="all">所有类型</option>
            {types.map(t => <option key={t.key} value={t.key}>{t.icon} {t.name}</option>)}
          </select>
          <div style={{ flex: 1 }} />
          {batchMode && selectedIds.length > 0 && (
            <div style={{ display: 'flex', gap: '8px', alignItems: 'center', padding: '6px 12px', borderRadius: '10px', background: darkMode ? 'rgba(99,102,241,0.1)' : 'rgba(99,102,241,0.06)' }}>
              <span style={{ fontSize: '13px', color: '#6366f1', fontWeight: 500 }}>已选 {selectedIds.length} 个</span>
              <button
                onClick={() => handleBatchStatus('replied')}
                disabled={batchProcessing}
                style={actionBtnStyle('#f59e0b', batchProcessing)}
              >
                <Reply size={14} /> 标记已回复
              </button>
              <button
                onClick={() => handleBatchStatus('closed')}
                disabled={batchProcessing}
                style={actionBtnStyle('#10b981', batchProcessing)}
              >
                <CheckCircle size={14} /> 批量完结
              </button>
              <button
                onClick={handleBatchDelete}
                disabled={batchProcessing}
                style={actionBtnStyle('#ef4444', batchProcessing)}
              >
                <Trash2 size={14} /> 批量删除
              </button>
            </div>
          )}
        </div>

        {loading ? (
          <div style={{ textAlign: 'center', padding: '60px', opacity: 0.6 }}>加载中...</div>
        ) : filteredTickets.length === 0 ? (
          <div className="glass-surface" style={{ textAlign: 'center', padding: '60px', background: darkMode ? '#1e293b' : '#fff', borderRadius: '16px', border: darkMode ? '1px solid #334155' : '1px solid #e5e7eb' }}>
            <Inbox size={48} style={{ opacity: 0.3, marginBottom: '12px' }} />
            <p style={{ opacity: 0.6 }}>暂无工单</p>
          </div>
        ) : (
          <div>
            {filteredTickets.map(t => {
              const isSelected = selectedIds.includes(t.id)
              const isMyTicket = t.user_id === user?.id
              return (
                <div
                  key={t.id}
                  className="glass-surface"
                  style={isSelected ? cardSelectedStyle : cardStyle}
                  onClick={(e) => {
                    if (batchMode) return
                    navigate(`/tickets/${t.id}`)
                  }}
                  onMouseEnter={e => { if (!batchMode && !isSelected) e.currentTarget.style.transform = 'translateY(-2px)' }}
                  onMouseLeave={e => { if (!batchMode && !isSelected) e.currentTarget.style.transform = 'translateY(0)' }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '12px' }}>
                    {batchMode && (
                      <div
                        onClick={(e) => toggleSelect(t.id, e)}
                        style={{
                          paddingTop: '2px', cursor: batchProcessing ? 'not-allowed' : 'pointer', flexShrink: 0,
                          color: isSelected ? '#6366f1' : (darkMode ? '#64748b' : '#94a3b8')
                        }}
                      >
                        {isSelected ? <CheckSquare size={20} /> : <Square size={20} />}
                      </div>
                    )}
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
                        <span style={{ fontSize: '12px', display: 'flex', alignItems: 'center', gap: '4px', opacity: 0.7 }}>
                          <Users size={12} /> {isMyTicket ? '我' : (t.user_nickname || t.user_name || '用户')}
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
                      {!batchMode && <ArrowRight size={16} style={{ opacity: 0.3 }} />}
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}

export default AdminTickets
