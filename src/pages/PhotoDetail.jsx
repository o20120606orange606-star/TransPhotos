import { useState, useEffect, useRef } from 'react'
import { useParams, Link, useNavigate } from 'react-router-dom'
import { motion, AnimatePresence } from 'framer-motion'
import { Heart, MessageCircle, Share2, Download, MapPin, User, Calendar, Camera, Edit3, Trash2, X, ChevronLeft, Send, Check, Image, Plane, Tag, ZoomIn, Move, Database, Play, Loader2 } from 'lucide-react'
import { useAuth } from '../contexts/AuthContext.jsx'
import PhotoAskAi from '../components/ai/PhotoAskAi'
import './PhotoDetail.css'

function PhotoDetail({ darkMode }) {
  const { id } = useParams()
  const navigate = useNavigate()
  const { user, authJsonHeaders } = useAuth()

  // 统一的头像 URL 处理
  const avatarUrl = (avatar) => {
    if (!avatar) return ''
    if (avatar.startsWith('http')) return avatar
    if (avatar.startsWith('/uploads')) return avatar
    return `/uploads/${avatar}`
  }

  // 统一的图片 URL 处理
  const imageUrl = (img) => {
    if (!img) return ''
    if (img.startsWith('http')) return img
    if (img.startsWith('/uploads')) return img
    return `/uploads/${img}`
  }

  const [photo, setPhoto] = useState(null)
  const [loading, setLoading] = useState(true)
  const [imgLoaded, setImgLoaded] = useState(false)
  const [comments, setComments] = useState([])
  const [commentText, setCommentText] = useState('')
  const [commentSubmitting, setCommentSubmitting] = useState(false)
  const [liked, setLiked] = useState(false)
  const [following, setFollowing] = useState(false)
  const [followerCount, setFollowerCount] = useState(0)
  const [editMode, setEditMode] = useState(false)
  const [editForm, setEditForm] = useState({})
  const [editCustomFields, setEditCustomFields] = useState({})
  const [categories, setCategories] = useState([])
  const [editCategoryId, setEditCategoryId] = useState('')
  const [editSubcategoryId, setEditSubcategoryId] = useState('')
  const [viewerOpen, setViewerOpen] = useState(false)
  const [toast, setToast] = useState(null)
  const [databases, setDatabases] = useState([])
  const [selectedDbId, setSelectedDbId] = useState('')
  const [selectedCategoryId, setSelectedCategoryId] = useState('')
  const [currentCategories, setCurrentCategories] = useState([])
  const [categoryPath, setCategoryPath] = useState([])
  const [addToDbMsg, setAddToDbMsg] = useState('')
  const toastTimer = useRef(null)

  // 沉浸式查看器的缩放/平移状态
  const [viewerScale, setViewerScale] = useState(1)
  const [viewerX, setViewerX] = useState(0)
  const [viewerY, setViewerY] = useState(0)
  const isDragging = useRef(false)
  const dragStart = useRef({ x: 0, y: 0, vx: 0, vy: 0 })
  const visitedPhotoIds = useRef(new Set()) // 防止重复访问计数

  useEffect(() => {
    if (!id) return
    // 防止重复访问计数：如果当前photoId已经在本次访问中处理过，则跳过
    if (visitedPhotoIds.current.has(String(id))) {
      // 已经访问过了，但需要确保页面数据正常加载
      const controller = new AbortController()
      setLoading(true)
      fetch(`/api/photos/${id}`, { signal: controller.signal })
        .then(r => r.json())
        .then(data => {
          if (data && data.success) {
            setPhoto(data.photo)
            setLiked(data.photo.is_liked || false)
            setFollowerCount(data.photo.photographer?.followers || 0)
            setEditForm({
              title: data.photo.title || '',
              description: data.photo.description || '',
              registration: data.photo.registration || '',
              airline: data.photo.airline || '',
              aircraft_type: data.photo.aircraft_type || '',
              location: data.photo.location || '',
              camera: data.photo.camera || '',
              lens: data.photo.lens || '',
              settings: data.photo.settings || '',
              date: data.photo.date || '',
              category_id: data.photo.category_id || ''
            })
          }
        })
        .catch(err => {
          if (err.name !== 'AbortError') console.error('加载照片详情失败:', err)
        })
        .finally(() => {
          if (!controller.signal.aborted) setLoading(false)
        })
      return () => controller.abort()
    }

    // 首次访问：添加到已访问集合，防止重复计数（后端已有10分钟冷却机制双重保障）
    visitedPhotoIds.current.add(String(id))

    const controller = new AbortController()
    setLoading(true)
    fetch(`/api/photos/${id}`, {
      signal: controller.signal,
      headers: authJsonHeaders()
    })
      .then(r => r.json())
      .then(data => {
        if (data && data.success) {
          setPhoto(data.photo)
          setLiked(data.photo.is_liked || false)
          setFollowerCount(data.photo.photographer?.followers || 0)
          setEditForm({
            title: data.photo.title || '',
            description: data.photo.description || '',
            registration: data.photo.registration || '',
            airline: data.photo.airline || '',
            aircraft_type: data.photo.aircraft_type || '',
            location: data.photo.location || '',
            camera: data.photo.camera || '',
            lens: data.photo.lens || '',
            settings: data.photo.settings || '',
            date: data.photo.date || '',
            category_id: data.photo.category_id || ''
          })
          setEditCustomFields({
            ...(data.photo.custom_fields || {}),
            ...(data.photo.vehicle_details || {})
          })
          setEditCategoryId(data.photo.category_id || '')
          setEditSubcategoryId(data.photo.subcategory_id || '')
        }
      })
      .catch(err => {
        if (err.name !== 'AbortError') {
          console.error('加载照片详情失败:', err)
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })

    // 加载数据库列表
    fetch('/api/databases', { signal: controller.signal })
      .then(r => r.json())
      .then(data => { if (data && data.success) setDatabases(data.databases || []) })
      .catch(() => {})

    // 加载分类列表
    fetch('/api/categories', { signal: controller.signal })
      .then(r => r.json())
      .then(data => { if (data && data.success) setCategories(data.categories || []) })
      .catch(() => {})

    // 加载评论
    fetch(`/api/photos/${id}/comments`, { signal: controller.signal })
      .then(r => r.ok ? r.json() : null)
      .then(data => { if (data && data.success) setComments(data.comments || []) })
      .catch(() => { /* 静默失败，评论区显示为空 */ })

    return () => controller.abort()
  }, [id])

  // 切换到新照片时重置大图加载状态
  useEffect(() => { setImgLoaded(false) }, [id])

  // photo 加载后，检查关注状态
  useEffect(() => {
    if (photo?.photographer?.id && user) {
      fetch(`/api/users/${photo.photographer.id}/follow-status`, { headers: authJsonHeaders() })
        .then(r => r.json())
        .then(data => { if (data.success) { setFollowing(data.is_following); setFollowerCount(data.follower_count) } })
    }
  }, [photo?.photographer?.id, user])

  const showToast = (msg, type = 'success') => {
    setToast({ msg, type })
    if (toastTimer.current) clearTimeout(toastTimer.current)
    toastTimer.current = setTimeout(() => setToast(null), 2500)
  }

  const handleLike = () => {
    if (!user) return showToast('请先登录', 'error')
    const wasLiked = liked
    const prevLikes = photo?.likes || 0
    setLiked(!wasLiked)
    setPhoto(prev => prev ? { ...prev, likes: wasLiked ? prevLikes - 1 : prevLikes + 1 } : prev)
    fetch(`/api/photos/${id}/like`, { method: 'POST', headers: authJsonHeaders() })
      .then(r => r.json())
      .then(data => {
        if (data.success) {
          setLiked(data.liked)
          setPhoto(prev => prev ? { ...prev, likes: data.likes } : prev)
        } else {
          setLiked(wasLiked)
          setPhoto(prev => prev ? { ...prev, likes: prevLikes } : prev)
          showToast('操作失败', 'error')
        }
      })
      .catch(() => {
        setLiked(wasLiked)
        setPhoto(prev => prev ? { ...prev, likes: prevLikes } : prev)
        showToast('网络错误，请重试', 'error')
      })
  }

  const handleCommentSubmit = async (e) => {
    e.preventDefault()
    if (!user) return showToast('请先登录', 'error')
    const text = commentText.trim()
    if (!text || commentSubmitting) return
    setCommentSubmitting(true)
    try {
      const res = await fetch(`/api/photos/${id}/comments`, {
        method: 'POST',
        headers: authJsonHeaders(),
        body: JSON.stringify({ text })
      })
      if (!res.ok) {
        let errorMsg = '评论失败，请重试'
        try {
          const errData = await res.json()
          if (errData && errData.error) errorMsg = errData.error
        } catch (e) { /* 非 JSON 响应 */ }
        throw new Error(errorMsg)
      }
      const data = await res.json()
      if (data.success) {
        setComments([data.comment, ...comments])
        setPhoto(prev => prev ? { ...prev, comment_count: (prev.comment_count || 0) + 1 } : prev)
        setCommentText('')
        showToast('评论已发布', 'success')
      } else {
        showToast(data.error || '评论失败', 'error')
      }
    } catch (e) {
      showToast(e.message || '网络错误，请重试', 'error')
    } finally {
      setCommentSubmitting(false)
    }
  }

  const handleDeleteComment = async (commentId) => {
    if (!user) return
    try {
      const res = await fetch(`/api/photos/${id}/comments/${commentId}`, {
        method: 'DELETE',
        headers: authJsonHeaders()
      })
      if (!res.ok) throw new Error('删除失败')
      const data = await res.json()
      if (data.success) {
        setComments(comments.filter(c => c.id !== commentId))
        setPhoto(prev => prev ? { ...prev, comment_count: Math.max(0, (prev.comment_count || 0) - 1) } : prev)
        showToast('已删除', 'success')
      } else {
        showToast(data.error || '删除失败', 'error')
      }
    } catch (e) {
      showToast(e.message || '删除失败，请重试', 'error')
    }
  }

  const handleFollow = async () => {
    if (!user) return showToast('请先登录', 'error')
    if (!photo?.photographer?.id) return
    if (photo.photographer.id === user.id) return
    try {
      const res = await fetch(`/api/users/${photo.photographer.id}/follow`, {
        method: 'POST',
        headers: authJsonHeaders()
      })
      if (!res.ok) throw new Error('操作失败')
      const data = await res.json()
      if (data.success) {
        setFollowing(data.is_following)
        setFollowerCount(data.follower_count)
        showToast(data.is_following ? '已关注' : '已取消关注', 'success')
      } else {
        showToast(data.error || '操作失败', 'error')
      }
    } catch (e) {
      showToast(e.message || '网络错误，请重试', 'error')
    }
  }

  const handleShare = async () => {
    const url = window.location.href
    try {
      await navigator.clipboard.writeText(url)
      showToast('链接已复制到剪贴板', 'success')
    } catch (e) {
      showToast('复制失败，可手动复制地址栏链接', 'error')
    }
  }

  const handleDownload = async () => {
    if (!photo?.image_path) return showToast('文件加载中', 'error')
    try {
      const a = document.createElement('a')
      a.href = photo.image_path
      
      const baseName = (photo.registration || photo.title || `file-${photo.id}`)
      const isVideo = photo?.media_type === 'video'
      let ext = '.jpg'
      if (isVideo) {
        const path = photo.image_path || ''
        const videoExt = path.split('.').pop()
        ext = videoExt && videoExt.length < 5 ? '.' + videoExt : '.mp4'
      } else {
        const path = photo.image_path || ''
        const imgExt = path.split('.').pop()
        ext = imgExt && imgExt.length < 5 ? '.' + imgExt : '.jpg'
      }
      a.download = baseName + ext
      a.target = '_blank'
      a.rel = 'noopener noreferrer'
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      showToast('开始下载', 'success')
    } catch (e) {
      showToast('下载失败，请右键另存为', 'error')
    }
  }

  const handleSaveEdit = async () => {
    try {
      const submitData = {
        ...editForm,
        custom_fields: editCustomFields,
        vehicle_details: editCustomFields,
        category_id: editCategoryId,
        subcategory_id: editSubcategoryId
      }
      const res = await fetch(`/api/admin/photos/${id}`, {
        method: 'PUT',
        headers: authJsonHeaders(),
        body: JSON.stringify(submitData)
      })
      const data = await res.json()
      if (data.success) {
        showToast('保存成功', 'success')
        setEditMode(false)
        // 重新加载
        window.location.reload()
      } else {
        showToast(data.error || '保存失败', 'error')
      }
    } catch (e) {
      showToast('网络错误', 'error')
    }
  }

  const handleDeletePhoto = async () => {
    if (!window.confirm('确认删除这张照片？此操作不可撤销')) return
    try {
      const res = await fetch(`/api/admin/photos/${id}`, {
        method: 'DELETE',
        headers: authJsonHeaders()
      })
      const data = await res.json()
      if (data.success) {
        showToast('已删除', 'success')
        setTimeout(() => navigate('/gallery'), 800)
      } else {
        showToast(data.error || '删除失败', 'error')
      }
    } catch (e) {
      showToast('网络错误', 'error')
    }
  }

  const openViewer = () => { setViewerOpen(true); setViewerScale(1); setViewerX(0); setViewerY(0) }
  const closeViewer = () => setViewerOpen(false)

  const onViewerWheel = (e) => {
    e.preventDefault()
    const delta = -e.deltaY * 0.001
    setViewerScale(prev => Math.max(0.3, Math.min(6, prev + delta)))
  }
  const onViewerMouseDown = (e) => {
    isDragging.current = true
    dragStart.current = { x: e.clientX, y: e.clientY, vx: viewerX, vy: viewerY }
  }
  const onViewerMouseMove = (e) => {
    if (!isDragging.current) return
    setViewerX(dragStart.current.vx + (e.clientX - dragStart.current.x))
    setViewerY(dragStart.current.vy + (e.clientY - dragStart.current.y))
  }
  const onViewerMouseUp = () => { isDragging.current = false }
  const onViewerDoubleClick = () => {
    if (viewerScale === 1) setViewerScale(2)
    else { setViewerScale(1); setViewerX(0); setViewerY(0) }
  }

  const isAdmin = user?.role === 'admin' || user?.role === 'superadmin'
  const isOwner = photo?.photographer?.id && user?.id && Number(user.id) === Number(photo.photographer.id)
  const isVideo = photo?.media_type === 'video'
  const fullImageUrl = photo?.image_url || photo?.image_path || ''
  const thumbImageUrl = photo?.thumbnail_url && photo.thumbnail_url !== fullImageUrl ? photo.thumbnail_url : ''

  if (loading) {
    return (
      <div className={`photo-detail ${darkMode ? 'dark' : 'light'}`}>
        <div className="detail-container loading-state">
          <div className="loading-spinner"></div>
          <p>加载中...</p>
        </div>
      </div>
    )
  }

  if (!photo) {
    return (
      <div className={`photo-detail ${darkMode ? 'dark' : 'light'}`}>
        <div className="detail-container">
          <p>照片不存在</p>
          <Link to="/gallery">返回作品集</Link>
        </div>
      </div>
    )
  }

  return (
    <div className={`photo-detail ${darkMode ? 'dark' : 'light'}`}>
      {/* Toast 消息 */}
      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: -20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -20 }}
            className={`photo-toast ${toast.type}`}
          >
            {toast.msg}
          </motion.div>
        )}
      </AnimatePresence>

      <div className="detail-container">
        <div className="detail-main">
          {/* 上方：图片与操作按钮 */}
          <motion.div
            className="image-section"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
          >
            <div className="image-wrapper" onClick={isVideo ? undefined : openViewer} title={isVideo ? "播放视频" : "点击查看大图（可缩放拖动）"}>
              {isVideo ? (
                <video 
                  src={photo.image_url || photo.image_path} 
                  controls 
                  preload="metadata" 
                  playsInline
                  className="detail-video"
                />
              ) : (
                <>
                  {/* 先用缩略图占位，大图以最高优先级加载，加载完成后淡入 */}
                  {thumbImageUrl && (
                    <img
                      className={`detail-thumb ${imgLoaded ? 'is-hidden' : ''}`}
                      src={thumbImageUrl}
                      alt=""
                      aria-hidden="true"
                      draggable="false"
                    />
                  )}
                  <img
                    className={`detail-main-img ${thumbImageUrl ? 'is-overlay' : ''} ${imgLoaded ? 'is-loaded' : ''}`}
                    src={fullImageUrl}
                    alt={photo.title}
                    fetchPriority="high"
                    decoding="async"
                    onLoad={() => setImgLoaded(true)}
                  />
                </>
              )}
              {!isVideo && (
                <div className="image-hover-hint">
                  <ZoomIn size={20} /> <span>点击沉浸式查看</span>
                </div>
              )}
            </div>

            <div className="image-actions">
              <button className={`action-btn ${liked ? 'liked' : ''}`} onClick={handleLike}>
                <Heart size={20} fill={liked ? 'currentColor' : 'none'} />
                <span>{photo.likes || 0}</span>
              </button>
              <button className="action-btn">
                <MessageCircle size={20} />
                <span>{photo.comment_count || 0}</span>
              </button>
              <button className="action-btn" onClick={handleShare}>
                <Share2 size={20} />
                <span>分享</span>
              </button>
              <button className="action-btn" onClick={handleDownload}>
                <Download size={20} />
                <span>下载</span>
              </button>
              {isAdmin && (
                <>
                  <button className={`action-btn ${editMode ? 'active' : ''}`} onClick={() => setEditMode(!editMode)}>
                    <Edit3 size={20} />
                    <span>{editMode ? '取消编辑' : '编辑'}</span>
                  </button>
                  <button className="action-btn danger" onClick={handleDeletePhoto}>
                    <Trash2 size={20} />
                    <span>删除</span>
                  </button>
                  <button className="action-btn" onClick={() => {
                    const panel = document.getElementById('add-to-db-panel')
                    if (panel) panel.scrollIntoView({ behavior: 'smooth', block: 'center' })
                  }} style={{ background: '#6366f1', color: '#fff', borderColor: '#6366f1' }}>
                    <Database size={20} />
                    <span>加入数据库</span>
                  </button>
                </>
              )}
            </div>

            <PhotoAskAi photo={photo} darkMode={darkMode} />
          </motion.div>

          {/* 下方：信息区 */}
          <motion.div
            className="info-section"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.1 }}
          >
            {/* 标题与分类 */}
            <div className="info-card info-title-card">
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '12px' }}>
                {photo.category && (
                  <span className="category-tag" style={{ background: photo.category.color + '20', color: photo.category.color, borderColor: photo.category.color }}>
                    <Tag size={12} /> {photo.category.name}
                  </span>
                )}
                {photo.subcategory && (
                  <span className="category-tag" style={{ background: (photo.subcategory.color || photo.category?.color || '#6366f1') + '20', color: photo.subcategory.color || photo.category?.color || '#6366f1', borderColor: photo.subcategory.color || photo.category?.color || '#6366f1' }}>
                    ↳ {photo.subcategory.name}
                  </span>
                )}
              </div>
              <h1>{photo.title}</h1>
              {photo.description && <p className="photo-desc">{photo.description}</p>}
              <div className="title-stats">
                <div className="title-stat">
                  <Heart size={16} fill="currentColor" />
                  <span>{photo.likes || 0} 点赞</span>
                </div>
                <div className="title-stat">
                  <MessageCircle size={16} />
                  <span>{photo.comment_count || 0} 评论</span>
                </div>
                <div className="title-stat">
                  <User size={16} />
                  <span>{photo.views || 0} 浏览</span>
                </div>
              </div>
            </div>

            {/* 基础信息 - 网格布局 */}
            <div className="info-card photo-info">
              <div className="info-card-header">
                <Plane size={18} />
                <h3>详细信息</h3>
              </div>
              <div className="info-grid">
                {/* 动态自定义字段 */}
                {photo.custom_fields && Object.entries(photo.custom_fields).map(([key, value]) => {
                  if (!value) return null
                  const allFields = [...(photo.category_fields || []), ...((photo.subcategory?.fields) || [])]
                  const fieldConfig = allFields.find(f => f.key === key)
                  const label = fieldConfig?.label || key
                  return (
                    <div key={key} className="info-field">
                      <div className="info-field-label">
                        <Tag size={14} /> {label}
                      </div>
                      <div className="info-field-value">{value}</div>
                    </div>
                  )
                })}
                {/* 兼容旧字段 */}
                {photo.registration && !photo.custom_fields?.registration && (
                  <div className="info-field">
                    <div className="info-field-label">
                      <Image size={14} /> 编号/牌照
                    </div>
                    <div className="info-field-value">{photo.registration}</div>
                  </div>
                )}
                {photo.airline && !photo.custom_fields?.airline && !photo.custom_fields?.brand && (
                  <div className="info-field">
                    <div className="info-field-label">
                      <Plane size={14} /> 品牌/运营商
                    </div>
                    <div className="info-field-value">{photo.airline}</div>
                  </div>
                )}
                {photo.aircraft_type && !photo.custom_fields?.aircraft_type && !photo.custom_fields?.model && (
                  <div className="info-field">
                    <div className="info-field-label">
                      <Plane size={14} /> 型号
                    </div>
                    <div className="info-field-value">{photo.aircraft_type}</div>
                  </div>
                )}
                {photo.location && (
                  <div className="info-field">
                    <div className="info-field-label">
                      <MapPin size={14} /> 地点
                    </div>
                    <div className="info-field-value">{photo.location}</div>
                  </div>
                )}
                {photo.airport && (
                  <div className="info-field">
                    <div className="info-field-label">
                      <MapPin size={14} /> 机场
                    </div>
                    <div className="info-field-value">{photo.airport}</div>
                  </div>
                )}
                {photo.date && (
                  <div className="info-field">
                    <div className="info-field-label">
                      <Calendar size={14} /> 拍摄日期
                    </div>
                    <div className="info-field-value">{photo.date}</div>
                  </div>
                )}
                <div className="info-field">
                  <div className="info-field-label">
                    <User size={14} /> 浏览量
                  </div>
                  <div className="info-field-value highlight">{photo.views || 0} 次</div>
                </div>
              </div>
            </div>

            {/* 拍摄参数 */}
            {(photo.camera || photo.lens || photo.settings) && (
              <div className="info-card photo-params">
                <div className="info-card-header">
                  <Camera size={18} />
                  <h3>拍摄参数</h3>
                </div>
                <div className="info-grid">
                  {photo.camera && (
                    <div className="info-field">
                      <div className="info-field-label">相机</div>
                      <div className="info-field-value">{photo.camera}</div>
                    </div>
                  )}
                  {photo.lens && (
                    <div className="info-field">
                      <div className="info-field-label">镜头</div>
                      <div className="info-field-value">{photo.lens}</div>
                    </div>
                  )}
                  {photo.settings && (
                    <div className="info-field">
                      <div className="info-field-label">曝光参数</div>
                      <div className="info-field-value">{photo.settings}</div>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* 摄影师卡片 */}
            {photo.photographer && (
              <div className="info-card info-photographer">
                <div className="info-card-header">
                  <User size={18} />
                  <h3>摄影师</h3>
                </div>
                <div className="photographer-card">
                  <Link to={`/profile/${photo.photographer.id}`} className="ph-link">
                    <div className="ph-avatar">
                      {photo.photographer.avatar ? (
                        <img src={avatarUrl(photo.photographer.avatar)} alt={photo.photographer.username} />
                      ) : (
                        <User size={28} />
                      )}
                    </div>
                    <div className="ph-info">
                      <span className="ph-name">{photo.photographer.name}</span>
                      <span className="ph-stats">{photo.photographer.photo_count || 0} 作品 · {followerCount} 粉丝</span>
                      {photo.photographer.titles && photo.photographer.titles.length > 0 && (
                        <div className="ph-titles">
                          {photo.photographer.titles.slice(0, 3).map(t => (
                            <span key={t.id} className="title-badge" style={{ background: t.bg_color || '#eef2ff', color: t.text_color || '#4f46e5', borderColor: t.border_color || '#4f46e5' }}>
                              {t.icon} {t.name}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  </Link>
                  {user && !isOwner && (
                    <button className={`follow-btn ${following ? 'following' : ''}`} onClick={handleFollow}>
                      {following ? <Check size={16} /> : null}
                      {following ? '已关注' : '关注'}
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* 加入数据库面板 */}
            {isAdmin && (
              <div id="add-to-db-panel" className="info-card" style={{ borderColor: '#6366f1', borderStyle: 'solid' }}>
                <h3 className="info-card-title"><Database size={16} /> 加入数据库</h3>
                <p style={{ fontSize: '13px', opacity: 0.75, marginBottom: '12px' }}>
                  跳转到数据库管理界面，选择目标层级后添加该照片。
                </p>
                <button 
                  className="action-btn" 
                  onClick={() => navigate('/admin/databases?addPhoto=' + id)}
                  style={{ background: '#6366f1', color: '#fff', border: 'none', width: '100%' }}
                >
                  <Database size={16} /> 去数据库管理添加
                </button>
              </div>
            )}

            {/* 评论区 */}
            <div className="info-card info-comments">
              <div className="info-card-header">
                <MessageCircle size={18} />
                <h3>评论 ({photo.comment_count || 0})</h3>
              </div>
              <div className="comments-body">
                {user ? (
                  <form className="comment-form" onSubmit={handleCommentSubmit}>
                    <div className="comment-avatar-sm">
                      {user.avatar ? <img src={avatarUrl(user.avatar)} alt="" /> : <User size={16} />}
                    </div>
                    <input
                      type="text"
                      placeholder="写下你的评论…"
                      value={commentText}
                      onChange={(e) => setCommentText(e.target.value)}
                      maxLength={500}
                    />
                    <span className="comment-counter">{commentText.length}/500</span>
                    <button
                      type="submit"
                      className="submit-btn"
                      disabled={!commentText.trim() || commentSubmitting}
                      title="发送评论"
                    >
                      {commentSubmitting ? <Loader2 size={18} className="spin-icon" /> : <Send size={18} />}
                    </button>
                  </form>
                ) : (
                  <p className="comment-hint">请 <Link to="/login">登录</Link> 后发表评论</p>
                )}

                <div className="comments-list">
                  {comments.length === 0 ? (
                    <div className="no-comments">
                      <MessageCircle size={28} />
                      <p>还没有评论，快来抢沙发吧～</p>
                    </div>
                  ) : (
                    comments.map(c => (
                      <div key={c.id} className="comment-item">
                        <div className="comment-avatar">
                          {c.avatar ? <img src={avatarUrl(c.avatar)} alt="" /> : <User size={16} />}
                        </div>
                        <div className="comment-content">
                          <div className="comment-head">
                            <span className="comment-user">{c.name}</span>
                            <span className="comment-time">{new Date(c.created_at).toLocaleString('zh-CN')}</span>
                          </div>
                          <p className="comment-text">{c.text}</p>
                        </div>
                        {(user && (c.user_id === user.id || isAdmin)) && (
                          <button className="comment-delete" onClick={() => handleDeleteComment(c.id)} title="删除评论">
                            <Trash2 size={14} />
                          </button>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </motion.div>
        </div>
      </div>

      {/* 编辑模式浮层 */}
      <AnimatePresence>
        {editMode && (
          <motion.div
            className="edit-overlay"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={(e) => { if (e.target === e.currentTarget) setEditMode(false) }}
          >
            <motion.div
              className="edit-panel"
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
            >
              <div className="edit-header">
                <h2><Edit3 size={18} /> 编辑照片信息</h2>
                <button className="close-btn" onClick={() => setEditMode(false)}><X size={20} /></button>
              </div>
              <div className="edit-body">
                <div className="form-row">
                  <label>标题</label>
                  <input type="text" value={editForm.title} onChange={e => setEditForm({...editForm, title: e.target.value})} />
                </div>
                <div className="form-row">
                  <label>描述</label>
                  <textarea value={editForm.description} onChange={e => setEditForm({...editForm, description: e.target.value})} rows={3}></textarea>
                </div>

                {/* 分类选择 */}
                <div className="form-row">
                  <label>一级分类</label>
                  <div className="category-select-small">
                    {categories.map(cat => (
                      <button 
                        key={cat.id} 
                        type="button"
                        className={'cat-btn-small ' + (parseInt(editCategoryId) === cat.id ? 'active' : '')}
                        onClick={() => {
                          setEditCategoryId(cat.id)
                          setEditSubcategoryId('')
                        }}
                        style={parseInt(editCategoryId) === cat.id ? {
                          borderColor: cat.color,
                          background: cat.color + '20',
                          color: cat.color
                        } : {}}
                      >
                        {cat.name}
                      </button>
                    ))}
                  </div>
                </div>

                {/* 二级分类 */}
                {(() => {
                  const selectedCat = categories.find(c => c.id === parseInt(editCategoryId))
                  const subCats = selectedCat?.children || []
                  if (subCats.length === 0) return null
                  return (
                    <div className="form-row">
                      <label style={{ paddingLeft: '20px' }}>
                        <span style={{ display: 'inline-block', width: '20px', marginLeft: '-20px' }}>↳</span>
                        二级分类
                      </label>
                      <div className="category-select-small" style={{ marginLeft: '20px' }}>
                        {subCats.map(sub => (
                          <button 
                            key={sub.id} 
                            type="button"
                            className={'cat-btn-small sub ' + (parseInt(editSubcategoryId) === sub.id ? 'active' : '')}
                            onClick={() => setEditSubcategoryId(sub.id)}
                            style={parseInt(editSubcategoryId) === sub.id ? {
                              borderColor: sub.color || selectedCat.color,
                              background: (sub.color || selectedCat.color) + '20',
                              color: sub.color || selectedCat.color
                            } : {}}
                          >
                            {sub.name}
                          </button>
                        ))}
                      </div>
                    </div>
                  )
                })()}

                {/* 自定义字段 */}
                {(() => {
                  const selectedCat = categories.find(c => c.id === parseInt(editCategoryId))
                  const selectedSub = selectedCat?.children?.find(s => s.id === parseInt(editSubcategoryId))
                  const activeFields = selectedSub?.fields || selectedCat?.fields || []
                  if (activeFields.length === 0) return null
                  return (
                    <div style={{
                      background: 'rgba(99,102,241,0.06)',
                      padding: '14px',
                      borderRadius: '10px',
                      border: '1px dashed #6366f1',
                      marginBottom: '12px'
                    }}>
                      <h4 style={{ margin: '0 0 10px', fontSize: '14px', color: '#6366f1' }}>
                        📋 {selectedSub?.name || selectedCat?.name} 信息
                      </h4>
                      <div className="form-grid">
                        {activeFields.map((f) => (
                          <div key={f.key} className="form-row">
                            <label>
                              {f.label}
                              {f.required && <span style={{ color: '#ef4444' }}> *</span>}
                            </label>
                            {f.type === 'textarea' ? (
                              <textarea
                                placeholder={f.placeholder || ''}
                                value={editCustomFields[f.key] || ''}
                                onChange={(e) => setEditCustomFields({...editCustomFields, [f.key]: e.target.value})}
                                rows={2}
                              />
                            ) : f.type === 'number' ? (
                              <input
                                type="number"
                                placeholder={f.placeholder || ''}
                                value={editCustomFields[f.key] || ''}
                                onChange={(e) => setEditCustomFields({...editCustomFields, [f.key]: e.target.value})}
                              />
                            ) : (
                              <input
                                type="text"
                                placeholder={f.placeholder || ''}
                                value={editCustomFields[f.key] || ''}
                                onChange={(e) => setEditCustomFields({...editCustomFields, [f.key]: e.target.value})}
                              />
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )
                })()}

                <div className="form-grid">
                  <div className="form-row">
                    <label>地点</label>
                    <input type="text" value={editForm.location} onChange={e => setEditForm({...editForm, location: e.target.value})} />
                  </div>
                  <div className="form-row">
                    <label>拍摄日期</label>
                    <input type="date" value={editForm.date} onChange={e => setEditForm({...editForm, date: e.target.value})} />
                  </div>
                  <div className="form-row">
                    <label>相机</label>
                    <input type="text" value={editForm.camera} onChange={e => setEditForm({...editForm, camera: e.target.value})} />
                  </div>
                  <div className="form-row">
                    <label>镜头</label>
                    <input type="text" value={editForm.lens} onChange={e => setEditForm({...editForm, lens: e.target.value})} />
                  </div>
                </div>
                <div className="form-row">
                  <label>参数设置</label>
                  <input type="text" value={editForm.settings} onChange={e => setEditForm({...editForm, settings: e.target.value})} placeholder="如：f/7.1, 1/1000s, ISO 400" />
                </div>
              </div>
              <div className="edit-footer">
                <button className="btn-secondary" onClick={() => setEditMode(false)}>取消</button>
                <button className="btn-primary" onClick={handleSaveEdit}>保存</button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* 沉浸式查看器（仅图片） */}
      <AnimatePresence>
        {viewerOpen && !isVideo && (
          <motion.div
            className="immersive-viewer"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={closeViewer}
            onWheel={onViewerWheel}
            onMouseDown={onViewerMouseDown}
            onMouseMove={onViewerMouseMove}
            onMouseUp={onViewerMouseUp}
            onMouseLeave={onViewerMouseUp}
            onDoubleClick={onViewerDoubleClick}
          >
            <button className="viewer-close" onClick={(e) => { e.stopPropagation(); closeViewer() }}>
              <X size={24} />
            </button>
            <div className="viewer-hint">
              <Move size={14} /> 鼠标拖动 · 滚轮缩放 · 双击切换
            </div>
            <motion.img
              src={photo.image_url || photo.image_path}
              alt={photo.title}
              draggable={false}
              onClick={(e) => e.stopPropagation()}
              style={{
                transform: `translate(${viewerX}px, ${viewerY}px) scale(${viewerScale})`,
                transition: isDragging.current ? 'none' : 'transform 0.1s'
              }}
            />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

export default PhotoDetail
