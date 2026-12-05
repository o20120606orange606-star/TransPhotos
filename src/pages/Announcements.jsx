import { useState, useEffect } from 'react'
import './Announcements.css'

function formatDate(dateStr) {
  const d = new Date(dateStr)
  return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日 ${d.getHours().toString().padStart(2, '0')}:${d.getMinutes().toString().padStart(2, '0')}`
}

function stripHtml(html) {
  const tmp = document.createElement('div')
  tmp.innerHTML = html
  return tmp.textContent || tmp.innerText || ''
}

function AnnouncementDetail({ announcement, onClose }) {
  const [lightbox, setLightbox] = useState(null)

  return (
    <div className="announcement-modal-overlay" onClick={onClose}>
      <div className="announcement-modal" onClick={e => e.stopPropagation()}>
        <div className="announcement-modal-header">
          <button className="close-btn" onClick={onClose}>✕</button>
          <h2>{announcement.title}</h2>
          <div className="meta">
            <span className="author">{announcement.creator_name}</span>
            <span>·</span>
            <span>{formatDate(announcement.created_at)}</span>
          </div>
        </div>
        <div className="announcement-modal-body">
          <div
            className="content"
            dangerouslySetInnerHTML={{ __html: announcement.content }}
            onClick={e => {
              if (e.target.tagName === 'IMG') setLightbox(e.target.src)
            }}
          />
          {announcement.images && announcement.images.length > 0 && (
            <div className="images">
              {announcement.images.map((img, i) => (
                <img key={i} src={img.path} alt="" onClick={() => setLightbox(img.path)} />
              ))}
            </div>
          )}
        </div>
        <div className="announcement-modal-footer">
          <button onClick={onClose}>关闭</button>
        </div>
      </div>
      {lightbox && (
        <div className="image-lightbox" onClick={() => setLightbox(null)}>
          <img src={lightbox} alt="" />
        </div>
      )}
    </div>
  )
}

export default function Announcements({ darkMode }) {
  const [announcements, setAnnouncements] = useState([])
  const [loading, setPageLoading] = useState(true)
  const [selected, setSelected] = useState(null)

  useEffect(() => {
    loadAnnouncements()
  }, [])

  const loadAnnouncements = async () => {
    setPageLoading(true)
    try {
      const token = localStorage.getItem('transphotos_token')
      const headers = token ? { Authorization: `Bearer ${token}` } : {}
      const res = await fetch('/api/announcements', { headers })
      const data = await res.json()
      if (data.success) setAnnouncements(data.announcements)
    } catch {}
    setPageLoading(false)
  }

  return (
    <div className="announcements-page">
      <div className="page-header">
        <h1>📢 公告中心</h1>
        <p>查看所有网站公告和通知</p>
      </div>

      {loading ? (
        <div className="announcements-loading">加载中...</div>
      ) : announcements.length === 0 ? (
        <div className="announcements-empty">
          <div className="empty-icon">📭</div>
          <p>暂无公告</p>
        </div>
      ) : (
        <div>
          {announcements.map(ann => (
            <div key={ann.id} className="announcement-card" onClick={() => setSelected(ann)}>
              <h3 className="card-title">{ann.title}</h3>
              <div className="card-meta">
                <span>👤 {ann.creator_name}</span>
                <span>·</span>
                <span>{formatDate(ann.created_at)}</span>
                {ann.images && ann.images.length > 0 && (
                  <>
                    <span>·</span>
                    <span>🖼 {ann.images.length}张图片</span>
                  </>
                )}
              </div>
              <div className="card-preview">{stripHtml(ann.content)}</div>
            </div>
          ))}
        </div>
      )}

      {selected && <AnnouncementDetail announcement={selected} onClose={() => setSelected(null)} />}
    </div>
  )
}