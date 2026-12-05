import { Link } from 'react-router-dom'
import { motion } from 'framer-motion'
import { Heart, MessageCircle, MapPin, User, Eye, Play } from 'lucide-react'
import './PhotoCard.css'

// 大图预取：鼠标悬停/按下时提前拉取详情大图，让点进详情页后立刻可见
const prefetchedImages = new Set()
function prefetchFullImage(url) {
  if (!url || prefetchedImages.has(url) || typeof Image === 'undefined') return
  prefetchedImages.add(url)
  const img = new Image()
  img.decoding = 'async'
  img.src = url
}

function PhotoCard({ photo, darkMode, priority = false }) {
  const normalizeUrl = (url) => {
    if (!url) return ''
    if (url.startsWith('http')) return url
    if (url.startsWith('/uploads')) return url
    return `/uploads/${url}`
  }

  const fullUrl = normalizeUrl(photo.image_url || photo.image_path || photo.image)
  // 列表统一使用缩略图，原图只在进入详情时加载
  const thumbUrl = normalizeUrl(photo.thumbnail_url) || fullUrl

  const isVideo = photo.media_type === 'video'

  const hasUserId = photo.user_id !== undefined && photo.user_id !== null

  const displayCategory = photo.subcategory_name || photo.category_name
  const displayCategoryColor = photo.subcategory?.color || photo.category?.color
  const parentCategory = photo.category_name

  return (
    <motion.div
      className={`photo-card ${darkMode ? 'dark' : 'light'}`}
      whileHover={{ y: -8 }}
      transition={{ duration: 0.3 }}
    >
      <Link
        to={`/photo/${photo.id}`}
        className="card-link"
        onMouseEnter={() => prefetchFullImage(fullUrl)}
        onPointerDown={() => prefetchFullImage(fullUrl)}
        onFocus={() => prefetchFullImage(fullUrl)}
      >
        <div className="card-image-wrapper">
          {isVideo ? (
            <video
              src={fullUrl}
              className="card-image"
              muted
              preload="metadata"
              playsInline
            />
          ) : (
            <img
              src={thumbUrl}
              alt={photo.registration || photo.title || '照片'}
              className="card-image"
              loading={priority ? 'eager' : 'lazy'}
              fetchPriority={priority ? 'high' : 'auto'}
              decoding="async"
            />
          )}
          {isVideo && (
            <div className="video-play-badge">
              <Play size={24} fill="white" />
            </div>
          )}
          <div className="card-overlay">
            <div className="overlay-content">
              <span className="view-btn">查看详情</span>
            </div>
          </div>
          <div style={{ display: 'flex', gap: '4px', position: 'absolute', top: '8px', left: '8px', flexWrap: 'wrap' }}>
            {parentCategory && !photo.subcategory_name && (
              <div className="card-category" style={displayCategoryColor ? { background: displayCategoryColor + 'cc', borderColor: displayCategoryColor } : {}}>
                {parentCategory}
              </div>
            )}
            {photo.subcategory_name && (
              <>
                <div className="card-category" style={photo.category?.color ? { background: photo.category.color + 'cc', borderColor: photo.category.color, fontSize: '10px' } : { fontSize: '10px' }}>
                  {parentCategory}
                </div>
                <div className="card-category" style={displayCategoryColor ? { background: displayCategoryColor + 'cc', borderColor: displayCategoryColor } : {}}>
                  ↳ {photo.subcategory_name}
                </div>
              </>
            )}
          </div>
          {(photo.views !== undefined || photo.views > 0) && (
            <div className="card-views">
              <Eye size={12} />
              <span>{photo.views || 0}</span>
            </div>
          )}
        </div>

        <div className="card-content">
          <h3 className="card-title">{photo.registration || photo.title}</h3>
          <p className="card-airline">{photo.airline}</p>

          <div className="card-meta">
            <div className="meta-item">
              <MapPin size={14} />
              <span>{photo.airport || photo.location}</span>
            </div>
            {hasUserId ? (
              <Link
                to={`/profile/${photo.user_id}`}
                className="meta-item meta-photographer"
                onClick={(e) => e.stopPropagation()}
              >
                <User size={14} />
                <span>{photo.photographer}</span>
              </Link>
            ) : (
              <div className="meta-item">
                <User size={14} />
                <span>{photo.photographer}</span>
              </div>
            )}
          </div>

          <div className="card-stats">
            <div className="stat">
              <Heart size={16} />
              <span>{photo.likes || 0}</span>
            </div>
            <div className="stat">
              <MessageCircle size={16} />
              <span>{photo.comments || photo.comment_count || 0}</span>
            </div>
          </div>
        </div>
      </Link>
    </motion.div>
  )
}

export default PhotoCard
