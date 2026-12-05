import { useState, useEffect, useRef, useCallback } from 'react'
import { Link } from 'react-router-dom'
import { ChevronLeft, ChevronRight, Camera, Heart, Eye } from 'lucide-react'

/**
 * 精选作品 - 大照片轮播组件
 * 特性：3秒自动切换、左右按钮、底部圆点指示当前位置、切换时淡入淡出+位移动画
 */
function FeaturedCarousel({ photos, darkMode }) {
  const [current, setCurrent] = useState(0)
  const [isAnimating, setIsAnimating] = useState(false)
  const [direction, setDirection] = useState(1) // 1=向右/下一张, -1=向左/上一张
  const [paused, setPaused] = useState(false)
  const timerRef = useRef(null)

  const count = photos.length

  const goTo = useCallback((next) => {
    if (count === 0) return
    if (isAnimating) return
    setIsAnimating(true)
    setCurrent(((next % count) + count) % count)
    setTimeout(() => setIsAnimating(false), 600)
  }, [count, isAnimating])

  const next = useCallback(() => {
    setDirection(1)
    goTo(current + 1)
  }, [current, goTo])

  const prev = useCallback(() => {
    setDirection(-1)
    goTo(current - 1)
  }, [current, goTo])

  // 自动轮播：3秒切换
  useEffect(() => {
    if (count <= 1 || paused) return
    timerRef.current = setInterval(() => {
      setDirection(1)
      setCurrent(c => ((c + 1) % count))
    }, 3000)
    return () => clearInterval(timerRef.current)
  }, [count, paused])

  if (count === 0) {
    return (
      <div className="featured-carousel featured-carousel-empty">
        <Camera size={48} />
        <p>暂无精选作品</p>
      </div>
    )
  }

  const photo = photos[current]
  const imgSrc = photo.image_url || photo.image_path || photo.thumbnail_path || ''

  return (
    <div
      className="featured-carousel"
      darkMode={darkMode}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      <div className="featured-carousel-main">
        {/* 左侧大图 */}
        <div className="featured-carousel-image-wrap">
          <img
            key={current}
            className={`featured-carousel-image ${isAnimating ? (direction > 0 ? 'slide-in-right' : 'slide-in-left') : ''}`}
            src={imgSrc}
            alt={photo.title || '精选作品'}
            loading="eager"
            onError={(e) => { e.target.style.opacity = 0.4 }}
          />
          <div className="featured-carousel-image-overlay" />

          {/* 标题与元信息 */}
          <div className="featured-carousel-info">
            <div className="featured-carousel-category">
              {photo.category_name || (photo.registration ? photo.registration : '精选作品')}
            </div>
            <h3 className="featured-carousel-title">
              <Link to={`/photo/${photo.id}`}>{photo.title || '未命名作品'}</Link>
            </h3>
            <div className="featured-carousel-meta">
              <span className="featured-carousel-user">
                {photo.user_avatar ? (
                  <img src={photo.user_avatar} alt="" className="featured-carousel-avatar" />
                ) : (
                  <span className="featured-carousel-avatar featured-carousel-avatar-fallback">
                    {(photo.username || '?').charAt(0).toUpperCase()}
                  </span>
                )}
                {photo.username}
              </span>
              <span className="featured-carousel-stat">
                <Heart size={14} /> {photo.likes || 0}
              </span>
              <span className="featured-carousel-stat">
                <Eye size={14} /> {photo.views || 0}
              </span>
            </div>
          </div>
        </div>

        {/* 左右切换按钮 */}
        <button className="featured-carousel-nav featured-carousel-prev" onClick={prev} aria-label="上一张">
          <ChevronLeft size={28} />
        </button>
        <button className="featured-carousel-nav featured-carousel-next" onClick={next} aria-label="下一张">
          <ChevronRight size={28} />
        </button>

        {/* 计数器 */}
        <div className="featured-carousel-counter">
          {(current + 1).toString().padStart(2, '0')} / {count.toString().padStart(2, '0')}
        </div>
      </div>

      {/* 底部圆点指示 */}
      <div className="featured-carousel-dots">
        {photos.map((p, i) => (
          <button
            key={p.id}
            className={`featured-carousel-dot ${i === current ? 'active' : ''}`}
            onClick={() => { setDirection(i > current ? 1 : -1); goTo(i) }}
            aria-label={`第 ${i + 1} 张`}
          />
        ))}
      </div>
    </div>
  )
}

export default FeaturedCarousel