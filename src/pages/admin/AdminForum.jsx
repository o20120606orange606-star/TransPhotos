import { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, Check, X, Pin, Star, Trash2, Eye, MessageSquare, Clock, AlertCircle, CheckSquare, Square } from 'lucide-react'
import { Plane, Heart, Shield, Moon, Sun, Car, Train, Ship, Bike, Truck, Tag, Bus } from 'lucide-react'

const iconMap = {
  plane: Plane, car: Car, train: Train, ship: Ship, bike: Bike, truck: Truck,
  sun: Sun, moon: Moon, tag: Tag, bus: Bus, heart: Heart, star: Star, shield: Shield
}

function getCatIcon(iconName, size = 12) {
  const IconComp = iconMap[iconName] || Tag
  return <IconComp size={size} style={{ display: 'inline', verticalAlign: -1 }} />
}

function excerptFromHtml(html, maxLen = 80) {
  if (!html) return ''
  if (!/<[a-z][\s\S]*>/i.test(html)) return html.substring(0, maxLen)
  const tmp = document.createElement('div')
  tmp.innerHTML = html
  const text = (tmp.textContent || tmp.innerText || '').replace(/\s+/g, ' ').trim()
  return text.length > maxLen ? text.substring(0, maxLen) + '...' : text
}

function getInitial(name) {
  return name ? name.charAt(0).toUpperCase() : 'U'
}

