import { useState, useEffect, useMemo, useRef } from 'react'
import { Link } from 'react-router-dom'
import { motion } from 'framer-motion'
import { Camera, Upload, ChevronRight, Sparkles, BadgeCheck, Clock, Image as ImageIcon } from 'lucide-react'
import { useAuth } from '../contexts/AuthContext.jsx'
import PhotoCard from '../components/common/PhotoCard'
import CategorySection from '../components/common/CategorySection'
import FeaturedCarousel from '../components/FeaturedCarousel.jsx'
import IntroSplash from '../components/intro/IntroSplash.jsx'
import './Home.css'

function Home({ darkMode }) {
  const { user } = useAuth()
  const [stats, setStats] = useState({ total_photos: 0, total_photographers: 0 })
  const [featuredPhotos, setFeaturedPhotos] = useState([])
  const [featuredMode, setFeaturedMode] = useState('classic')
  const [recentApproved, setRecentApproved] = useState([])
  const [loading, setLoading] = useState(true)
  const [typedTitle, setTypedTitle] = useState('')
  const [typedSubtitle, setTypedSubtitle] = useState('')
  const [banRemaining, setBanRemaining] = useState('')
  const [heroIndex, setHeroIndex] = useState(0)
  const [fadeIndex, setFadeIndex] = useState(0)
  const prevHeroRef = useRef(0)
  // 小窗口（窄屏/矮屏）自动切换为最初的渐变背景首页，避免照片背景拥挤
  const [compactHero, setCompactHero] = useState(
    () => typeof window !== 'undefined' && (window.innerWidth < 960 || window.innerHeight < 640)
  )

  useEffect(() => {
    const onResize = () => setCompactHero(window.innerWidth < 960 || window.innerHeight < 640)
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  // 只保留当前与上一张幻灯片，避免一次性下载全部精选大图
  useEffect(() => {
    const old = prevHeroRef.current
    if (old === heroIndex) return
    setFadeIndex(old)
    prevHeroRef.current = heroIndex
  }, [heroIndex])

  // 首页大屏背景轮播：取精选照片（跳过视频与无图作品）
  const heroSlides = useMemo(() => {
    return (featuredPhotos || [])
      .filter(p => p.media_type !== 'video' && (p.image_url || p.image_path || p.photo_path))
      .slice(0, 6)
  }, [featuredPhotos])

  useEffect(() => {
    if (heroSlides.length <= 1) return
    const timer = setInterval(() => {
      setHeroIndex(i => (i + 1) % heroSlides.length)
    }, 6000)
    return () => clearInterval(timer)
  }, [heroSlides.length])

  // 预加载下一张精选大图，切换时不闪白
  useEffect(() => {
    if (heroSlides.length < 2) return
    const next = heroSlides[(heroIndex + 1) % heroSlides.length]
    const url = next && (next.image_url || next.image_path)
    if (!url) return
    const img = new Image()
    img.decoding = 'async'
    img.src = url
  }, [heroSlides, heroIndex])

  useEffect(() => {
    if (heroIndex >= heroSlides.length) setHeroIndex(0)
  }, [heroSlides.length, heroIndex])

  const currentHeroPhoto = heroSlides[heroIndex] || null
  // 根据照片整体明暗决定标题用白字还是黑字
  const [heroTextDark, setHeroTextDark] = useState(false)

  useEffect(() => {
    const src = currentHeroPhoto && (currentHeroPhoto.image_url || currentHeroPhoto.image_path)
    if (!src) { setHeroTextDark(false); return }
    let cancelled = false
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => {
      if (cancelled) return
      try {
        const canvas = document.createElement('canvas')
        canvas.width = 24
        canvas.height = 24
        const ctx = canvas.getContext('2d')
        ctx.drawImage(img, 0, 0, 24, 24)
        const data = ctx.getImageData(0, 0, 24, 24).data
        let sum = 0
        let count = 0
        for (let i = 0; i < data.length; i += 4) {
          sum += 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]
          count++
        }
        const avg = sum / count / 255
        setHeroTextDark(avg > 0.62)
      } catch (e) {
        setHeroTextDark(false)
      }
    }
    img.onerror = () => { if (!cancelled) setHeroTextDark(false) }
    img.src = src
    return () => { cancelled = true }
  }, [currentHeroPhoto])

  // 标题越长字号越小，避免长标题溢出
  const heroTitleSize = useMemo(() => {
    const len = (currentHeroPhoto?.title || '').length
    if (len <= 8) return 'xl'
    if (len <= 16) return 'lg'
    if (len <= 26) return 'md'
    return 'sm'
  }, [currentHeroPhoto])

  // 格式化封禁剩余时间（精确到秒）
  const formatBanRemaining = (expiresAt) => {
    if (!expiresAt) return '永久封禁'
    const now = new Date()
    const end = new Date(expiresAt)
    const diffMs = end - now
    if (diffMs <= 0) return '封禁即将解除'
    
    const totalSeconds = Math.floor(diffMs / 1000)
    const days = Math.floor(totalSeconds / (24 * 60 * 60))
    const hours = Math.floor((totalSeconds % (24 * 60 * 60)) / (60 * 60))
    const minutes = Math.floor((totalSeconds % (60 * 60)) / 60)
    const seconds = totalSeconds % 60
    
    const pad = (n) => String(n).padStart(2, '0')
    
    if (days > 0) {
      return `剩余时间：${days}天 ${pad(hours)}:${pad(minutes)}:${pad(seconds)}`
    }
    return `剩余时间：${pad(hours)}:${pad(minutes)}:${pad(seconds)}`
  }

  // 封禁倒计时
  useEffect(() => {
    const isBanned = user?.status === 'banned'
    if (!isBanned || !user?.ban_expires_at) {
      setBanRemaining('')
      return
    }
    
    const update = () => {
      setBanRemaining(formatBanRemaining(user.ban_expires_at))
    }
    
    update()
    const timer = setInterval(update, 1000)
    return () => clearInterval(timer)
  }, [user?.status, user?.ban_expires_at])

  // 根据时间和节日生成欢迎语
  const getGreeting = () => {
    const now = new Date()
    const month = now.getMonth() + 1
    const day = now.getDate()
    const hour = now.getHours()

    // 节日判断
    const isNewYear = (month === 1 && day <= 3) || (month === 12 && day >= 30)
    const isSpringFestival = false // 农历暂不处理
    const isValentines = month === 2 && day === 14
    const isMayDay = month === 5 && day >= 1 && day <= 5
    const isNationalDay = month === 10 && day >= 1 && day <= 7
    const isChristmas = month === 12 && day >= 20 && day <= 26

    if (isNewYear) return { subtitle: '新年好！新的一年，继续捕捉美好瞬间 🎉' }
    if (isValentines) return { subtitle: '情人节快乐！用镜头记录爱的时刻 💕' }
    if (isMayDay) return { subtitle: '五一假期快乐！出行别忘了记录风景 🎈' }
    if (isNationalDay) return { subtitle: '国庆快乐！用镜头记录祖国大好河山 🇨🇳' }
    if (isChristmas) return { subtitle: '圣诞快乐！愿温暖与你相伴 🎄' }

    // 时段问候
    if (hour >= 5 && hour < 9) return { subtitle: '早上好！新的一天，从发现精彩开始 ☀️' }
    if (hour >= 9 && hour < 12) return { subtitle: '上午好！来看看今天有什么新作品 📸' }
    if (hour >= 12 && hour < 14) return { subtitle: '中午好！休息一下，欣赏美图 🍜' }
    if (hour >= 14 && hour < 18) return { subtitle: '下午好！摄影的黄金时刻即将到来 🌤️' }
    if (hour >= 18 && hour < 22) return { subtitle: '晚上好！来分享你今天拍到的好作品吧 🌆' }
    return { subtitle: '夜深了，晚安！愿你有个好梦 🌙' }
  }

  // 根据登录状态确定标题和副标题
  const greeting = getGreeting()
  let fullTitle, fullSubtitle, userNamePart
  const isBanned = user?.status === 'banned'

  if (isBanned) {
    fullTitle = '您已被封禁'
    fullSubtitle = banRemaining || '加载中...'
    userNamePart = null
  } else if (user) {
    const displayName = user.name || user.username
    fullTitle = `欢迎回来，${displayName}`
    fullSubtitle = greeting.subtitle
    userNamePart = displayName
  } else {
    fullTitle = '捕捉旅途中的精彩'
    fullSubtitle = '分享你的交通摄影作品，与全球爱好者交流互动'
    userNamePart = null
  }

  // 获取真实统计数据
  useEffect(() => {
    fetch('/api/stats/summary')
      .then(r => r.json())
      .then(data => {
        if (data && data.success) {
          setStats({
            total_photos: data.total_photos || 0,
            total_photographers: data.total_photographers || 0
          })
        }
      })
      .catch(() => {})
  }, [])

  // 获取真实精选照片（管理员在后台设置，未设置则按点赞排序取前6）
  useEffect(() => {
    fetch('/api/featured')
      .then(r => r.json())
      .then(data => {
        if (data && data.success) {
          setFeaturedMode(data.displayMode || 'classic')
          if (data.photos && data.photos.length > 0) {
            setFeaturedPhotos(data.photos)
          } else {
            // 无精选时回退到点赞最高的前6
            fetch('/api/photos?sort=likes&limit=6')
              .then(r => r.json())
              .then(d => { if (d && d.success) setFeaturedPhotos(d.photos || []) })
              .catch(() => {})
          }
        }
        setLoading(false)
      })
      .catch(() => {
        // 接口失败时回退到旧逻辑
        fetch('/api/photos?sort=likes&limit=6')
          .then(r => r.json())
          .then(d => { if (d && d.success) setFeaturedPhotos(d.photos || []) })
          .catch(() => {})
          .finally(() => setLoading(false))
      })
  }, [])

  // 获取最近通过审核的照片（主页「最近通过」动态）
  useEffect(() => {
    fetch('/api/photos/recent-approved?limit=6')
      .then(r => r.json())
      .then(d => { if (d && d.success) setRecentApproved(d.photos || []) })
      .catch(() => {})
  }, [])

  useEffect(() => {
    if (isBanned) {
      setTypedTitle('')
      let idx = 0
      let timer1
      timer1 = setInterval(() => {
        if (idx < fullTitle.length) {
          setTypedTitle(fullTitle.slice(0, idx + 1))
          idx++
        } else {
          clearInterval(timer1)
        }
      }, 100)
      return () => clearInterval(timer1)
    } else {
      setTypedTitle('')
      setTypedSubtitle('')
      let idx = 0
      let subIdx = 0
      let timer1
      let timer2
      timer1 = setInterval(() => {
        if (idx < fullTitle.length) {
          setTypedTitle(fullTitle.slice(0, idx + 1))
          idx++
        } else {
          clearInterval(timer1)
          timer2 = setInterval(() => {
            if (subIdx < fullSubtitle.length) {
              setTypedSubtitle(fullSubtitle.slice(0, subIdx + 1))
              subIdx++
            } else {
                clearInterval(timer2)
              }
          }, 40)
        }
      }, 100)
      return () => { clearInterval(timer1); clearInterval(timer2) }
    }
  }, isBanned ? [fullTitle, isBanned] : [fullTitle, fullSubtitle, isBanned])

  // 格式化数字：1234 -> "1.2K+"，24500 -> "24.5K+"
  const formatNumber = (num) => {
    if (!num) return '0'
    if (num >= 10000) {
      return (num / 1000).toFixed(1).replace(/\.0$/, '') + 'K+'
    }
    if (num >= 1000) {
      return (num / 1000).toFixed(1).replace(/\.0$/, '') + 'K+'
    }
    return num.toString()
  }

  // 格式化相对时间：刚刚 / x分钟前 / x小时前 / x天前 / 日期
  const formatRelativeTime = (iso) => {
    if (!iso) return ''
    const t = new Date(iso).getTime()
    if (!Number.isFinite(t)) return ''
    const diff = Date.now() - t
    if (diff < 60 * 1000) return '刚刚'
    if (diff < 3600 * 1000) return `${Math.floor(diff / 60000)} 分钟前`
    if (diff < 86400 * 1000) return `${Math.floor(diff / 3600000)} 小时前`
    if (diff < 7 * 86400 * 1000) return `${Math.floor(diff / 86400000)} 天前`
    const d = new Date(t)
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  }

  return (
    <div className="home">
      {/* 开场动画：云朵 → 飞机 / 火车掠过 → 云朵分开 */}
      <IntroSplash />

      {/* Hero Section：大窗口用精选照片全屏背景，小窗口回退到最初的渐变背景 */}
      <section className={`hero hero-immersive ${compactHero ? 'hero-compact' : ''} ${!compactHero && heroSlides.length === 0 ? 'hero-no-photo' : ''}`}>
        {!compactHero && (
          <div className="hero-slides" aria-hidden="true">
            {heroSlides.map((p, i) => {
              const active = i === heroIndex
              const keep = active || i === fadeIndex
              return (
                <div key={p.id ?? i} className={`hero-slide ${active ? 'is-active' : ''}`}>
                  {keep && (
                    <img
                      src={p.image_url || p.image_path}
                      alt=""
                      loading={active ? 'eager' : 'lazy'}
                      fetchPriority={active ? 'high' : 'low'}
                      decoding="async"
                      draggable="false"
                      onError={(e) => { e.currentTarget.style.visibility = 'hidden' }}
                    />
                  )}
                </div>
              )
            })}
            <div className="hero-gradient"></div>
            <div className="hero-scrim"></div>
            <div className="hero-vignette"></div>
          </div>
        )}

        {/* 点击照片任意位置进入作品详情（渐变背景模式下不拦截点击） */}
        {!compactHero && currentHeroPhoto && (
          <Link
            to={`/photo/${currentHeroPhoto.id}`}
            className="hero-click-layer"
            aria-label={`查看照片：${currentHeroPhoto.title || '未命名作品'}`}
          />
        )}

        <div className="hero-topline">
          <div className="hero-badge">
            <Sparkles size={16} />
            <span>全球交通工具摄影爱好者的专属社区</span>
          </div>
        </div>

        <div className="hero-bottom">
          <motion.div
            className="hero-intro"
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.8, delay: 0.1 }}
          >
            <p className="hero-eyebrow">
              <ImageIcon size={15} />
              TRANS PHOTOS · 交通摄影社区
            </p>

            <h1 className="hero-title">
              {isBanned ? (
                <>
                  {typedTitle.split('').map((ch, i) => {
                    const banText = '封禁'
                    const full = '您已被封禁'
                    const banStart = full.indexOf(banText)
                    const isBanChar = i >= banStart && i < banStart + banText.length
                    return <span key={i} className={isBanChar ? 'ban-text' : ''}>{ch}</span>
                  })}
                  <span className="typing-cursor">|</span>
                </>
              ) : user ? (
                <>
                  {(() => {
                    const prefix = '欢迎回来，'
                    const prefixLen = prefix.length
                    return typedTitle.split('').map((ch, i) => {
                      if (i < prefixLen) {
                        return <span key={i}>{ch}</span>
                      } else {
                        return <span key={i} className="gradient-text">{ch}</span>
                      }
                    })
                  })()}
                  <span className="typing-cursor">|</span>
                </>
              ) : (
                <>
                  {typedTitle.split('').map((ch, i) => {
                    const isGrad = i >= 2 && i < 4
                    return <span key={i} className={isGrad ? 'gradient-text' : ''}>{ch}</span>
                  })}
                  <span className="typing-cursor">|</span>
                </>
              )}
            </h1>

            <p className={`hero-subtitle ${isBanned ? 'ban-subtitle' : ''}`}>
              {isBanned ? banRemaining : typedSubtitle}
            </p>

            <div className="hero-stats">
              <div className="hero-stat">
                <div className="hero-stat-value">{formatNumber(stats.total_photos)}</div>
                <div className="hero-stat-label">精彩照片</div>
              </div>
              <div className="hero-stat-divider"></div>
              <div className="hero-stat">
                <div className="hero-stat-value">{formatNumber(stats.total_photographers)}</div>
                <div className="hero-stat-label">摄影师</div>
              </div>
            </div>
          </motion.div>

          <motion.div
            className="hero-cta"
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.8, delay: 0.25 }}
          >
            {currentHeroPhoto && !compactHero && (
              <Link
                to={`/photo/${currentHeroPhoto.id}`}
                className={`hero-photo-title ${heroTextDark ? 'is-dark' : 'is-light'} ${heroTitleSize}`}
                title="查看这张照片"
              >
                {currentHeroPhoto.title || '未命名作品'}
              </Link>
            )}

            <div className="hero-actions">
              {isBanned ? (
                <Link to="/tickets" className="btn-primary">
                  <Upload size={20} />
                  工单申诉
                </Link>
              ) : (
                <>
                  <Link to="/gallery" className="btn-primary">
                    <Camera size={20} />
                    探索图库
                  </Link>
                  <Link to="/upload" className="btn-secondary">
                    <Upload size={20} />
                    上传作品
                  </Link>
                </>
              )}
            </div>
          </motion.div>
        </div>

        {!compactHero && heroSlides.length > 1 && (
          <div className="hero-dots">
            {heroSlides.map((p, i) => (
              <button
                key={p.id ?? i}
                className={`hero-dot ${i === heroIndex ? 'active' : ''}`}
                onClick={() => setHeroIndex(i)}
                aria-label={`切换到第 ${i + 1} 张精选照片`}
              ></button>
            ))}
          </div>
        )}
      </section>

      {/* Categories */}
      <CategorySection darkMode={darkMode} />

      {/* Featured Photos */}
      <section className="featured-photos">
        <div className="container">
          <div className="section-header">
            <h2>
              <Camera size={24} />
              精选作品
            </h2>
            <Link to="/gallery" className="view-all">
              查看全部 <ChevronRight size={18} />
            </Link>
          </div>

          <div className="photos-grid" style={featuredMode === 'hero' ? { display: 'block' } : undefined}>
            {loading ? (
              Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="photo-card skeleton-card" style={{ borderRadius: '16px', background: 'rgba(255,255,255,0.5)', minHeight: '200px' }}></div>
              ))
            ) : featuredPhotos.length > 0 && featuredMode === 'hero' ? (
              <FeaturedCarousel photos={featuredPhotos} darkMode={darkMode} />
            ) : featuredPhotos.length > 0 ? (
              featuredPhotos.map((photo, index) => (
                <motion.div
                  key={photo.id}
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: index * 0.1 }}
                >
                  <PhotoCard photo={photo} darkMode={darkMode} priority={index < 3} />
                </motion.div>
              ))
            ) : (
              <div className="no-results" style={{ gridColumn: '1 / -1', textAlign: 'center', padding: '60px 20px', opacity: 0.6 }}>
                <Camera size={48} style={{ marginBottom: '12px' }} />
                <p>暂无作品</p>
                <p style={{ fontSize: '14px' }}>成为第一个上传作品的人吧！</p>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* 最近通过 */}
      <section className="recent-approved">
        <div className="container">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: '-80px' }}
            transition={{ duration: 0.6 }}
          >
            <div className="section-header recent-approved-header">
              <h2>
                <BadgeCheck size={24} />
                最近通过
              </h2>
              <Link to="/gallery" className="view-all">
                查看全部 <ChevronRight size={18} />
              </Link>
            </div>

            {recentApproved.length > 0 ? (
              <div className="recent-grid">
                {recentApproved.map((item, index) => (
                  <motion.div
                    key={item.id}
                    initial={{ opacity: 0, y: 16 }}
                    whileInView={{ opacity: 1, y: 0 }}
                    viewport={{ once: true, margin: '-40px' }}
                    transition={{ delay: index * 0.06, duration: 0.4 }}
                  >
                    <Link to={`/photo/${item.id}`} className="recent-card">
                      <div className="recent-thumb">
                        <img
                          src={item.thumbnail_url || item.image_url || item.image_path || item.photo_path}
                          alt={item.title || '照片'}
                          loading="lazy"
                          onError={(e) => { e.currentTarget.style.opacity = '0.15' }}
                        />
                        <span className="recent-check">
                          <BadgeCheck size={13} />
                        </span>
                      </div>
                      <div className="recent-info">
                        <p className="recent-title-line">
                          <span className="recent-author">{item.photographer_name}</span>
                          <span className="recent-of"> 的 </span>
                          <span className="recent-photo-title">《{item.title || '未命名作品'}》</span>
                        </p>
                        <p className="recent-reviewer">
                          由 <span className="recent-reviewer-name">{item.reviewer_name}</span> 审核通过
                        </p>
                        {item.reviewed_at && (
                          <p className="recent-time">
                            <Clock size={12} />
                            {formatRelativeTime(item.reviewed_at)}
                          </p>
                        )}
                      </div>
                    </Link>
                  </motion.div>
                ))}
              </div>
            ) : (
              <div className="recent-empty">
                <BadgeCheck size={40} />
                <p>暂无审核通过的作品</p>
                <p className="recent-empty-sub">审核通过的作品会第一时间展示在这里</p>
              </div>
            )}
          </motion.div>
        </div>
      </section>
    </div>
  )
}

export default Home
