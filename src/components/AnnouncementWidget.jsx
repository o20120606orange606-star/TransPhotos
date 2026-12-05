import { useState, useEffect, useRef } from 'react'
import { Bell, X } from 'lucide-react'
import '../pages/Announcements.css'

const READ_KEY = 'transphotos_announcements_read'

function getReadIds() {
  try {
    const data = localStorage.getItem(READ_KEY)
    return data ? JSON.parse(data) : []
  } catch { return [] }
}

function markAsRead(id) {
  const read = getReadIds()
  if (!read.includes(id)) {
    read.push(id)
    localStorage.setItem(READ_KEY, JSON.stringify(read))
  }
}

function formatDate(dateStr) {
  const d = new Date(dateStr)
  const now = new Date()
  const diff = now - d
  if (diff < 60000) return '刚刚'
  if (diff < 3600000) return `${Math.floor(diff / 60000)}分钟前`
  if (diff < 86400000) return `${Math.floor(diff / 3600000)}小时前`
  if (diff < 604800000) return `${Math.floor(diff / 86400000)}天前`
  return `${d.getMonth() + 1}月${d.getDate()}日`
}

function stripHtml(html) {
  const tmp = document.createElement('div')
  tmp.innerHTML = html
  return tmp.textContent || tmp.innerText || ''
}

function AnnouncementModal({ announcement, onClose }) {
  const [lightbox, setLightbox] = useState(null)
  useEffect(() => {
    if (announcement) markAsRead(announcement.id)
  }, [announcement])

  if (!announcement) return null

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
                <img
                  key={i}
                  src={img.path}
                  alt=""
                  onClick={() => setLightbox(img.path)}
                />
              ))}
            </div>
          )}
        </div>
        <div className="announcement-modal-footer">
          <button onClick={onClose}>我知道了</button>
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

export default function AnnouncementWidget({ darkMode }) {
  const [open, setOpen] = useState(false)
  const [announcements, setAnnouncements] = useState([])
  const [selected, setSelected] = useState(null)
  const [showInitial, setShowInitial] = useState(false)
  const [hasUnread, setHasUnread] = useState(false)
  const panelRef = useRef(null)

  useEffect(() => {
    loadAnnouncements()
    const timer = setTimeout(checkLatest, 500)
    return () => clearTimeout(timer)
  }, [])

  useEffect(() => {
    function handleClick(e) {
      if (panelRef.current && !panelRef.current.contains(e.target)) {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClick)
    return () => document.removeEventListener('mousedown', handleClick)
  }, [])

  const loadAnnouncements = async () => {
    try {
      const token = localStorage.getItem('transphotos_token')
      const headers = token ? { Authorization: `Bearer ${token}` } : {}
      const res = await fetch('/api/announcements', { headers })
      const data = await res.json()
      if (data.success) setAnnouncements(data.announcements)
    } catch {}
  }

  const checkLatest = async () => {
    try {
      const res = await fetch('/api/announcements/latest')
      const data = await res.json()
      if (data.success && data.announcement) {
        const read = getReadIds()
        if (!read.includes(data.announcement.id)) {
          setShowInitial(true)
          setSelected(data.announcement)
          setHasUnread(true)
        } else {
          const readSet = new Set(read)
          const anyUnread = announcements.some(a => !readSet.has(a.id))
          setHasUnread(anyUnread)
        }
      }
    } catch {}
  }

  const openAnnouncement = (ann) => {
    setSelected(ann)
    setOpen(false)
    markAsRead(ann.id)
    setHasUnread(false)
  }

  const viewAll = () => {
    window.location.hash = '#/announcements'
    setOpen(false)
  }

  const closeModal = () => {
    setSelected(null)
    setShowInitial(false)
    setHasUnread(false)
  }

  return (
    <>
      <div style={{ position: 'relative' }} ref={panelRef}>
        <button className="announcement-btn" onClick={() => setOpen(!open)}>
          <Bell size={20} />
          {hasUnread && <span className="badge" />}
        </button>
        {open && (
          <div className="announcement-panel">
            <div className="announcement-panel-header">
              <h3>📢 公告</h3>
              <span className="view-all" onClick={viewAll}>查看全部</span>
            </div>
            <div className="announcement-panel-list">
              {announcements.length === 0 ? (
                <div className="announcement-panel-empty">暂无公告</div>
              ) : (
                announcements.slice(0, 5).map(ann => (
                  <div key={ann.id} className="announcement-panel-item" onClick={() => openAnnouncement(ann)}>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div className="item-title">{ann.title}</div>
                      <div className="item-meta">{formatDate(ann.created_at)} · {ann.creator_name}</div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </div>
      {selected && <AnnouncementModal announcement={selected} onClose={closeModal} />}
    </>
  )
}