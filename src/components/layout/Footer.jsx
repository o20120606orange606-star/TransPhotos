import { useState, useEffect } from 'react'
import { Train, Heart, Camera, Users, ImageIcon, ShieldCheck, CheckCircle } from 'lucide-react'
import './Footer.css'

function Footer({ darkMode }) {
  const [stats, setStats] = useState(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    fetch('/api/stats/summary')
      .then(res => res.json())
      .then(data => {
        if (data.success) setStats(data)
      })
      .catch(() => {})
      .finally(() => setLoading(false))
  }, [])

  const statItems = stats ? [
    { icon: <ImageIcon size={22} />, value: stats.total_photos || 0, label: '照片收录总数', color: '#8b5cf6' },
    { icon: <Camera size={22} />, value: stats.total_photographers || 0, label: '摄影师数量', color: '#f97316' },
    { icon: <ShieldCheck size={22} />, value: stats.online_admins || 0, label: '在线管理员', color: '#eab308' },
    { icon: <CheckCircle size={22} />, value: stats.today_approved || 0, label: '今日通过', color: '#fbbf24' }
  ] : []

  return (
    <footer className={`footer ${darkMode ? 'dark' : 'light'}`}>
      <div className="footer-container">
        <div className="footer-stats">
          {loading ? (
            <div style={{opacity: 0.5, fontSize: '14px'}}>加载统计数据中...</div>
          ) : stats && statItems.length > 0 ? (
            statItems.map((stat, index) => (
              <div key={index} className="stat-item" style={{'--stat-color': stat.color, background: darkMode ? '#1e293b' : '#ffffff', border: `1px solid ${darkMode ? '#334155' : '#e5e7eb'}`}}>
                <div className="stat-icon" style={{background: `${stat.color}15`, color: stat.color}}>{stat.icon}</div>
                <div className="stat-info">
                  <div className="stat-value" style={{color: darkMode ? '#f1f5f9' : stat.color}}>{typeof stat.value === 'number' ? stat.value.toLocaleString() : stat.value}</div>
                  <div className="stat-label" style={{color: darkMode ? '#94a3b8' : '#6b7280'}}>{stat.label}</div>
                </div>
              </div>
            ))
          ) : (
            <>
              {[
                { icon: <ImageIcon size={22} />, color: '#8b5cf6', label: '照片收录总数' },
                { icon: <Camera size={22} />, color: '#f97316', label: '摄影师数量' },
                { icon: <ShieldCheck size={22} />, color: '#eab308', label: '在线管理员' },
                { icon: <CheckCircle size={22} />, color: '#fbbf24', label: '今日通过' }
              ].map((stat, index) => (
                <div key={index} className="stat-item" style={{background: darkMode ? '#1e293b' : '#ffffff', border: `1px solid ${darkMode ? '#334155' : '#e5e7eb'}`}}>
                  <div className="stat-icon" style={{background: `${stat.color}15`, color: stat.color}}>{stat.icon}</div>
                  <div className="stat-info">
                    <div className="stat-value" style={{color: darkMode ? '#f1f5f9' : stat.color}}>0</div>
                    <div className="stat-label" style={{color: darkMode ? '#94a3b8' : '#6b7280'}}>{stat.label}</div>
                  </div>
                </div>
              ))}
            </>
          )}
        </div>

        <div className="footer-content">
          <div className="footer-brand">
            <div className="footer-logo">
              <Train size={28} />
              <span>TransPhotos</span>
            </div>
            <p className="footer-desc">
              为交通工具摄影爱好者打造的社区<br />
              分享旅途中的精彩瞬间
            </p>
          </div>

          <div className="footer-links">
            <div className="footer-column">
              <h4>探索</h4>
              <a href="/gallery">浏览图库</a>
              <a href="/databases">数据库</a>
              <a href="/forum">论坛社区</a>
              <a href="/announcements">网站公告</a>
            </div>
            <div className="footer-column">
              <h4>社区</h4>
              <a href="/upload">上传作品</a>
              <a href="/profile">个人中心</a>
              <a href="/tickets">工单帮助</a>
              <a href="/rules">网站规则</a>
            </div>
            <div className="footer-column">
              <h4>关于</h4>
              <a href="/rules">使用规则</a>
              <a href="/announcements">最新公告</a>
              <a href="/tickets">联系我们</a>
            </div>
          </div>
        </div>

        <div className="footer-bottom">
          <p>© 2026 TransPhotos. All rights reserved.</p>
          <p className="footer-tagline">Made with ❤️ for transportation enthusiasts</p>
        </div>
      </div>
    </footer>
  )
}

export default Footer
