import { useState, useEffect } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import { ArrowLeft, Clock, Layers, Camera, Shuffle } from 'lucide-react'
import { useAuth } from '../../contexts/AuthContext.jsx'

function ReviewChannels({ darkMode }) {
  const navigate = useNavigate()
  const { user } = useAuth()
  const token = localStorage.getItem('transphotos_token')
  const [categories, setCategories] = useState([])
  const [loading, setLoading] = useState(true)
  const [canReviewRandom, setCanReviewRandom] = useState(false)

  useEffect(() => {
    fetch('/api/review/categories', {
      headers: { Authorization: `Bearer ${token}` }
    })
      .then(res => res.json())
      .then(data => {
        if (data.success) {
          setCategories(data.categories || [])
          setCanReviewRandom(data.can_review_random || false)
        }
        setLoading(false)
      })
      .catch(() => setLoading(false))
  }, [token])

  const cardBg = darkMode ? '#1e293b' : '#fff'
  const cardBorder = darkMode ? '#334155' : '#e5e7eb'
  const textColor = darkMode ? '#f1f5f9' : '#1e293b'
  const subTextColor = darkMode ? '#94a3b8' : '#64748b'

  if (loading) {
    return (
      <div style={{ padding: '40px', textAlign: 'center' }}>
        <div className="spinner"></div>
        <p style={{ marginTop: '16px', color: subTextColor }}>加载中...</p>
      </div>
    )
  }

  return (
    <div style={{ padding: '24px', maxWidth: '1200px', margin: '0 auto' }}>
      <div style={{ marginBottom: '24px' }}>
        <button
          onClick={() => navigate('/admin')}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '8px',
            padding: '8px 16px',
            borderRadius: '8px',
            border: `1px solid ${cardBorder}`,
            background: cardBg,
            color: textColor,
            cursor: 'pointer',
            marginBottom: '16px'
          }}
        >
          <ArrowLeft size={18} />
          返回后台
        </button>
        <h1 style={{ fontSize: '28px', fontWeight: '700', margin: '0 0 8px' }}>
          审核中心
        </h1>
        <p style={{ color: subTextColor, margin: 0 }}>
          选择一个分类通道开始审核
          {canReviewRandom && (
            <span style={{ 
              marginLeft: '12px', 
              padding: '4px 10px', 
              borderRadius: '12px', 
              background: 'linear-gradient(135deg, #667eea, #764ba2)',
              color: '#fff',
              fontSize: '12px',
              fontWeight: '600'
            }}>
              <Shuffle size={12} style={{ display: 'inline', verticalAlign: 'middle', marginRight: '3px' }} />
              自由审核权限
            </span>
          )}
        </p>
      </div>

      {categories.length === 0 ? (
        <div className="glass-surface" style={{
          padding: '60px 20px',
          textAlign: 'center',
          background: cardBg,
          borderRadius: '16px',
          border: `1px solid ${cardBorder}`
        }}>
          <Camera size={48} style={{ opacity: 0.3, marginBottom: '16px' }} />
          <p style={{ color: subTextColor, fontSize: '16px' }}>暂无可审核的分类</p>
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: '20px' }}>
          {categories.map(cat => (
            <div
              key={cat.id}
              className="glass-surface"
              onClick={() => navigate(`/admin/review/channel/${cat.id}`)}
              style={{
                background: cardBg,
                borderRadius: '16px',
                padding: '24px',
                border: `1px solid ${cardBorder}`,
                cursor: 'pointer',
                transition: 'all 0.2s',
                position: 'relative',
                overflow: 'hidden'
              }}
              onMouseEnter={e => {
                e.currentTarget.style.transform = 'translateY(-4px)'
                e.currentTarget.style.boxShadow = '0 12px 24px rgba(0,0,0,0.1)'
              }}
              onMouseLeave={e => {
                e.currentTarget.style.transform = 'translateY(0)'
                e.currentTarget.style.boxShadow = 'none'
              }}
            >
              <div style={{
                width: '48px',
                height: '48px',
                borderRadius: '12px',
                background: `linear-gradient(135deg, ${cat.color || '#667eea'}, ${cat.color || '#764ba2'}40)`,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                marginBottom: '16px'
              }}>
                <Layers size={24} style={{ color: '#fff' }} />
              </div>
              
              <h3 style={{ fontSize: '18px', fontWeight: '600', margin: '0 0 8px' }}>
                {cat.name}
              </h3>
              
              <p style={{ color: subTextColor, fontSize: '13px', margin: '0 0 16px', minHeight: '36px' }}>
                {cat.description || '审核该分类下的待发布照片'}
              </p>

              <div style={{ display: 'flex', gap: '12px', marginBottom: '16px' }}>
                <div style={{
                  flex: 1,
                  padding: '10px 12px',
                  borderRadius: '8px',
                  background: darkMode ? 'rgba(100, 116, 139, 0.1)' : 'rgba(100, 116, 139, 0.05)',
                  textAlign: 'center'
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '4px', color: subTextColor, fontSize: '12px', marginBottom: '2px' }}>
                    <Clock size={14} />
                    待审核
                  </div>
                  <div style={{ fontSize: '20px', fontWeight: '700' }}>
                    {cat.normal_count || 0}
                  </div>
                </div>
              </div>

              <div style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                paddingTop: '16px',
                borderTop: `1px solid ${cardBorder}`
              }}>
                <span style={{ fontSize: '13px', color: subTextColor }}>
                  共 {cat.pending_count || 0} 张待审核
                </span>
                <span style={{ fontSize: '13px', color: '#667eea', fontWeight: '600' }}>
                  开始审核 →
                </span>
              </div>
            </div>
          ))}
        </div>
      )}

      {canReviewRandom && (
        <div style={{ marginTop: '32px' }}>
          <h2 style={{ fontSize: '20px', marginBottom: '16px' }}>
            <Shuffle size={20} style={{ display: 'inline', verticalAlign: 'middle', marginRight: '8px' }} />
            自由审核
          </h2>
          <Link
            to="/admin/photos/review/random"
            style={{
              display: 'inline-block',
              padding: '12px 24px',
              borderRadius: '12px',
              background: 'linear-gradient(135deg, #667eea, #764ba2)',
              color: '#fff',
              textDecoration: 'none',
              fontWeight: '600'
            }}
          >
            查看所有待审核照片（可自由选择）
          </Link>
        </div>
      )}
    </div>
  )
}

export default ReviewChannels
