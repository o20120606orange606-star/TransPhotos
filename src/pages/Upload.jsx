import { useState, useEffect, useRef } from 'react'
import { useNavigate, useLocation } from 'react-router-dom'
import { motion, AnimatePresence } from 'framer-motion'
import { Upload as UploadIcon, X, Check, AlertCircle, MapPin, Tag, ChevronRight, ChevronLeft, Image as ImageIcon, Clock, Loader2, CheckCircle2, HardDrive, Wrench, Droplet, Send } from 'lucide-react'
import { useAuth } from '../contexts/AuthContext.jsx'
import CanvasWatermark from '../components/common/CanvasWatermark.jsx'
import './Upload.css'

const STEPS = [
  { key: 'photo', label: '选择照片', icon: ImageIcon },
  { key: 'info', label: '填写信息', icon: Wrench },
  { key: 'watermark', label: '打水印', icon: Droplet },
  { key: 'upload', label: '上传', icon: Send }
]

function Upload({ darkMode }) {
  const navigate = useNavigate()
  const location = useLocation()
  const { user, token } = useAuth()
  const [step, setStep] = useState('photo')
  const [photo, setPhoto] = useState(null)          // { file, preview }
  const [uploading, setUploading] = useState(false)
  const [message, setMessage] = useState('')
  const [messageOk, setMessageOk] = useState(false)
  const [categories, setCategories] = useState([])
  const [dragActive, setDragActive] = useState(false)
  const [uploadProgress, setUploadProgress] = useState(0)
  const [uploadConfig, setUploadConfig] = useState(null)
  const [defaultWatermark, setDefaultWatermark] = useState(null)
  const fileInputRef = useRef(null)

  const [activeTab, setActiveTab] = useState('upload')

  // 水印选择：'self' 自己打 | 'admin' 交给管理员
  const [watermarkChoice, setWatermarkChoice] = useState('self')
  const [watermarkConfig, setWatermarkConfig] = useState(null)

  const [formData, setFormData] = useState({
    title: '',
    location: '',
    category_id: '',
    subcategory_id: '',
    description: '',
    custom_fields: {}
  })

  // 排队状态
  const [queueData, setQueueData] = useState(null)
  const [queueLoading, setQueueLoading] = useState(false)

  const fetchQueueStatus = () => {
    if (!token) return
    setQueueLoading(true)
    fetch('/api/photos/queue/status', { headers: { Authorization: `Bearer ${token}` } })
      .then(res => res.json())
      .then(data => { if (data.success) setQueueData(data); setQueueLoading(false) })
      .catch(() => setQueueLoading(false))
  }

  useEffect(() => {
    fetch('/api/categories')
      .then(r => r.json())
      .then(data => { if (data.success) setCategories(data.categories || []) })
      .catch(() => {})

    const fetchConfig = () => {
      fetch('/api/system/site-config', { headers: token ? { Authorization: `Bearer ${token}` } : {} })
        .then(r => r.json())
        .then(data => { if (data.success && data.config?.upload) setUploadConfig(data.config.upload) })
        .catch(() => {})
    }
    fetchConfig()

    // 尝试获取站点默认水印（命中后作为用户端锁定的文字/颜色）
    fetch('/api/admin/watermark/config', { headers: token ? { Authorization: `Bearer ${token}` } : {} })
      .then(r => { if (r.status === 200) return r.json() })
      .then(data => { if (data && data.success) setDefaultWatermark(data.config) })
      .catch(() => {})

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') fetchConfig()
    }
    document.addEventListener('visibilitychange', handleVisibilityChange)
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange)
  }, [location.pathname, token])

  useEffect(() => {
    if (activeTab === 'queue') fetchQueueStatus()
  }, [activeTab, token])

  useEffect(() => {
    if (activeTab !== 'queue') return
    const interval = setInterval(fetchQueueStatus, 30000)
    return () => clearInterval(interval)
  }, [activeTab, token])

  const selectedCategory = categories.find(c => c.id === parseInt(formData.category_id))
  const selectedSubcategory = selectedCategory?.children?.find(s => s.id === parseInt(formData.subcategory_id))
  const activeFields = selectedSubcategory?.fields?.length > 0
    ? selectedSubcategory.fields
    : (selectedCategory?.fields || [])

  const addPhotosFromList = (list) => {
    const hasVideo = list.some(f => f.type.startsWith('video/'))
    if (hasVideo) {
      setMessage('上传流程目前支持图片文件，暂不支持视频')
      setMessageOk(false)
      return
    }
    const file = list[0]
    if (!file) return
    if (photo?.preview) URL.revokeObjectURL(photo.preview)
    setPhoto({
      file,
      preview: URL.createObjectURL(file),
      isVideo: false
    })
    setStep('photo')
    setWatermarkChoice('self')
    setWatermarkConfig(null)
  }

  const handleFileChange = (e) => {
    const files = Array.from(e.target.files).filter(f => f.type.startsWith('image/'))
    if (files.length === 0) {
      setMessage('请选择图片文件（JPG / PNG / WebP 等）')
      setMessageOk(false)
      return
    }
    addPhotosFromList(files)
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  const handleDragEnter = (e) => { e.preventDefault(); e.stopPropagation(); setDragActive(true) }
  const handleDragLeave = (e) => { e.preventDefault(); e.stopPropagation(); setDragActive(false) }
  const handleDragOver = (e) => { e.preventDefault(); e.stopPropagation() }
  const handleDrop = (e) => {
    e.preventDefault(); e.stopPropagation(); setDragActive(false)
    addPhotosFromList(Array.from(e.dataTransfer.files))
  }

  const clearPhoto = () => {
    if (photo?.preview) URL.revokeObjectURL(photo.preview)
    setPhoto(null)
    setStep('photo')
    setWatermarkChoice('self')
    setWatermarkConfig(null)
  }

  const selectCategory = (catId) => {
    const newCatId = parseInt(formData.category_id) === catId ? '' : catId.toString()
    setFormData({ ...formData, category_id: newCatId, subcategory_id: '', custom_fields: {} })
  }
  const selectSubcategory = (subId) => {
    setFormData({
      ...formData,
      subcategory_id: parseInt(formData.subcategory_id) === subId ? '' : subId.toString(),
      custom_fields: {}
    })
  }
  const handleCustomFieldChange = (key, value) => {
    setFormData(prev => ({ ...prev, custom_fields: { ...prev.custom_fields, [key]: value } }))
  }

  const canContinueInfo = () => {
    if (!formData.title.trim()) return '请填写作品标题'
    if (!formData.category_id) return '请选择分类'
    for (const field of activeFields) {
      if (field.required && !formData.custom_fields[field.key]?.trim()) return `请填写「${field.label}」`
    }
    return ''
  }

  const goNext = () => {
    if (step === 'photo') {
      if (!photo) { setMessage('请先选择一张照片'); setMessageOk(false); return }
      setMessage('')
      setStep('info')
    } else if (step === 'info') {
      const err = canContinueInfo()
      if (err) { setMessage(err); setMessageOk(false); return }
      setMessage('')
      setStep('watermark')
    }
  }

  const goBack = () => {
    setMessage('')
    if (step === 'info') setStep('photo')
    else if (step === 'watermark') setStep('info')
    else if (step === 'upload') {
      if (watermarkChoice === 'self') setStep('watermark')
      else setStep('info')
    }
  }

  const handleWatermarkNext = (cfg) => {
    setWatermarkChoice('self')
    setWatermarkConfig(cfg)
    setStep('upload')
  }

  const handleWatermarkSkip = () => {
    setWatermarkChoice('admin')
    setWatermarkConfig(null)
    setStep('upload')
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (!photo) { setMessage('请选择照片'); setMessageOk(false); return }
    setUploading(true)
    setMessage('')
    setUploadProgress(0)

    try {
      const fd = new FormData()
      fd.append('photos', photo.file)
      fd.append('title', formData.title.trim())
      if (formData.description) fd.append('description', formData.description)
      if (formData.location) fd.append('location', formData.location)
      if (formData.category_id) fd.append('category_id', formData.category_id)
      if (formData.subcategory_id) fd.append('subcategory_id', formData.subcategory_id)

      if (watermarkChoice === 'self' && watermarkConfig) {
        fd.append('watermark_config', JSON.stringify(watermarkConfig))
      }

      const fieldsToSend = {}
      Object.entries(formData.custom_fields).forEach(([k, v]) => {
        if (v && String(v).trim()) fieldsToSend[k] = v.trim()
      })
      if (Object.keys(fieldsToSend).length > 0) {
        fd.append('custom_fields', JSON.stringify(fieldsToSend))
      }

      const uploadResult = await new Promise((resolve, reject) => {
        const xhr = new XMLHttpRequest()
        xhr.open('POST', '/api/photos')
        if (token) xhr.setRequestHeader('Authorization', 'Bearer ' + token)
        xhr.upload.onprogress = (e) => {
          if (e.lengthComputable) setUploadProgress((e.loaded / e.total) * 100)
        }
        xhr.onload = () => {
          if (xhr.status >= 200 && xhr.status < 300) {
            try { resolve(JSON.parse(xhr.responseText)) }
            catch { resolve({ success: false, error: '服务器响应格式错误' }) }
          } else {
            try { reject(new Error(JSON.parse(xhr.responseText).error || '上传失败')) }
            catch { reject(new Error('上传失败，状态码: ' + xhr.status)) }
          }
        }
        xhr.onerror = () => reject(new Error('网络错误，无法连接到服务器'))
        xhr.timeout = 600000
        xhr.ontimeout = () => reject(new Error('上传超时，请检查网络后重试'))
        xhr.send(fd)
      })

      if (uploadResult.success) {
        setMessageOk(true)
        setMessage('上传成功！作品已提交审核。' + (watermarkChoice === 'self' ? '已按要求打上水印，管理员将直接审核。' : '您选择了交由管理员处理水印，管理员会在审核时统一添加。'))
        setUploadProgress(100)
        if (photo?.preview) URL.revokeObjectURL(photo.preview)
        setPhoto(null)
        setFormData({ title: '', location: '', category_id: '', subcategory_id: '', description: '', custom_fields: {} })
        setWatermarkChoice('self')
        setWatermarkConfig(null)
        setStep('success')
      } else {
        setMessageOk(false)
        setMessage(uploadResult.error || '上传失败，请稍后重试')
      }
    } catch (err) {
      setMessageOk(false)
      setMessage(err.message || '无法连接到服务器，请检查后端服务是否启动')
    } finally {
      setUploading(false)
    }
  }

  const formatTime = (minutes) => {
    if (!minutes && minutes !== 0) return '计算中...'
    if (minutes < 60) return `约 ${minutes} 分钟`
    const hours = Math.floor(minutes / 60)
    const mins = minutes % 60
    return mins > 0 ? `约 ${hours} 小时 ${mins} 分钟` : `约 ${hours} 小时`
  }

  if (!user) {
    return (
      <div className={'upload-page ' + (darkMode ? 'dark' : 'light')}>
        <div className="upload-container">
          <div className="empty-state" style={{ padding: 80 }}>
            <AlertCircle size={48} />
            <p>请先登录后再上传作品</p>
            <button className="wiz-btn-primary" onClick={() => navigate('/login')}>前往登录</button>
          </div>
        </div>
      </div>
    )
  }

  const stepIndex = STEPS.findIndex(s => s.key === step)

  // 成功页 → 重新开始一次上传
  const resetForNextUpload = () => {
    setMessage('')
    setMessageOk(false)
    setUploadProgress(0)
    setStep('photo')
  }

  return (
    <div className={'upload-page ' + (darkMode ? 'dark' : 'light')}>
      <div className="upload-container">
        {/* 分页标签 */}
        <div className="upload-tabs">
          <button
            className={'upload-tab ' + (activeTab === 'upload' ? 'active' : '')}
            onClick={() => setActiveTab('upload')}
          >
            <UploadIcon size={18} /> 上传作品
          </button>
          <button
            className={'upload-tab ' + (activeTab === 'queue' ? 'active' : '')}
            onClick={() => setActiveTab('queue')}
          >
            <Clock size={18} /> 排队状态
            {queueData?.total_pending > 0 && (<span className="upload-tab-badge">{queueData.total_pending}</span>)}
          </button>
        </div>

        {activeTab === 'upload' && (
          <>
            <motion.div className="upload-header" initial={{ opacity: 0, y: -20 }} animate={{ opacity: 1, y: 0 }}>
              <h1>上传作品</h1>
              <p>按步骤引导，一步步完成作品上传</p>
            </motion.div>

            {/* 步骤条 */}
            <div className="wizard-steps">
              {STEPS.map((s, i) => {
                const StepIcon = s.icon
                const isActive = i === stepIndex
                const isDone = i < stepIndex || step === 'success'
                return (
                  <div key={s.key} className={'wizard-step ' + (isActive ? 'active' : '') + (isDone ? 'done' : '')}>
                    <div className="wizard-step-ind">
                      {isDone ? <Check size={16} /> : <StepIcon size={16} />}
                    </div>
                    <span className="wizard-step-label">{s.label}</span>
                    {i < STEPS.length - 1 && <div className="wizard-step-line" />}
                  </div>
                )
              })}
            </div>

            <form onSubmit={handleSubmit} className="upload-form">
              <AnimatePresence mode="wait">
                {/* ===== 第一步：选择照片 ===== */}
                {step === 'photo' && (
                  <motion.div key="s-photo" className="wizard-card"
                    initial={{ opacity: 0, x: 30 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -30 }}>
                    <div className="wizard-card-title">
                      <ImageIcon size={20} /> 选择本地照片
                      <span className="wizard-card-step">第 1 步 / 共 4 步</span>
                    </div>

                    {!photo ? (
                      <div
                        className={`upload-dropzone ${dragActive ? 'drag-active' : ''}`}
                        onDragEnter={handleDragEnter}
                        onDragOver={handleDragOver}
                        onDragLeave={handleDragLeave}
                        onDrop={handleDrop}
                      >
                        <input ref={fileInputRef} type="file" id="file-upload" accept="image/*"
                          onChange={handleFileChange} className="file-input" />
                        <label htmlFor="file-upload" className="dropzone-label">
                          <UploadIcon size={48} />
                          <p className="dropzone-text">
                            {dragActive ? '松开鼠标添加照片' : '拖拽图片到这里，或点击选择文件'}
                          </p>
                          <p className="dropzone-hint">
                            支持 JPG、PNG、WebP 等格式，单张不超过 {uploadConfig?.maxImageSizeMB || 20}MB
                          </p>
                        </label>
                      </div>
                    ) : (
                      <div className="wizard-photo-selected">
                        <div className="wizard-photo-preview">
                          <img src={photo.preview} alt="preview" />
                          <button type="button" className="wizard-photo-replace" onClick={() => fileInputRef.current && fileInputRef.current.click()}>
                            <UploadIcon size={16} /> 更换照片
                          </button>
                        </div>
                        <div className="wizard-photo-meta">
                          <span className="wizard-photo-name">{photo.file.name}</span>
                          <span className="wizard-photo-size">{(photo.file.size / 1024 / 1024).toFixed(2)} MB</span>
                        </div>
                      </div>
                    )}
                  </motion.div>
                )}

                {/* ===== 第二步：填写信息 ===== */}
                {step === 'info' && (
                  <motion.div key="s-info" className="wizard-card"
                    initial={{ opacity: 0, x: 30 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -30 }}>
                    <div className="wizard-card-title">
                      <Wrench size={20} /> 填写作品信息
                      <span className="wizard-card-step">第 2 步 / 共 4 步</span>
                    </div>

                    <div className="form-grid">
                      <div className="form-group full-width">
                        <label>作品标题 <span className="required">*</span></label>
                        <input type="text" placeholder="例如：夕阳下的高铁列车" value={formData.title}
                          onChange={(e) => setFormData({ ...formData, title: e.target.value })} required />
                      </div>

                      <div className="form-group full-width">
                        <label><Tag size={14} style={{ verticalAlign: 'middle', marginRight: 4 }} />一级分类 <span className="required">*</span></label>
                        <div className="category-select">
                          {categories.length === 0 ? (
                            <div style={{ opacity: 0.6, fontSize: 14 }}>加载中...</div>
                          ) : (
                            categories.map(cat => (
                              <button key={cat.id} type="button"
                                className={'category-btn ' + (parseInt(formData.category_id) === cat.id ? 'active' : '')}
                                onClick={() => selectCategory(cat.id)}
                                style={parseInt(formData.category_id) === cat.id ? { borderColor: cat.color, background: cat.color + '20', color: cat.color } : {}}>
                                {cat.name}
                                {cat.children?.length > 0 && (<ChevronRight size={14} style={{ marginLeft: 4, opacity: 0.6 }} />)}
                              </button>
                            ))
                          )}
                        </div>
                      </div>

                      {selectedCategory?.children?.length > 0 && (
                        <div className="form-group full-width">
                          <label>二级分类（可选）</label>
                          <div className="category-select" style={{ marginLeft: '20px' }}>
                            {selectedCategory.children.map(sub => (
                              <button key={sub.id} type="button"
                                className={'category-btn sub ' + (parseInt(formData.subcategory_id) === sub.id ? 'active' : '')}
                                onClick={() => selectSubcategory(sub.id)}
                                style={parseInt(formData.subcategory_id) === sub.id ? { borderColor: sub.color || selectedCategory.color, background: (sub.color || selectedCategory.color) + '20', color: sub.color || selectedCategory.color } : {}}>
                                {sub.name}
                                {(sub.fields?.length || 0) > 0 && (
                                  <span style={{ fontSize: '10px', marginLeft: '6px', padding: '1px 5px', borderRadius: '8px', background: 'rgba(139,92,246,0.15)', color: '#8b5cf6' }}>
                                    {sub.fields.length}字段
                                  </span>
                                )}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}

                      {activeFields.length > 0 && (
                        <div className="form-group full-width" style={{
                          background: darkMode ? 'rgba(99,102,241,0.08)' : 'rgba(99,102,241,0.04)',
                          padding: '16px', borderRadius: '10px', border: '1px dashed #6366f1'
                        }}>
                          <h3 style={{ margin: '0 0 12px', fontSize: '15px', color: '#6366f1', display: 'flex', alignItems: 'center', gap: '8px' }}>
                            📋 {selectedSubcategory ? selectedSubcategory.name : selectedCategory?.name} 信息
                            <span style={{ fontSize: '12px', fontWeight: 'normal', opacity: 0.7 }}>
                              （{activeFields.filter(f => f.required).length > 0 ? '带 * 为必填项' : '均为选填'}）
                            </span>
                          </h3>
                          <div className="form-grid" style={{ marginBottom: 0 }}>
                            {activeFields.map((f) => (
                              <div key={f.key} className="form-group">
                                <label>{f.label}{f.required && <span className="required"> *</span>}</label>
                                {f.type === 'textarea' ? (
                                  <textarea placeholder={f.placeholder || ''}
                                    value={formData.custom_fields[f.key] || ''}
                                    onChange={(e) => handleCustomFieldChange(f.key, e.target.value)} rows={2}
                                    style={{ width: '100%', padding: '10px 14px', borderRadius: '8px', border: darkMode ? '1px solid #374151' : '1px solid #e5e7eb', background: darkMode ? '#111827' : '#fff', color: darkMode ? '#fff' : '#000', fontFamily: 'inherit', fontSize: '14px', resize: 'vertical' }} />
                                ) : f.type === 'number' ? (
                                  <input type="number" placeholder={f.placeholder || ''}
                                    value={formData.custom_fields[f.key] || ''}
                                    onChange={(e) => handleCustomFieldChange(f.key, e.target.value)} />
                                ) : (
                                  <input type="text" placeholder={f.placeholder || ''}
                                    value={formData.custom_fields[f.key] || ''}
                                    onChange={(e) => handleCustomFieldChange(f.key, e.target.value)} />
                                )}
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      <div className="form-group">
                        <label><MapPin size={14} style={{ verticalAlign: 'middle', marginRight: 4 }} />拍摄地点</label>
                        <input type="text" placeholder="例如：上海 · 虹桥火车站" value={formData.location}
                          onChange={(e) => setFormData({ ...formData, location: e.target.value })} />
                      </div>

                      <div className="form-group full-width">
                        <label>作品描述</label>
                        <textarea placeholder="描述你的拍摄经历、创作思路..." value={formData.description}
                          onChange={(e) => setFormData({ ...formData, description: e.target.value })} rows={3} />
                      </div>
                    </div>
                  </motion.div>
                )}

                {/* ===== 第三步：打水印 ===== */}
                {step === 'watermark' && (
                  <motion.div key="s-watermark" className="wizard-card"
                    initial={{ opacity: 0, x: 30 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -30 }}>
                    <div className="wizard-card-title">
                      <Droplet size={20} /> 添加水印
                      <span className="wizard-card-step">第 3 步 / 共 4 步</span>
                    </div>
                    <p className="wizard-card-sub">你可以自行调整水印的大小与方向，也可以交给管理员统一处理。</p>

                    <div className="watermark-choice-tabs">
                      <button type="button"
                        className={'wm-choice-tab ' + (watermarkChoice === 'self' ? 'active' : '')}
                        onClick={() => setWatermarkChoice('self')}>
                        <CheckCircle2 size={18} /> 我自己打水印
                      </button>
                      <button type="button"
                        className={'wm-choice-tab ' + (watermarkChoice === 'admin' ? 'active' : '')}
                        onClick={() => setWatermarkChoice('admin')}>
                        <HardDrive size={18} /> 交给管理员处理
                      </button>
                    </div>

                    {watermarkChoice === 'self' && photo && (
                      <div className="wizard-wm-inner">
                        <CanvasWatermark
                          imageSrc={photo.preview}
                          initialConfig={defaultWatermark}
                          defaultText="TransPhotos"
                          onBack={goBack}
                          onNext={handleWatermarkNext}
                          onSkip={handleWatermarkSkip}
                          darkMode={darkMode}
                        />
                      </div>
                    )}

                    {watermarkChoice === 'admin' && (
                      <div className="wizard-admin-handle">
                        <HardDrive size={40} />
                        <h3>交由管理员处理水印</h3>
                        <p>你的照片将进入审核队列，由管理员在审核时统一添加水印并处理。</p>
                        <div className="wizard-actions">
                          <button type="button" className="wiz-btn-primary" onClick={() => setStep('upload')}>
                            下一步 <ChevronRight size={18} />
                          </button>
                        </div>
                      </div>
                    )}
                  </motion.div>
                )}

                {/* ===== 第四步：上传 ===== */}
                {step === 'upload' && (
                  <motion.div key="s-upload" className="wizard-card"
                    initial={{ opacity: 0, x: 30 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -30 }}>
                    <div className="wizard-card-title">
                      <Send size={20} /> 确认并上传
                      <span className="wizard-card-step">第 4 步 / 共 4 步</span>
                    </div>

                    <div className="wizard-review">
                      <div className="wizard-review-preview">
                        {photo && <img src={photo.preview} alt="preview" />}
                      </div>
                      <div className="wizard-review-meta">
                        <div className="wizard-review-row"><span>标题</span><b>{formData.title || '—'}</b></div>
                        <div className="wizard-review-row"><span>分类</span><b>{selectedCategory?.name || '—'}{selectedSubcategory ? ' / ' + selectedSubcategory.name : ''}</b></div>
                        {formData.location && (<div className="wizard-review-row"><span>地点</span><b>{formData.location}</b></div>)}
                        <div className="wizard-review-row"><span>水印</span>
                          <b>{watermarkChoice === 'self' ? '我已打水印' : '交由管理员处理（审核时统一添加）'}</b></div>
                      </div>
                    </div>

                    <div className="upload-tips" style={{ marginTop: 14 }}>
                      <AlertCircle size={18} />
                      <span>提交后将进入审核队列，审核通过后公开显示。</span>
                    </div>

                    {message && (
                      <div style={{
                        padding: 12, borderRadius: 8, marginTop: 12,
                        background: messageOk ? '#dcfce7' : '#fee2e2',
                        color: messageOk ? '#166534' : '#991b1b', fontSize: 14, width: '100%'
                      }}>{message}</div>
                    )}

                    {uploading && (
                      <div className="upload-progress-bar" style={{ marginTop: 12 }}>
                        <div className="upload-progress-fill" style={{ width: uploadProgress + '%' }}></div>
                        <span className="upload-progress-text">正在上传... {Math.round(uploadProgress)}%</span>
                      </div>
                    )}

                    <div className="wizard-actions" style={{ marginTop: 16 }}>
                      <button type="button" className="wiz-btn-ghost" onClick={goBack} disabled={uploading}>
                        <ChevronLeft size={18} /> 上一步
                      </button>
                      <button type="submit" className="wiz-btn-primary" disabled={uploading || !photo}>
                        {uploading ? <>上传中...</> : <><UploadIcon size={20} /> {watermarkChoice === 'self' ? '上传并应用水印' : '上传作品'}</>}
                      </button>
                    </div>
                  </motion.div>
                )}

                {/* ===== 上传成功页 ===== */}
                {step === 'success' && (
                  <motion.div key="s-success" className="wizard-card" style={{ textAlign: 'center', padding: '60px 24px' }}
                    initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.95 }}>
                    <div style={{
                      width: 88, height: 88, borderRadius: '50%', margin: '0 auto 20px',
                      background: 'linear-gradient(135deg, #10b981, #34d399)',
                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                      boxShadow: '0 12px 32px rgba(16, 185, 129, 0.35)'
                    }}>
                      <Check size={44} color="#fff" strokeWidth={3} />
                    </div>
                    <h2 style={{ margin: '0 0 10px', fontSize: 24 }}>上传成功！</h2>
                    <p style={{ color: '#6b7280', margin: '0 auto 6px', maxWidth: 440, lineHeight: 1.6 }}>{message}</p>
                    <p style={{ color: '#9ca3af', fontSize: 13, margin: '0 0 28px' }}>作品已进入审核队列，审核通过后将公开展示</p>
                    <div style={{ display: 'flex', gap: 12, justifyContent: 'center', flexWrap: 'wrap' }}>
                      <button type="button" className="wiz-btn-ghost" onClick={resetForNextUpload}>
                        <UploadIcon size={18} /> 继续上传
                      </button>
                      <button type="button" className="wiz-btn-primary" onClick={() => navigate('/profile')}>
                        <ImageIcon size={18} /> 查看我的作品
                      </button>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              {/* 底部导航（第1、2步） */}
              {(step === 'photo' || step === 'info') && (
                <div className="wizard-actions bottom">
                  {step === 'info' && (
                    <button type="button" className="wiz-btn-ghost" onClick={goBack}><ChevronLeft size={18} /> 上一步</button>
                  )}
                  <button type="button" className="wiz-btn-primary" onClick={goNext} disabled={step === 'photo' && !photo}>
                    下一步 <ChevronRight size={18} />
                  </button>
                </div>
              )}
            </form>
          </>
        )}

        {/* 排队状态界面 */}
        {activeTab === 'queue' && (
          <motion.div className="queue-section" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
            <div className="upload-header">
              <h1>排队状态</h1>
              <p>查看你的作品审核进度</p>
            </div>

            {queueLoading && !queueData ? (
              <div className="queue-loading-state">
                <Loader2 size={32} style={{ animation: 'spin 1s linear infinite', color: '#667eea' }} />
                <span>加载中...</span>
              </div>
            ) : (
              <>
                <div className="queue-overview">
                  <div className="queue-card normal-queue">
                    <div className="queue-card-icon"><Clock size={28} /></div>
                    <div className="queue-card-info">
                      <h3>审核队列</h3>
                      <p className="queue-count">{queueData?.queue_count || 0} 张等待审核</p>
                      <p className="queue-time">预计等待：{formatTime(queueData?.estimated_wait || 0)}</p>
                    </div>
                  </div>
                </div>

                <div className="my-queue-section">
                  <h2>我正在排队的照片</h2>
                  {!queueData?.my_pending_photos || queueData.my_pending_photos.length === 0 ? (
                    <div className="empty-state">
                      <ImageIcon size={48} className="empty-icon" />
                      <p>暂无正在审核的照片</p>
                      <button className="wiz-btn-primary" onClick={() => setActiveTab('upload')}>去上传</button>
                    </div>
                  ) : (
                    <div className="photo-queue-list">
                      {queueData.my_pending_photos.map((photo) => (
                        <div key={photo.id} className="queue-photo-item">
                          <div className="photo-thumb">
                            <img src={photo.image_path || photo.image_url} alt={photo.title} />
                          </div>
                          <div className="photo-info">
                            <h4 className="photo-title">{photo.title || '未命名'}</h4>
                            <p className="photo-status"><span className="normal-label">等待审核</span></p>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}
          </motion.div>
        )}
      </div>
    </div>
  )
}

export default Upload