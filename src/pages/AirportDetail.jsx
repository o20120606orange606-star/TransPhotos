import { useState, useEffect } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { motion } from 'framer-motion'
import { ArrowLeft, MapPin, Plane, Users, Calendar } from 'lucide-react'
import './AirportDetail.css'

function AirportDetail({ darkMode }) {
  const { id } = useParams()
  const navigate = useNavigate()
  const [airport, setAirport] = useState(null)
  const [photos, setPhotos] = useState([])
  const [photographers, setPhotographers] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!id) return
    fetch(`/api/airports/${id}`)
      .then(r => r.json())
      .then(data => {
        if (data.success) {
          setAirport(data.airport)
          setPhotos(data.photos || [])
          setPhotographers(data.photographers || [])
        } else {
          setError('机场信息加载失败')
        }
        setLoading(false)
      })
      .catch(() => {
        setError('网络错误，请稍后重试')
        setLoading(false)
      })
  }, [id])

  if (loading) {
    return (
      <div className={`airport-detail-page ${darkMode ? 'dark' : 'light'}`}>
        <div className="container">
          <div className="loading-state">
            <div className="loading-spinner"></div>
            <p>加载机场信息中...</p>
          </div>
        </div>
      </div>
    )
  }

  if (error || !airport) {
    return (
      <div className={`airport-detail-page ${darkMode ? 'dark' : 'light'}`}>
        <div className="container">
          <div className="empty-state">
            <Plane size={48} />
            <p>{error || '机场信息加载失败'}</p>
            <button className="clear-filters-btn" onClick={() => navigate(-1)}>返回</button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className={`airport-detail-page ${darkMode ? 'dark' : 'light'}`}>
      <div className="container">
        <button className="back-btn" onClick={() => navigate(-1)}>
          <ArrowLeft size={18} />
          <span>返回</span>
        </button>

        <motion.div
          className="airport-hero"
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
        >
          <div className="hero-left">
            <div className="hero-code">{airport.code}</div>
            <div className="hero-info">
              <h1>{airport.name}</h1>
              <div className="hero-meta">
                <span><MapPin size={16} /> {airport.city}{airport.city && airport.country ? ', ' : ''}{airport.country}{airport.region ? ` · ${airport.region}` : ''}</span>
              </div>
              {airport.description && (
                <p className="hero-description">{airport.description}</p>
              )}
            </div>
          </div>

          <div className="hero-stats">
            <div className="hero-stat">
              <div className="hero-stat-value">{airport.photo_count || 0}</div>
              <div className="hero-stat-label">作品数量</div>
            </div>
            <div className="hero-stat">
              <div className="hero-stat-value">{photographers.length}</div>
              <div className="hero-stat-label">活跃摄影师</div>
            </div>
          </div>
        </motion.div>

        {photographers.length > 0 && (
          <motion.div
            className="section"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.1 }}
          >
            <h2 className="section-title">
              <Users size={20} />
              活跃摄影师
            </h2>
            <div className="photographers-list">
              {photographers.map((p, i) => (
                <div key={i} className="photographer-item">
                  <div className="photographer-avatar">{p.username?.[0]?.toUpperCase()}</div>
                  <div className="photographer-info">
                    <span className="photographer-name">{p.username}</span>
                    <span className="photographer-count">{p.photo_count} 张作品</span>
                  </div>
                </div>
              ))}
            </div>
          </motion.div>
        )}

        <motion.div
          className="section"
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.2 }}
        >
          <h2 className="section-title">
            <Plane size={20} />
            最新作品
            <span className="section-count">({photos.length})</span>
          </h2>

          {photos.length === 0 ? (
            <div className="empty-state small">
              <Plane size={40} />
              <p>这个机场还没有作品分享</p>
            </div>
          ) : (
            <div className="photos-grid">
              {photos.map((photo, i) => (
                <motion.div
                  key={photo.id || i}
                  className="photo-thumb"
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: i * 0.05 }}
                  onClick={() => photo.id && navigate(`/photo/${photo.id}`)}
                >
                  {photo.image_path ? (
                    <img src={photo.image_path} alt={photo.title || '照片'} />
                  ) : (
                    <div className="placeholder-image">
                      <Plane size={32} />
                    </div>
                  )}
                  <div className="photo-meta">
                    <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{photo.title || '未命名'}</div>
                    <div style={{ fontSize: 12, opacity: 0.65 }}>@{photo.username || '未知'}</div>
                  </div>
                </motion.div>
              ))}
            </div>
          )}
        </motion.div>
      </div>
    </div>
  )
}

export default AirportDetail
