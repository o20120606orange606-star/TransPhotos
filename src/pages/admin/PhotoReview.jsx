import { useState, useEffect, useRef } from 'react'
import { useParams, useSearchParams, Link, useNavigate } from 'react-router-dom'
import { ArrowLeft, Check, X, Loader2, AlertCircle, User, Calendar, Tag, MapPin, Camera, Eye, MessageSquare, Database, ChevronRight, ChevronLeft, Droplets, HardDrive, CheckCircle2, HelpCircle, Send, ArrowRight, Clock, Folder, FolderOpen, FileArchive, Search } from 'lucide-react'
import WatermarkEditor from '../../components/common/WatermarkEditor.jsx'
import { useAuth } from '../../contexts/AuthContext.jsx'
import './PhotoReview.css'

// 审核向导步骤
const STEPS = [
  { key: 'decide', label: '判断通过', icon: Search },
  { key: 'compress', label: '压缩', icon: FileArchive },
  { key: 'watermark', label: '添加水印', icon: Droplets },
  { key: 'database', label: '加入数据库', icon: Database }
]

function PhotoReview({ darkMode }) {
  const { id } = useParams()
  const [searchParams] = useSearchParams()
  const queueCategoryId = searchParams.get('queue')
  const navigate = useNavigate()
  const { user } = useAuth()
  const token = localStorage.getItem('transphotos_token')
  const [photo, setPhoto] = useState(null)
  const [loading, setLoading] = useState(true)
  const [nextLoading, setNextLoading] = useState(false)
  const [defaultWatermark, setDefaultWatermark] = useState(null)
  const [saving, setSaving] = useState(false)
  const [bgNotice, setBgNotice] = useState('')
  // 防重复提交锁（state 异步更新，连续快速点击仍需 ref 兜底）
  const approvingRef = useRef(false)
  const rejectingRef = useRef(false)
  const [error, setError] = useState('')
  const [databases, setDatabases] = useState([])
  const [selectedDbId, setSelectedDbId] = useState('')
  const [selectedCategoryId, setSelectedCategoryId] = useState('')
  const [categoryPath, setCategoryPath] = useState([])
  const [currentCategories, setCurrentCategories] = useState([])
  const [addToDbMsg, setAddToDbMsg] = useState('')
  const [uploadConfig, setUploadConfig] = useState(null)
  const [enableCompression, setEnableCompression] = useState(true)
  const [imageCompressionQuality, setImageCompressionQuality] = useState(80)
  const [videoCompressionQuality, setVideoCompressionQuality] = useState('medium')
  const [compressionTask, setCompressionTask] = useState(null)
  const [showRejectModal, setShowRejectModal] = useState(false)
  const [rejectReason, setRejectReason] = useState('')

  // 向导状态：decision 'pending' | 'approved' | 'rejected'，watermarkMode 沿用用户水印 | 重新编辑
  const [step, setStep] = useState('decide')
  const [decision, setDecision] = useState('pending')

  // 队列模式切换到下一张照片时，重置向导状态
  useEffect(() => {
    approvingRef.current = false
    rejectingRef.current = false
    setStep('decide')
    setDecision('pending')
    setSaving(false)
    setError('')
    setBgNotice('')
    setAddToDbMsg('')
    setSelectedDbId('')
    setSelectedCategoryId('')
    setCategoryPath([])
    setCurrentCategories([])
    setCompressionTask(null)
    setEnableCompression(true)
    setShowRejectModal(false)
    setRejectReason('')
  }, [id])

  const isSuperAdmin = user?.role === 'superadmin'
  const isVideo = photo?.media_type === 'video'
  const userWatermarked = photo?.watermark_applied === true

  const formatFileSize = (bytes) => {
    if (!bytes) return '未知'
    if (bytes < 1024) return bytes + ' B'
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB'
    if (bytes < 1024 * 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(2) + ' MB'
    return (bytes / (1024 * 1024 * 1024)).toFixed(2) + ' GB'
  }

  const estimateCompressedSize = () => {
    if (!photo?.file_size || !enableCompression) return null
    const originalSize = photo.file_size
    if (isVideo) {
      const ratios = { low: 0.35, medium: 0.55, high: 0.75 }
      return Math.round(originalSize * (ratios[videoCompressionQuality] || 0.55))
    } else {
      const quality = imageCompressionQuality
      let ratio = 0.6
      if (quality >= 90) ratio = 0.85
      else if (quality >= 75) ratio = 0.65
      else if (quality >= 55) ratio = 0.45
      else if (quality >= 30) ratio = 0.3
      else ratio = 0.2
      return Math.round(originalSize * ratio)
    }
  }

  useEffect(() => {
    setLoading(true)
    fetch(`/api/admin/photos/${id}/detail`, {
      headers: { Authorization: `Bearer ${token}` }
    })
      .then(res => res.json())
      .then(data => {
        if (data.success) {
          setPhoto(data.photo)
          // 已审核完毕的照片直接定位到最后一步，避免步骤条状态倒挂
          if (data.photo.status !== 'pending') setStep('database')
        }
        setLoading(false)
      })
      .catch(() => setLoading(false))

    fetch('/api/admin/watermark/config', {
      headers: { Authorization: `Bearer ${token}` }
    })
      .then(res => res.json())
      .then(data => { if (data.success) setDefaultWatermark(data.config) })
      .catch(() => {})

    fetch('/api/databases', { headers: { Authorization: 'Bearer ' + token } })
      .then(r => r.json())
      .then(d => { if (d.success) setDatabases(d.databases || []) })
      .catch(() => {})

    fetch('/api/system/site-config')
      .then(r => r.json())
      .then(data => {
        if (data.success && data.config?.upload) {
          setUploadConfig(data.config.upload)
          if (data.config.upload.imageCompression?.defaultQuality) {
            setImageCompressionQuality(data.config.upload.imageCompression.defaultQuality)
          }
          if (data.config.upload.videoCompression?.defaultQuality) {
            setVideoCompressionQuality(data.config.upload.videoCompression.defaultQuality)
          }
        }
      })
      .catch(() => {})
  }, [id, token])

  // 轮询压缩进度（视频）
  useEffect(() => {
    if (!photo || !isVideo) return
    let interval = null
    const checkCompressionStatus = () => {
      fetch(`/api/admin/photos/${id}/compression-status`, {
        headers: { Authorization: `Bearer ${token}` }
      })
        .then(res => res.json())
        .then(data => {
          if (data.success) {
            setCompressionTask(data.task)
            if (data.photo?.compressed) {
              setPhoto(prev => ({
                ...prev,
                compressed: true,
                file_size: data.photo.file_size,
                original_file_size: data.photo.original_file_size,
                compression_quality: data.photo.compression_quality
              }))
              if (data.task?.status === 'completed' || !data.task) clearInterval(interval)
            }
          }
        })
        .catch(() => {})
    }
    if (photo.status === 'approved' && !photo.compressed) {
      checkCompressionStatus()
      interval = setInterval(checkCompressionStatus, 3000)
    }
    return () => { if (interval) clearInterval(interval) }
  }, [photo?.status, photo?.compressed, isVideo, id, token])

  // 更新照片详情
  const refreshPhoto = () => {
    fetch(`/api/admin/photos/${id}/detail`, { headers: { Authorization: `Bearer ${token}` } })
      .then(res => res.json())
      .then(data => { if (data.success) setPhoto(data.photo) })
      .catch(() => {})
  }

  // 队列模式：审核完当前照片后，继续取该分类的下一张
  const goNextInQueue = () => {
    if (!queueCategoryId) return
    setNextLoading(true)
    fetch(`/api/review/next/${queueCategoryId}?current_id=${id}`, {
      headers: { Authorization: `Bearer ${token}` }
    })
      .then(res => res.json())
      .then(data => {
        if (data.success && data.photo) {
          navigate(`/admin/photos/${data.photo.id}/review?queue=${queueCategoryId}`, { replace: true })
        } else {
          setNextLoading(false)
          navigate('/admin/review')
        }
      })
      .catch(() => { setNextLoading(false); navigate('/admin/review') })
  }

  // 执行审核：通过（含水印与压缩），随后可选加入数据库
  const runApprove = async (watermarkConfig, mode) => {
    // ref 级防重：setSaving 是异步的，连续快速点击时按钮的 disabled 可能来不及生效
    if (approvingRef.current) return
    approvingRef.current = true
    setSaving(true)
    setError('')

    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 180000)
    try {
      const body = { compress: enableCompression }
      if (!isVideo) body.compression_quality = imageCompressionQuality
      if (isVideo) body.video_compression_quality = videoCompressionQuality

      if (mode === 'save') {
        body.watermark = watermarkConfig
      } else {
        body.skip_watermark = true
      }

      const res = await fetch(`/api/admin/photos/${id}/approve`, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: controller.signal
      })
      let data = null
      try { data = await res.json() } catch { data = null }
      if (!res.ok || !data?.success) {
        setError(data?.error || `服务器返回异常（HTTP ${res.status}），请稍后重试`)
        return
      }
      refreshPhoto()
      setDecision('approved')
      setStep('database')
      setBgNotice(data.processing
        ? '已通过，水印/压缩正在后台处理，你可以继续审核下一张照片'
        : '')
    } catch (e) {
      if (e.name === 'AbortError') {
        setError('处理超时（水印/压缩耗时过长）。请勿重复提交，稍后刷新本页确认该照片状态')
      } else {
        setError('网络错误，请重试')
      }
    } finally {
      clearTimeout(timer)
      approvingRef.current = false
      setSaving(false)
    }
  }

  // 拒绝
  const handleReject = () => { setRejectReason(''); setShowRejectModal(true) }
  const confirmReject = () => {
    if (rejectingRef.current) return
    if (!rejectReason.trim()) { setError('请填写拒绝理由'); return }
    rejectingRef.current = true
    setSaving(true)
    setError('')
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 30000)
    fetch(`/api/admin/photos/${id}/reject`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ reason: rejectReason.trim() }),
      signal: controller.signal
    })
      .then(res => res.json().then(d => ({ ok: res.ok, d })))
      .then(({ ok, d }) => {
        if (d.success) { setShowRejectModal(false); queueCategoryId ? goNextInQueue() : navigate('/admin/photos') }
        else setError(d.error || '操作失败')
      })
      .catch((e) => {
        setError(e.name === 'AbortError' ? '操作超时，请稍后重试' : '网络错误，请重试')
      })
      .finally(() => {
        clearTimeout(timer)
        rejectingRef.current = false
        setSaving(false)
      })
  }

  // 判断是否允许跳过水印直接通过
  const canSkipWatermark = () => {
    if (isVideo) return true
    if (isSuperAdmin) return true
    // 用户自己已打水印，普通管理员可沿用其水印而无需重新绘制
    if (userWatermarked) return true
    return false
  }

  // ===== 第 4 步：数据库（文件管理器式浏览） =====
  const fmDbName = () => {
    const db = (databases || []).find(d => String(d.id) === String(selectedDbId))
    return db ? db.name : '数据库'
  }

  const fmPathNames = () => fmDbName() + categoryPath.map(c => ' / ' + c.name)

  const loadFmCategories = (dbId, parentId = null) => {
    const url = '/api/databases/' + dbId + '/categories' + (parentId ? '?parent_id=' + parentId : '')
    fetch(url, { headers: { Authorization: 'Bearer ' + token } })
      .then(r => r.json())
      .then(d => { if (d.success) setCurrentCategories(d.categories || []) })
      .catch(() => {})
  }

  const fmBackToDbList = () => {
    setSelectedDbId('')
    setSelectedCategoryId(null)
    setCategoryPath([])
    setCurrentCategories([])
  }

  const fmEnterDb = (dbId) => {
    setSelectedDbId(dbId)
    setSelectedCategoryId(null)
    setCategoryPath([])
    loadFmCategories(dbId)
  }

  const fmEnterCat = (cat) => {
    setCategoryPath(prev => [...prev, { id: cat.id, name: cat.name }])
    setSelectedCategoryId(cat.id)
    loadFmCategories(selectedDbId, cat.id)
  }

  // 跳转到路径中的某一层（-1 表示数据库根目录）
  const fmOpenPath = (idx) => {
    if (idx < 0) {
      setCategoryPath([])
      setSelectedCategoryId(null)
      loadFmCategories(selectedDbId)
    } else {
      const newPath = categoryPath.slice(0, idx + 1)
      setCategoryPath(newPath)
      setSelectedCategoryId(newPath[newPath.length - 1].id)
      loadFmCategories(selectedDbId, newPath[newPath.length - 1].id)
    }
  }

  const fmUp = () => {
    if (categoryPath.length === 0) fmBackToDbList()
    else fmOpenPath(categoryPath.length - 2)
  }

  // 把照片加入“当前位置”（根目录或当前打开的分类）
  const fmAddHere = () => {
    if (!selectedDbId) {
      setAddToDbMsg('⚠️ 请先进入一个数据库')
      setTimeout(() => setAddToDbMsg(''), 2500)
      return
    }
    const doAdd = async () => {
      setAddToDbMsg('正在入库...')
      try {
        const res = await fetch('/api/admin/databases/' + selectedDbId + '/add-photo', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + token },
          body: JSON.stringify({ photo_id: photo.id, db_category_id: selectedCategoryId || null, vehicle_details: photo.vehicle_details })
        })
        const data = await res.json()
        setAddToDbMsg(data.success ? '✅ 已加入「' + fmPathNames() + '」！' : '❌ ' + (data.error || '添加失败'))
      } catch (e) { setAddToDbMsg('❌ 网络错误') }
      setTimeout(() => setAddToDbMsg(''), 3500)
    }
    doAdd()
  }

  if (loading) {
    return (
      <div className="review-container">
        <div className="review-loading"><Loader2 size={40} style={{ animation: 'spin 1s linear infinite' }} /><p>加载照片详情...</p></div>
      </div>
    )
  }

  if (!photo) {
    return (
      <div className="review-container">
        <div className="review-error"><AlertCircle size={48} /><p>照片不存在或已被删除</p><Link to="/admin/photos" className="back-link">← 返回照片列表</Link></div>
      </div>
    )
  }

  const statusConfig = {
    pending: { label: '待审核', color: '#f59e0b', bg: 'rgba(245, 158, 11, 0.1)' },
    approved: { label: '已通过', color: '#10b981', bg: 'rgba(16, 185, 129, 0.1)' },
    rejected: { label: '已拒绝', color: '#ef4444', bg: 'rgba(239, 68, 68, 0.1)' }
  }
  const status = statusConfig[photo.status] || statusConfig.pending
  const isReviewed = photo.status !== 'pending'
  const stepIndex = STEPS.findIndex(s => s.key === step)

  return (
    <div className={`review-container ${darkMode ? 'dark' : 'light'}`}>
      {/* 顶部导航 */}
      <div className="review-header">
        {queueCategoryId ? (
          <Link to="/admin/review" className="back-btn"><ArrowLeft size={18} /> 返回审核中心</Link>
        ) : (
          <Link to="/admin/photos" className="back-btn"><ArrowLeft size={18} /> 返回照片列表</Link>
        )}
        <div className="review-status" style={{ color: status.color, background: status.bg }}>{status.label}</div>
      </div>

      {error && (<div className="review-error-msg"><AlertCircle size={18} /> {error}</div>)}
      {bgNotice && (<div className="rvw-bg-notice"><Loader2 size={16} style={{ animation: 'spin 1s linear infinite' }} /> {bgNotice}</div>)}

      {/* 步骤条 */}
      <div className="rvw-steps">
        {STEPS.map((s, i) => {
          const StepIcon = s.icon
          const isActive = s.key === step
          const isDone = isReviewed || i < stepIndex
          const disabled = !isReviewed && i > stepIndex
          return (
            <button
              key={s.key}
              type="button"
              className={'rvw-step ' + (isActive ? 'active' : '') + (isDone && !isActive ? 'done' : '') + (disabled ? 'disabled' : '')}
              onClick={() => { if (!disabled) setStep(s.key) }}
              disabled={disabled}
            >
              <span className="rvw-step-ind">{isDone && !isActive ? <Check size={15} /> : <StepIcon size={15} />}</span>
              <span className="rvw-step-label">{s.label}</span>
              {i < STEPS.length - 1 && <span className="rvw-step-line" />}
            </button>
          )
        })}
      </div>

      {/* ===== 第一步：判断通不通过 ===== */}
      {step === 'decide' && (
        <div className="rvw-card">
          <div className="rvw-card-head">
            <span className="rvw-card-icon"><CheckCircle2 size={18} /></span>
            <div>
              <h2>判断是否通过</h2>
              <p>查看照片信息，决定是否允许通过审核。</p>
            </div>
            <span className="rvw-card-step">第 1 步 / 共 4 步</span>
          </div>

          <div className="rvw-decide-body">
            <div className="rvw-photo-col">
              <div className="rvw-photo">
                {photo.image_url || photo.image_path ? (
                  isVideo ? (
                    <video src={photo.image_url || photo.image_path} controls preload="metadata" playsInline className="rvw-video" />
                  ) : (
                    <img src={photo.image_url || photo.image_path} alt={photo.title} className="rvw-img" />
                  )
                ) : (
                  <div className="rvw-img-ph"><Camera size={80} /><p>文件无法加载</p></div>
                )}
                {userWatermarked && !isReviewed && !isVideo && (
                  <div className="rvw-wm-badge"><Droplets size={14} /> 用户已打水印</div>
                )}
              </div>
            </div>

            <div className="rvw-info-col">
              <div className="rvw-info-block">
                <h3 className="rvw-block-title">{photo.title || '未命名'}</h3>
                {photo.description && <p className="rvw-desc">{photo.description}</p>}
              </div>

              <div className="rvw-grid">
                <div className="rvw-cell"><span className="rvw-label"><User size={12} /> 上传者</span><b>{photo.username}</b></div>
                {photo.location && <div className="rvw-cell"><span className="rvw-label"><MapPin size={12} /> 地点</span><b>{photo.location}</b></div>}
                {photo.category_name && <div className="rvw-cell"><span className="rvw-label"><Tag size={12} /> 分类</span><b>{photo.category_name}</b></div>}
                {photo.date && <div className="rvw-cell"><span className="rvw-label"><Calendar size={12} /> 日期</span><b>{photo.date}</b></div>}
                <div className="rvw-cell"><span className="rvw-label"><Eye size={12} /> 大小</span><b>{formatFileSize(photo.file_size)}</b></div>
                <div className="rvw-cell"><span className="rvw-label"><MessageSquare size={12} /> 评论</span><b>{photo.comments_count || 0}</b></div>
              </div>

              {photo.vehicle_details && Object.keys(photo.vehicle_details).length > 0 && (
                <div className="rvw-details">
                  <span className="rvw-label">📋 详细信息</span>
                  <div className="rvw-detail-grid">
                    {Object.entries(photo.vehicle_details).map(([k, v]) => (
                      v && <span key={k}><strong>{k}:</strong> {String(v)}</span>
                    ))}
                  </div>
                </div>
              )}

              <div className="rvw-decide-actions">
                {!isReviewed ? (
                  <>
                    <button className="rvw-btn rvw-btn-approve" onClick={() => { setDecision('approved'); setStep('compress') }} disabled={saving}>
                      <Check size={18} /> 通过
                    </button>
                    <button className="rvw-btn rvw-btn-reject" onClick={handleReject} disabled={saving}>
                      <X size={18} /> 拒绝
                    </button>
                  </>
                ) : (
                  <div className="rvw-reviewed-note">该照片已于 {new Date(photo.reviewed_at).toLocaleString('zh-CN')} 审核完毕</div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ===== 第二步：压缩 ===== */}
      {step === 'compress' && (
        <div className="rvw-card">
          <div className="rvw-card-head">
            <span className="rvw-card-icon"><Database size={18} /></span>
            <div>
              <h2>压缩设置</h2>
              <p>通过后自动压缩，节省服务器空间。</p>
            </div>
            <span className="rvw-card-step">第 2 步 / 共 4 步</span>
          </div>

          <div className="rvw-compress-body">
            <div className="rvw-compress-toggle">
              <div>
                <b>{enableCompression ? '开启压缩' : '关闭压缩'}</b>
                <p>{enableCompression ? '审核通过后自动压缩文件' : '审核通过后保持原始文件'}</p>
              </div>
              <span className={`sys-toggle ${enableCompression ? 'on' : 'off'}`} onClick={() => setEnableCompression(!enableCompression)}>
                {enableCompression ? '开启' : '关闭'}
              </span>
            </div>

            <div className="file-size-info">
              <div className="file-size-item">
                <span className="file-size-label">原始大小</span>
                <span className="file-size-value">{formatFileSize(photo.file_size)}</span>
              </div>
              <div className="file-size-item">
                <span className="file-size-label">压缩后</span>
                <span className="file-size-value">
                  {enableCompression ? (
                    <>
                      <span style={{ color: '#059669' }}>约 {formatFileSize(estimateCompressedSize())}</span>
                      {photo.file_size > 0 && estimateCompressedSize() > 0 && (
                        <span className="size-estimate">预计节省 {((1 - estimateCompressedSize() / photo.file_size) * 100).toFixed(0)}%</span>
                      )}
                    </>
                  ) : (
                    <span style={{ opacity: 0.6, fontSize: '13px', fontWeight: 400 }}>未开启压缩</span>
                  )}
                </span>
              </div>
            </div>

            {!isVideo && enableCompression && uploadConfig?.imageCompression?.enabled !== false && (
              <div className="compression-quality-selector">
                <span className="compression-label">图片压缩质量</span>
                <div className="compression-options">
                  {[
                    { value: 95, label: '高质量', desc: '文件较大' },
                    { value: 80, label: '标准', desc: '推荐' },
                    { value: 60, label: '紧凑', desc: '文件较小' },
                    { value: 40, label: '极小', desc: '最省空间' }
                  ].map(opt => (
                    <button key={opt.value} type="button"
                      className={`compression-option ${imageCompressionQuality === opt.value ? 'active' : ''}`}
                      onClick={() => setImageCompressionQuality(opt.value)}>
                      <span className="compression-option-label">{opt.label}</span>
                      <span className="compression-option-desc">{opt.desc}</span>
                    </button>
                  ))}
                </div>
                <div className="compression-slider">
                  <span>质量: {imageCompressionQuality}%</span>
                  <input type="range" min="10" max="100" value={imageCompressionQuality} onChange={(e) => setImageCompressionQuality(parseInt(e.target.value))} />
                </div>
              </div>
            )}

            {isVideo && enableCompression && uploadConfig?.videoCompression?.enabled === true && (
              <div className="compression-quality-selector">
                <span className="compression-label">视频压缩质量</span>
                <div className="compression-options">
                  {[
                    { value: 'low', label: '省空间', desc: '480p' },
                    { value: 'medium', label: '标准', desc: '720p 推荐' },
                    { value: 'high', label: '高质量', desc: '1080p' }
                  ].map(opt => (
                    <button key={opt.value} type="button"
                      className={`compression-option ${videoCompressionQuality === opt.value ? 'active' : ''}`}
                      onClick={() => setVideoCompressionQuality(opt.value)}>
                      <span className="compression-option-label">{opt.label}</span>
                      <span className="compression-option-desc">{opt.desc}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="rvw-card-actions">
            <button className="rvw-btn rvw-btn-ghost" onClick={() => setStep('decide')} disabled={saving}><ChevronLeft size={16} /> 上一步</button>
            <button className="rvw-btn rvw-btn-primary" onClick={() => setStep('watermark')} disabled={saving}>下一步：添加水印 <ChevronRight size={16} /></button>
          </div>
        </div>
      )}

      {/* ===== 第三步：添加水印 ===== */}
      {step === 'watermark' && (
        <div className="rvw-card">
          <div className="rvw-card-head">
            <span className="rvw-card-icon"><Droplets size={18} /></span>
            <div>
              <h2>添加水印</h2>
              <p>{userWatermarked ? '用户已自行打水印，可沿用或重新编辑。' : '为照片添加水印后通过审核。'}</p>
            </div>
            <span className="rvw-card-step">第 3 步 / 共 4 步</span>
          </div>

          {isVideo ? (
            <div className="rvw-video-wm-note">
              <HardDrive size={20} /><span>视频无需添加水印，可直接通过。</span>
            </div>
          ) : userWatermarked ? (
            <div className="rvw-keep-wm">
              <CheckCircle2 size={20} />
              <div className="rvw-keep-wm-text">
                <b>该照片已由用户自行打上水印</b>
                <p>为避免双重水印，管理员不再重复添加，直接通过即可。</p>
              </div>
            </div>
          ) : (
            <div className="rvw-keep-wm">
              <HelpCircle size={20} />
              <div className="rvw-keep-wm-text">
                <b>为照片添加水印</b>
                <p>在下方调整水印的文字、大小、方向、颜色与位置。</p>
              </div>
            </div>
          )}

          {/* 图片：开始编辑水印（仅无用户水印时可编辑） */}
          {!isVideo && !userWatermarked && (
            <div className="rvw-editor-wrap">
              <WatermarkEditor
                imageUrl={photo.image_url || photo.image_path}
                initialConfig={photo.watermark || defaultWatermark}
                onSave={(cfg) => runApprove(cfg, 'save')}
                onCancel={() => setStep('compress')}
                darkMode={darkMode}
              />
              {canSkipWatermark() && (
                <div className="rvw-skip-wm">
                  <span>无需添加水印？</span>
                  <button className="rvw-skip-btn" onClick={() => runApprove(null, 'skip')} disabled={saving}>
                    直接通过（不加水印）
                  </button>
                </div>
              )}
            </div>
          )}

          {/* 用户已打水印：直接通过，不再叠加 */}
          {!isVideo && userWatermarked && (
            <div className="rvw-card-actions">
              <button className="rvw-btn rvw-btn-ghost" onClick={() => setStep('compress')} disabled={saving}><ChevronLeft size={16} /> 上一步</button>
              <button className="rvw-btn rvw-btn-primary" onClick={() => runApprove(null, 'skip')} disabled={saving}>
                {saving ? <><Loader2 size={16} style={{ animation: 'spin 1s linear infinite' }} /> 处理中，请勿重复点击…</> : <>通过（沿用水印） <Send size={16} /></>}
              </button>
            </div>
          )}

          {/* 视频：不需水印，直接通过 */}
          {isVideo && (
            <div className="rvw-card-actions">
              <button className="rvw-btn rvw-btn-ghost" onClick={() => setStep('compress')} disabled={saving}><ChevronLeft size={16} /> 上一步</button>
              <button className="rvw-btn rvw-btn-primary" onClick={() => runApprove(null, 'skip')} disabled={saving}>
                {saving ? <><Loader2 size={16} style={{ animation: 'spin 1s linear infinite' }} /> 处理中，请勿重复点击…</> : <>直接通过 <Send size={16} /></>}
              </button>
            </div>
          )}
        </div>
      )}

      {/* ===== 第四步：选择加入数据库 ===== */}
      {step === 'database' && (
        <div className="rvw-card">
          <div className="rvw-card-head">
            <span className="rvw-card-icon"><Database size={18} /></span>
            <div>
              <h2>加入数据库</h2>
              <p>可选步骤，将照片作为权威条目收录到数据库中。（可跳过）</p>
            </div>
            <span className="rvw-card-step">第 4 步 / 共 4 步</span>
          </div>

          <div className="rvw-db-body">
            <div className="rvw-fm">
              {/* 地址栏 */}
              <div className="rvw-fm-bar">
                {!selectedDbId ? (
                  <div className="rvw-fm-crumb"><HardDrive size={15} /> 请选择一个数据库</div>
                ) : (
                  <>
                    <div className="rvw-fm-crumb">
                      <span className="rvw-fm-crumb-link" onClick={fmBackToDbList}><Database size={14} /> 数据库列表</span>
                      <ChevronRight size={12} className="rvw-fm-crumb-sep" />
                      <span
                        className={'rvw-fm-crumb-link' + (categoryPath.length === 0 ? ' current' : '')}
                        onClick={() => { if (categoryPath.length > 0) fmOpenPath(-1) }}
                      >
                        <Folder size={14} /> {fmDbName()}
                      </span>
                      {categoryPath.map((cat, idx) => (
                        <span key={cat.id} className="rvw-fm-crumb-seg">
                          <ChevronRight size={12} className="rvw-fm-crumb-sep" />
                          <span
                            className={'rvw-fm-crumb-link' + (idx === categoryPath.length - 1 ? ' current' : '')}
                            onClick={() => { if (idx < categoryPath.length - 1) fmOpenPath(idx) }}
                          >
                            <Folder size={14} /> {cat.name}
                          </span>
                        </span>
                      ))}
                    </div>
                    <button type="button" className="rvw-fm-up" onClick={fmUp} disabled={saving}>
                      <ArrowLeft size={14} /> {categoryPath.length === 0 ? '换数据库' : '上一级'}
                    </button>
                  </>
                )}
              </div>

              {/* 文件夹网格 */}
              <div className="rvw-fm-grid">
                {!selectedDbId ? (
                  (databases || []).length === 0 ? (
                    <div className="rvw-fm-empty"><Database size={32} /><p>暂无可用数据库</p></div>
                  ) : (
                    databases.map(db => (
                      <button key={db.id} type="button" className="rvw-fm-item" onClick={() => fmEnterDb(db.id)}>
                        <span className="rvw-fm-icon db"><Database size={26} /></span>
                        <span className="rvw-fm-name">{db.name}</span>
                        {db.description && <span className="rvw-fm-desc">{db.description}</span>}
                      </button>
                    ))
                  )
                ) : (
                  currentCategories.length === 0 ? (
                    <div className="rvw-fm-empty"><FolderOpen size={32} /><p>此位置下没有子分类</p><span>可直接点击下方「加入当前位置」</span></div>
                  ) : (
                    currentCategories.map(cat => (
                      <button key={cat.id} type="button" className="rvw-fm-item" onClick={() => fmEnterCat(cat)}>
                        <span className="rvw-fm-icon"><Folder size={26} /></span>
                        <span className="rvw-fm-name">{cat.name}</span>
                      </button>
                    ))
                  )
                )}
              </div>

              {/* 当前位置 */}
              <div className="rvw-fm-status">
                <FolderOpen size={14} /> 当前位置：{selectedDbId ? fmPathNames() : '未选择（请先进入一个数据库）'}
              </div>
            </div>

            <div className="rvw-db-actions">
              <button className="rvw-btn rvw-btn-ghost" onClick={() => setStep('watermark')} disabled={saving}><ChevronLeft size={16} /> 上一步</button>
              <button className="rvw-btn rvw-btn-primary" onClick={fmAddHere} disabled={saving || !selectedDbId}>
                <Database size={16} /> 加入当前位置
              </button>
            </div>
            {addToDbMsg && <div className="rvw-db-msg">{addToDbMsg}</div>}

            {isReviewed && (
              <div className="rvw-reviewed-note" style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 8, alignItems: 'center' }}>
                {queueCategoryId ? (
                  <button className="rvw-btn rvw-btn-primary" onClick={goNextInQueue} disabled={nextLoading}>
                    {nextLoading ? (<><Loader2 size={16} style={{ animation: 'spin 1s linear infinite' }} /> 加载中...</>) : (<><ArrowRight size={16} /> 审核下一张</>)}
                  </button>
                ) : null}
                <span>
                  {queueCategoryId ? '队列中已无更多照片时将返回审核中心，或' : '审核已完成，可'}
                  <Link to={queueCategoryId ? '/admin/review' : `/admin/photos/${id}`} className="rvw-anchor">
                    {queueCategoryId ? '返回审核中心' : '返回查看'}
                  </Link>
                  {!queueCategoryId && <>或<Link to="/admin/photos" className="rvw-anchor">继续审核其他照片 →</Link></>}
                </span>
              </div>
            )}
          </div>
        </div>
      )}

      {/* 拒绝弹窗 */}
      {showRejectModal && (
        <div className="modal-overlay" onClick={() => !saving && setShowRejectModal(false)}>
          <div className="modal-content reject-modal" onClick={e => e.stopPropagation()}>
            <h3>拒绝照片</h3>
            <p className="modal-desc">请填写拒绝理由，用户将看到此理由</p>
            <textarea value={rejectReason} onChange={e => setRejectReason(e.target.value)} placeholder="请输入拒绝理由..." className="reject-reason-input" rows={5} />
            {error && <p className="error-text">{error}</p>}
            <div className="modal-actions">
              <button className="btn-cancel" onClick={() => setShowRejectModal(false)} disabled={saving}>取消</button>
              <button className="btn-confirm btn-reject" onClick={confirmReject} disabled={saving || !rejectReason.trim()}>
                {saving ? (<><Loader2 size={16} style={{ animation: 'spin 1s linear infinite' }} /> 拒绝中...</>) : (<><X size={16} /> 确认拒绝</>)}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export default PhotoReview