export default function AdminForum({ darkMode }) {
  const [tab, setTab] = useState('pending')
  const [posts, setPosts] = useState([])
  const [loading, setLoading] = useState(true)
  const [categories, setCategories] = useState([])
  const [batchMode, setBatchMode] = useState(false)
  const [selectedIds, setSelectedIds] = useState([])
  const [batchProcessing, setBatchProcessing] = useState(false)
  const token = localStorage.getItem('transphotos_token')

  const fetchPosts = () => {
    setLoading(true)
    let url = '/api/admin/forum/posts?status=all'
    if (tab === 'pending') url = '/api/admin/forum/pending'
    else url = `/api/admin/forum/posts?status=${tab}`
    fetch(url, { headers: { Authorization: `Bearer ${token}` } })
      .then(r => r.json())
      .then(d => {
        if (d.success) setPosts(d.posts || [])
        setLoading(false)
      })
      .catch(() => setLoading(false))
  }

  useEffect(() => {
    fetch('/api/forum/categories').then(r => r.json()).then(d => {
      if (d.success) setCategories(d.categories)
    })
  }, [])

  useEffect(() => { fetchPosts() }, [tab])

  const reviewPost = async (id, action, reason = '') => {
    await fetch(`/api/admin/forum/posts/${id}/review`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, reason })
    })
    fetchPosts()
  }

  const togglePin = async (post) => {
    await fetch(`/api/admin/forum/posts/${post.id}/pin`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ is_pinned: !post.is_pinned })
    })
    fetchPosts()
  }

  const toggleEssence = async (post) => {
    await fetch(`/api/admin/forum/posts/${post.id}/pin`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ is_essence: !post.is_essence })
    })
    fetchPosts()
  }

  const deletePost = async (id) => {
    if (!confirm('确定删除此帖子？')) return
    await fetch(`/api/forum/posts/${id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` }
    })
    fetchPosts()
  }

  const toggleSelect = (id, e) => {
    if (e) e.stopPropagation()
    setSelectedIds(prev => {
      if (prev.includes(id)) return prev.filter(i => i !== id)
      return [...prev, id]
    })
  }

  const toggleSelectAll = () => {
    if (selectedIds.length === posts.length) {
      setSelectedIds([])
    } else {
      setSelectedIds(posts.map(p => p.id))
    }
  }

  const exitBatchMode = () => {
    setBatchMode(false)
    setSelectedIds([])
  }

  const handleBatchReview = async (action) => {
    if (selectedIds.length === 0) return
    let reason = ''
    if (action === 'reject') {
      reason = prompt('请输入拒绝原因（可选）：') || ''
    }
    const actionText = action === 'approve' ? '通过' : '拒绝'
    if (!confirm(`确定要${actionText}选中的 ${selectedIds.length} 个帖子吗？`)) return
    setBatchProcessing(true)
    try {
      const res = await fetch('/api/admin/forum/batch/review', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids: selectedIds, action, reason })
      })
      const d = await res.json()
      if (d.success) {
        alert(d.message)
        exitBatchMode()
        fetchPosts()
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
    if (!confirm(`确定要删除选中的 ${selectedIds.length} 个帖子吗？此操作不可恢复！`)) return
    setBatchProcessing(true)
    try {
      const res = await fetch('/api/admin/forum/batch/delete', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids: selectedIds })
      })
      const d = await res.json()
      if (d.success) {
        alert(d.message)
        exitBatchMode()
        fetchPosts()
      } else {
        alert(d.error || '删除失败')
      }
    } catch (e) {
      alert('网络错误')
    } finally {
      setBatchProcessing(false)
    }
  }

  const handleBatchPin = async (type) => {
    if (selectedIds.length === 0) return
    const isPinned = type === 'pin'
    const actionText = isPinned ? '置顶' : '取消置顶'
    if (!confirm(`确定要${actionText}选中的 ${selectedIds.length} 个帖子吗？`)) return
    setBatchProcessing(true)
    try {
      const res = await fetch('/api/admin/forum/batch/pin', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids: selectedIds, is_pinned: isPinned })
      })
      const d = await res.json()
      if (d.success) {
        alert(d.message)
        exitBatchMode()
        fetchPosts()
      } else {
        alert(d.error || '操作失败')
      }
    } catch (e) {
      alert('网络错误')
    } finally {
      setBatchProcessing(false)
    }
  }

  const handleBatchEssence = async (type) => {
    if (selectedIds.length === 0) return
    const isEssence = type === 'essence'
    const actionText = isEssence ? '加精' : '取消精华'
    if (!confirm(`确定要${actionText}选中的 ${selectedIds.length} 个帖子吗？`)) return
    setBatchProcessing(true)
    try {
      const res = await fetch('/api/admin/forum/batch/pin', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids: selectedIds, is_essence: isEssence })
      })
      const d = await res.json()
      if (d.success) {
        alert(d.message)
        exitBatchMode()
        fetchPosts()
      } else {
        alert(d.error || '操作失败')
      }
    } catch (e) {
      alert('网络错误')
    } finally {
      setBatchProcessing(false)
    }
  }

  const tabs = [
    { key: 'pending', label: '待审核', icon: <AlertCircle size={16} /> },
    { key: 'approved', label: '已通过', icon: <Check size={16} /> },
    { key: 'rejected', label: '已拒绝', icon: <X size={16} /> },
    { key: 'all', label: '全部', icon: <Eye size={16} /> }
  ]

  return (
    <div style={{ padding: '24px 20px', maxWidth: '1100px', margin: '0 auto', background: darkMode ? '#0f172a' : 'var(--page-bg, #f8fafc)', minHeight: '100vh' }}>
      <Link to="/admin" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: '#6366f1', textDecoration: 'none', fontSize: 14, marginBottom: 20 }}>
        <ArrowLeft size={16} /> 返回管理中心
      </Link>

      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 24, justifyContent: 'space-between', flexWrap: 'wrap' }}>
        <h1 style={{ margin: 0, fontSize: 26 }}>🌐 论坛管理</h1>
        <div>
          {batchMode ? (
            <button
              onClick={exitBatchMode}
              disabled={batchProcessing}
              style={{
                padding: '8px 16px', borderRadius: '8px',
                border: `1px solid ${darkMode ? '#475569' : '#e5e7eb'}`,
                background: darkMode ? '#1e293b' : '#fff',
                color: darkMode ? '#cbd5e1' : '#475569',
                cursor: batchProcessing ? 'not-allowed' : 'pointer', fontSize: '13px',
                display: 'flex', alignItems: 'center', gap: '6px'
              }}
            >
              <X size={16} /> 退出批量管理
            </button>
          ) : (
            <button
              onClick={() => setBatchMode(true)}
              style={{
                padding: '8px 16px', borderRadius: '8px', border: 'none',
                background: darkMode ? '#334155' : '#f1f5f9',
                color: darkMode ? '#e2e8f0' : '#475569',
                cursor: 'pointer', fontSize: '13px',
                display: 'flex', alignItems: 'center', gap: '6px'
              }}
            >
              <CheckSquare size={16} /> 批量管理
            </button>
          )}
        </div>
      </div>

      <div style={{ display: 'flex', gap: 6, marginBottom: 20, borderBottom: darkMode ? '1px solid #334155' : '1px solid #e5e7eb', paddingBottom: 0 }}>
        {tabs.map(t => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            style={{
              padding: '10px 20px',
              background: 'transparent',
              border: 'none',
              borderBottom: tab === t.key ? '2px solid #6366f1' : '2px solid transparent',
              color: tab === t.key ? '#6366f1' : (darkMode ? '#94a3b8' : '#64748b'),
              cursor: 'pointer',
              fontSize: 14,
              fontWeight: tab === t.key ? 500 : 400,
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              marginBottom: -1
            }}
          >
            {t.icon} {t.label}
          </button>
        ))}
      </div>

      {batchMode && (
        <div style={{
          display: 'flex', alignItems: 'center', gap: '10px',
          padding: '12px 16px', marginBottom: '16px',
          borderRadius: '12px',
          background: darkMode ? 'rgba(99,102,241,0.1)' : 'rgba(99,102,241,0.06)',
          flexWrap: 'wrap'
        }}>
          <div
            onClick={toggleSelectAll}
            style={{
              display: 'flex', alignItems: 'center', gap: '6px',
              cursor: batchProcessing ? 'not-allowed' : 'pointer',
              fontSize: '13px', userSelect: 'none',
              color: selectedIds.length === posts.length && posts.length > 0 ? '#6366f1' : (darkMode ? '#94a3b8' : '#64748b')
            }}
          >
            {selectedIds.length === posts.length && posts.length > 0 ? <CheckSquare size={18} /> : <Square size={18} />}
            全选 ({selectedIds.length}/{posts.length})
          </div>
          <div style={{ flex: 1 }} />
          {selectedIds.length > 0 && (
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              {tab === 'pending' && (
                <>
                  <button
                    onClick={() => handleBatchReview('approve')}
                    disabled={batchProcessing}
                    style={{
                      padding: '6px 14px', borderRadius: '6px', border: 'none',
                      background: batchProcessing ? (darkMode ? '#334155' : '#e5e7eb') : '#10b981',
                      color: '#fff', cursor: batchProcessing ? 'not-allowed' : 'pointer',
                      fontSize: '13px', display: 'flex', alignItems: 'center', gap: '4px'
                    }}
                  >
                    <Check size={14} /> 批量通过
                  </button>
                  <button
                    onClick={() => handleBatchReview('reject')}
                    disabled={batchProcessing}
                    style={{
                      padding: '6px 14px', borderRadius: '6px', border: 'none',
                      background: batchProcessing ? (darkMode ? '#334155' : '#e5e7eb') : '#ef4444',
                      color: '#fff', cursor: batchProcessing ? 'not-allowed' : 'pointer',
                      fontSize: '13px', display: 'flex', alignItems: 'center', gap: '4px'
                    }}
                  >
                    <X size={14} /> 批量拒绝
                  </button>
                </>
              )}
              <button
                onClick={() => handleBatchPin('pin')}
                disabled={batchProcessing}
                style={{
                  padding: '6px 14px', borderRadius: '6px', border: 'none',
                  background: batchProcessing ? (darkMode ? '#334155' : '#e5e7eb') : '#f59e0b',
                  color: '#fff', cursor: batchProcessing ? 'not-allowed' : 'pointer',
                  fontSize: '13px', display: 'flex', alignItems: 'center', gap: '4px'
                }}
              >
                <Pin size={14} /> 批量置顶
              </button>
              <button
                onClick={() => handleBatchEssence('essence')}
                disabled={batchProcessing}
                style={{
                  padding: '6px 14px', borderRadius: '6px', border: 'none',
                  background: batchProcessing ? (darkMode ? '#334155' : '#e5e7eb') : '#8b5cf6',
                  color: '#fff', cursor: batchProcessing ? 'not-allowed' : 'pointer',
                  fontSize: '13px', display: 'flex', alignItems: 'center', gap: '4px'
                }}
              >
                <Star size={14} /> 批量加精
              </button>
              <button
                onClick={handleBatchDelete}
                disabled={batchProcessing}
                style={{
                  padding: '6px 14px', borderRadius: '6px', border: 'none',
                  background: batchProcessing ? (darkMode ? '#334155' : '#e5e7eb') : '#ef4444',
                  color: '#fff', cursor: batchProcessing ? 'not-allowed' : 'pointer',
                  fontSize: '13px', display: 'flex', alignItems: 'center', gap: '4px'
                }}
              >
                <Trash2 size={14} /> 批量删除
              </button>
            </div>
          )}
        </div>
      )}

      {loading ? (
        <div style={{ textAlign: 'center', padding: 60, opacity: 0.5 }}>加载中...</div>
      ) : posts.length === 0 ? (
        <div className="glass-surface" style={{ textAlign: 'center', padding: 60, opacity: 0.6, background: darkMode ? '#1e293b' : '#fff', borderRadius: 12 }}>
          {tab === 'pending' ? '暂无待审核帖子' : '暂无帖子'}
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {posts.map(post => {
            const cat = categories.find(c => c.id === post.category_id)
            const isSelected = selectedIds.includes(post.id)
            return (
              <div key={post.id} className="glass-surface" style={{
                background: darkMode ? '#1e293b' : '#fff',
                borderRadius: 12, padding: 18,
                borderLeft: post.status === 'pending' ? '3px solid #f59e0b' : (post.status === 'rejected' ? '3px solid #ef4444' : '3px solid transparent'),
                border: isSelected ? `2px solid #6366f1` : (darkMode ? '1px solid #334155' : '1px solid transparent'),
                boxShadow: '0 2px 8px rgba(0,0,0,0.05)',
                position: 'relative'
              }}>
                <div style={{ display: 'flex', gap: 14, alignItems: 'flex-start' }}>
                  {batchMode && (
                    <div
                      onClick={(e) => toggleSelect(post.id, e)}
                      style={{
                        paddingTop: '4px', cursor: batchProcessing ? 'not-allowed' : 'pointer', flexShrink: 0,
                        color: isSelected ? '#6366f1' : (darkMode ? '#64748b' : '#94a3b8')
                      }}
                    >
                      {isSelected ? <CheckSquare size={20} /> : <Square size={20} />}
                    </div>
                  )}
                  <div style={{
                    width: 40, height: 40, borderRadius: '50%', flexShrink: 0,
                    background: post.author_avatar ? `url(${post.author_avatar}) center/cover` : 'linear-gradient(135deg,#6366f1,#8b5cf6)',
                    display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', fontWeight: 'bold'
                  }}>
                    {!post.author_avatar && getInitial(post.author_name)}
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6, flexWrap: 'wrap' }}>
                      {post.is_pinned && <span style={{ padding: '2px 8px', borderRadius: 4, fontSize: 11, background: 'rgba(239,68,68,0.15)', color: '#ef4444' }}>📌 置顶</span>}
                      {post.is_essence && <span style={{ padding: '2px 8px', borderRadius: 4, fontSize: 11, background: 'rgba(245,158,11,0.15)', color: '#f59e0b' }}>⭐ 精华</span>}
                      <span style={{ padding: '2px 10px', borderRadius: 12, fontSize: 11, background: (cat?.color || post.category_color || '#6366f1') + '20', color: cat?.color || post.category_color || '#6366f1', display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                        {getCatIcon(cat?.icon || post.category_icon)} {post.category_name}
                      </span>
                      <span style={{ fontSize: 12, opacity: 0.5, display: 'flex', alignItems: 'center', gap: 4 }}>
                        <Clock size={12} /> {new Date(post.created_at).toLocaleString('zh-CN')}
                      </span>
                      <span style={{ fontSize: 12, opacity: 0.5, marginLeft: 'auto' }}>
                        <Eye size={12} style={{ display: 'inline', verticalAlign: -1 }} /> {post.views || 0}
                        {' '}<MessageSquare size={12} style={{ display: 'inline', verticalAlign: -1 }} /> {post.comment_count}
                      </span>
                    </div>
                    <Link to={`/forum/${post.id}`} target="_blank" style={{ textDecoration: 'none', color: 'inherit' }}>
                      <h3 style={{ margin: '0 0 6px', fontSize: 16, fontWeight: 600 }}>{post.title}</h3>
                    </Link>
                    <p style={{ margin: 0, fontSize: 13, opacity: 0.6, lineHeight: 1.6, marginBottom: 12 }}>
                      {excerptFromHtml(post.content)}
                    </p>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <span style={{ fontSize: 13, opacity: 0.7 }}>作者: {post.author_name}</span>
                      {post.status === 'rejected' && post.reject_reason && (
                        <span style={{ fontSize: 12, color: '#ef4444' }}>拒绝原因: {post.reject_reason}</span>
                      )}
                      <div style={{ marginLeft: 'auto', display: 'flex', gap: 6 }}>
                        {post.status === 'pending' && (
                          <>
                            <button onClick={() => reviewPost(post.id, 'approve')} style={{
                              padding: '6px 14px', borderRadius: 6, border: 'none', background: '#10b981', color: '#fff',
                              cursor: 'pointer', fontSize: 12, display: 'flex', alignItems: 'center', gap: 4
                            }}>
                              <Check size={14} /> 通过
                            </button>
                            <button onClick={() => {
                              const reason = prompt('请输入拒绝原因（可选）：')
                              if (reason !== null) reviewPost(post.id, 'reject', reason)
                            }} style={{
                              padding: '6px 14px', borderRadius: 6, border: 'none', background: '#ef4444', color: '#fff',
                              cursor: 'pointer', fontSize: 12, display: 'flex', alignItems: 'center', gap: 4
                            }}>
                              <X size={14} /> 拒绝
                            </button>
                          </>
                        )}
                        <button onClick={() => togglePin(post)} title={post.is_pinned ? '取消置顶' : '置顶'} style={{
                          padding: '6px 10px', borderRadius: 6, border: 'none',
                          background: post.is_pinned ? '#f59e0b' : (darkMode ? '#334155' : '#f1f5f9'),
                          color: post.is_pinned ? '#fff' : 'inherit', cursor: 'pointer', fontSize: 12, display: 'flex', alignItems: 'center', gap: 4
                        }}>
                          <Pin size={14} />
                        </button>
                        <button onClick={() => toggleEssence(post)} title={post.is_essence ? '取消精华' : '加精'} style={{
                          padding: '6px 10px', borderRadius: 6, border: 'none',
                          background: post.is_essence ? '#8b5cf6' : (darkMode ? '#334155' : '#f1f5f9'),
                          color: post.is_essence ? '#fff' : 'inherit', cursor: 'pointer', fontSize: 12, display: 'flex', alignItems: 'center', gap: 4
                        }}>
                          <Star size={14} />
                        </button>
                        <button onClick={() => deletePost(post.id)} title="删除" style={{
                          padding: '6px 10px', borderRadius: 6, border: 'none',
                          background: darkMode ? '#334155' : '#f1f5f9', color: '#ef4444', cursor: 'pointer', fontSize: 12
                        }}>
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
