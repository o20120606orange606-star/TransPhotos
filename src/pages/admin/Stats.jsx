import { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { Image, Users, Shield, CheckCircle2, BarChart3, Camera, User, TrendingUp } from 'lucide-react'

function AdminStats({ darkMode }) {
  const [summary, setSummary] = useState(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    fetch('/api/stats/summary')
      .then(res => res.json())
      .then(data => {
        if (data.success) setSummary(data)
      })
      .catch(() => {})
      .finally(() => setLoading(false))
  }, [])

  const coreCards = summary ? [
    { label: '照片收录总数', value: summary.total_photos || 0, color: '#8b5cf6', icon: <Image size={24} /> },
    { label: '摄影师数量', value: summary.total_photographers || 0, color: '#3b82f6', icon: <Camera size={24} /> },
    { label: '在线管理员', value: summary.online_admins || 0, color: '#10b981', icon: <Shield size={24} /> },
    { label: '今日通过照片', value: summary.today_approved || 0, color: '#f59e0b', icon: <CheckCircle2 size={24} /> }
  ] : []

  return (
    <div style={{padding: '40px 20px', maxWidth: '1400px', margin: '0 auto'}}>
      <div style={{marginBottom: '30px'}}>
        <div style={{display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px'}}>
          <div>
            <h1 style={{fontSize: '28px', margin: 0, display: 'flex', alignItems: 'center', gap: '10px'}}>
              <BarChart3 size={28} /> 数据总览
            </h1>
            <p style={{opacity: 0.7, marginTop: '8px'}}>平台核心运行指标</p>
          </div>
          <Link to="/admin" style={{color: '#667eea', textDecoration: 'none', fontSize: '14px'}}>← 返回管理中心</Link>
        </div>
      </div>

      {/* 4个核心统计卡片 */}
      {loading ? (
        <div style={{padding: '40px', textAlign: 'center', opacity: 0.6}}>
          <p>加载数据中...</p>
        </div>
      ) : summary ? (
        <>
          <div style={{display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '16px', marginBottom: '30px'}}>
            {coreCards.map((item, i) => (
              <div
                key={i}
                className="glass-surface"
                style={{
                  padding: '24px 20px',
                  borderRadius: '16px',
                  background: darkMode ? '#1f2937' : '#ffffff',
                  border: `1px solid ${darkMode ? '#374151' : '#e5e7eb'}`,
                  borderTop: `4px solid ${item.color}`,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '10px',
                  transition: 'transform 0.2s',
                  cursor: 'default'
                }}
              >
                <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center'}}>
                  <span style={{fontSize: '14px', opacity: 0.7}}>{item.label}</span>
                  <div style={{color: item.color}}>{item.icon}</div>
                </div>
                <div style={{fontSize: '36px', fontWeight: 700, color: item.color}}>{item.value}</div>
              </div>
            ))}
          </div>

          {/* 管理员名单 */}
          {(summary.admin_list && summary.admin_list.length > 0) && (
            <div
              className="glass-surface"
              style={{
                padding: '24px',
                borderRadius: '16px',
                background: darkMode ? '#1f2937' : '#ffffff',
                border: `1px solid ${darkMode ? '#374151' : '#e5e7eb'}`
              }}
            >
              <h2 style={{fontSize: '18px', margin: '0 0 16px 0', display: 'flex', alignItems: 'center', gap: '8px', color: darkMode ? '#f1f5f9' : '#1e293b'}}>
                <Shield size={20} style={{color: '#10b981'}} /> 管理员名单
                <span style={{fontSize: '13px', opacity: 0.6, fontWeight: 400, marginLeft: '8px'}}>
                  共 {summary.admin_list.length} 位 · 在线 {summary.admin_list.filter(a => a.online).length} 位
                </span>
              </h2>
              <div style={{display: 'flex', flexWrap: 'wrap', gap: '12px'}}>
                {summary.admin_list.map(admin => (
                  <div
                    key={admin.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '10px',
                      padding: '10px 14px',
                      borderRadius: '12px',
                      background: darkMode ? 'rgba(16, 185, 129, 0.1)' : 'rgba(16, 185, 129, 0.08)',
                      border: `1px solid ${darkMode ? 'rgba(16, 185, 129, 0.3)' : 'rgba(16, 185, 129, 0.2)'}`
                    }}
                  >
                    <div style={{position: 'relative'}}>
                      <div style={{
                        width: '36px',
                        height: '36px',
                        borderRadius: '50%',
                        background: 'linear-gradient(135deg, #10b981, #059669)',
                        color: 'white',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                        overflow: 'hidden'
                      }}>
                        {admin.avatar ? (
                          <img src={admin.avatar} alt="" style={{width: '100%', height: '100%', objectFit: 'cover'}} />
                        ) : (
                          <User size={18} />
                        )}
                      </div>
                      <div style={{
                        position: 'absolute',
                        bottom: '-2px',
                        right: '-2px',
                        width: '10px',
                        height: '10px',
                        borderRadius: '50%',
                        background: admin.online ? '#10b981' : '#9ca3af',
                        border: `2px solid ${darkMode ? '#1f2937' : '#ffffff'}`
                      }}></div>
                    </div>
                    <div style={{display: 'flex', flexDirection: 'column', gap: '2px'}}>
                      <span style={{fontSize: '14px', fontWeight: 600, color: darkMode ? '#f1f5f9' : '#1e293b'}}>
                        {admin.name || admin.username}
                      </span>
                      <span style={{fontSize: '12px', opacity: 0.6}}>
                        @{admin.username} · {admin.role === 'superadmin' ? '超级管理员' : '管理员'}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 辅助指标区：总点赞、总浏览 */}
          <div style={{
            marginTop: '24px',
            padding: '20px 24px',
            borderRadius: '16px',
            background: darkMode ? 'rgba(139, 92, 246, 0.08)' : 'rgba(139, 92, 246, 0.05)',
            border: `1px solid ${darkMode ? 'rgba(139, 92, 246, 0.2)' : 'rgba(139, 92, 246, 0.15)'}`
          }}>
            <div style={{display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '12px'}}>
              <TrendingUp size={18} style={{color: '#8b5cf6'}} />
              <span style={{fontSize: '14px', fontWeight: 600, color: darkMode ? '#f1f5f9' : '#1e293b'}}>
                社区活跃度
              </span>
            </div>
            <div style={{display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '16px'}}>
              <div className="glass-surface" style={{
                padding: '16px',
                borderRadius: '12px',
                background: darkMode ? '#1f2937' : '#ffffff'
              }}>
                <div style={{fontSize: '13px', opacity: 0.6, marginBottom: '4px'}}>总点赞数</div>
                <div style={{fontSize: '22px', fontWeight: 700, color: '#ef4444'}}>{summary.total_likes || 0}</div>
              </div>
              <div className="glass-surface" style={{
                padding: '16px',
                borderRadius: '12px',
                background: darkMode ? '#1f2937' : '#ffffff'
              }}>
                <div style={{fontSize: '13px', opacity: 0.6, marginBottom: '4px'}}>总浏览数</div>
                <div style={{fontSize: '22px', fontWeight: 700, color: '#3b82f6'}}>{summary.total_views || 0}</div>
              </div>
            </div>
          </div>
        </>
      ) : (
        <div style={{padding: '40px', textAlign: 'center', opacity: 0.6}}>
          <p>无法加载统计数据，请检查后端服务</p>
        </div>
      )}
    </div>
  )
}

export default AdminStats
