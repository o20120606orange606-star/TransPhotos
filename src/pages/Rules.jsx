import { useState, useEffect } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { useParams, useNavigate } from 'react-router-dom'
import { BookOpen, FileText, Image, Video, Download, Eye, Clock, ArrowLeft, AlertCircle } from 'lucide-react'
import './Rules.css'

function formatDate(dateStr) {
  const d = new Date(dateStr)
  return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日 ${d.getHours().toString().padStart(2, '0')}:${d.getMinutes().toString().padStart(2, '0')}`
}

export function RuleDetailPage({ darkMode }) {
  const { id } = useParams()
  const navigate = useNavigate()
  const [rule, setRule] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [lightbox, setLightbox] = useState(null)

  useEffect(() => {
    const loadRuleDetail = async () => {
      setLoading(true)
      setError(null)
      try {
        const res = await fetch(`/api/rules/${id}`)
        const data = await res.json()
        if (data.success) {
          setRule(data.rule)
        } else {
          setError(data.message || '加载失败')
        }
      } catch {
        setError('网络错误，请稍后重试')
      }
      setLoading(false)
    }

    loadRuleDetail()
  }, [id])

  const images = rule?.files?.filter(f => f.type === 'image') || []
  const videos = rule?.files?.filter(f => f.type === 'video') || []
  const documents = rule?.files?.filter(f => f.type === 'file') || []

  if (loading) {
    return (
      <div className={`rule-detail-page ${darkMode ? 'dark' : 'light'}`}>
        <div className="rule-detail-container">
          <div className="rule-loading">加载中...</div>
        </div>
      </div>
    )
  }

  if (error || !rule) {
    return (
      <div className={`rule-detail-page ${darkMode ? 'dark' : 'light'}`}>
        <div className="rule-detail-container">
          <button className="back-btn" onClick={() => navigate(-1)}>
            <ArrowLeft size={18} /> 返回
          </button>
          <div className="rule-error">
            <AlertCircle size={48} />
            <p>{error || '规则不存在'}</p>
            <button onClick={() => navigate('/rules')}>返回规则列表</button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className={`rule-detail-page ${darkMode ? 'dark' : 'light'}`}>
      <div className="rule-detail-container">
        <button className="back-btn" onClick={() => navigate('/rules')}>
          <ArrowLeft size={18} /> 返回规则列表
        </button>

        <div className="rule-detail-card">
          <div className="rule-detail-header">
            <div className="rule-category-badge">{rule.category || '未分类'}</div>
            <h1>{rule.title}</h1>
            <div className="rule-meta">
              <span><Clock size={14} /> {formatDate(rule.created_at)}</span>
              <span><Eye size={14} /> {rule.view_count || 0} 次浏览</span>
            </div>
          </div>

          <div className="rule-detail-body">
            <div
              className="rule-content"
              dangerouslySetInnerHTML={{ __html: rule.content }}
              onClick={e => {
                if (e.target.tagName === 'IMG') setLightbox(e.target.src)
              }}
            />

            {videos.length > 0 && (
              <div className="rule-videos">
                <h4><Video size={18} /> 视频资料</h4>
                <div className="video-list">
                  {videos.map((video, i) => (
                    <div key={i} className="video-item">
                      <video controls preload="metadata" playsInline>
                        <source src={video.path} type="video/mp4" />
                        您的浏览器不支持视频播放
                      </video>
                      <div className="video-name">{video.filename}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {images.length > 0 && (
              <div className="rule-images">
                <h4><Image size={18} /> 图片资料</h4>
                <div className="image-grid">
                  {images.map((img, i) => (
                    <img
                      key={i}
                      src={img.path}
                      alt={img.filename}
                      onClick={() => setLightbox(img.path)}
                    />
                  ))}
                </div>
              </div>
            )}

            {documents.length > 0 && (
              <div className="rule-files">
                <h4><FileText size={18} /> 附件下载</h4>
                <div className="file-list">
                  {documents.map((file, i) => (
                    <a key={i} href={file.path} download={file.filename} className="file-item">
                      <FileText size={20} />
                      <div className="file-info">
                        <span className="file-name">{file.filename}</span>
                        <span className="file-size">{(file.size / 1024).toFixed(1)} KB</span>
                      </div>
                      <Download size={18} />
                    </a>
                  ))}
                </div>
              </div>
            )}
          </div>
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

export default function Rules({ darkMode }) {
  const [rules, setRules] = useState([])
  const [loading, setLoading] = useState(true)
  const [activeCategory, setActiveCategory] = useState('all')
  const navigate = useNavigate()

  const categories = [
    { key: 'all', label: '全部' },
    { key: '用户规则', label: '用户规则' },
    { key: '上传规则', label: '上传规则' },
    { key: '社区规则', label: '社区规则' },
    { key: '版权声明', label: '版权声明' },
    { key: '隐私政策', label: '隐私政策' }
  ]

  useEffect(() => {
    loadRules()
  }, [])

  const loadRules = async () => {
    setLoading(true)
    try {
      const res = await fetch('/api/rules')
      const data = await res.json()
      if (data.success) setRules(data.rules)
    } catch {}
    setLoading(false)
  }

  const filteredRules = activeCategory === 'all'
    ? rules
    : rules.filter(r => r.category === activeCategory)

  return (
    <div className={`rules-page ${darkMode ? 'dark' : 'light'}`}>
      <div className="rules-header">
        <div className="rules-header-content">
          <div className="rules-icon">
            <BookOpen size={48} />
          </div>
          <div>
            <h1>网站规则</h1>
            <p>了解社区规范，共建良好环境</p>
          </div>
        </div>
      </div>

      <div className="rules-container">
        <div className="category-tabs">
          {categories.map(cat => (
            <button
              key={cat.key}
              className={`category-tab ${activeCategory === cat.key ? 'active' : ''}`}
              onClick={() => setActiveCategory(cat.key)}
            >
              {cat.label}
            </button>
          ))}
        </div>

        {loading ? (
          <div className="rules-loading">加载中...</div>
        ) : filteredRules.length === 0 ? (
          <div className="rules-empty">
            <div className="empty-icon">📋</div>
            <p>暂无规则</p>
          </div>
        ) : (
          <motion.div className="rules-list" layout>
            <AnimatePresence>
              {filteredRules.map((rule, index) => (
                <motion.div
                  key={rule.id}
                  className="rule-card"
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -20 }}
                  transition={{ duration: 0.3, delay: index * 0.05 }}
                  onClick={() => navigate(`/rules/${rule.id}`)}
                >
                  <div className="rule-card-header">
                    <span className="rule-category">{rule.category || '未分类'}</span>
                    <span className="rule-views">
                      <Eye size={14} /> {rule.view_count || 0}
                    </span>
                  </div>
                  <h3 className="rule-title">{rule.title}</h3>
                  <p className="rule-summary">
                    {rule.content?.replace(/<[^>]*>/g, '').slice(0, 100)}...
                  </p>
                  <div className="rule-card-footer">
                    <span className="rule-date">
                      <Clock size={14} /> {formatDate(rule.created_at)}
                    </span>
                    {rule.files && rule.files.length > 0 && (
                      <span className="rule-files-count">
                        <FileText size={14} /> {rule.files.length} 个附件
                      </span>
                    )}
                  </div>
                </motion.div>
              ))}
            </AnimatePresence>
          </motion.div>
        )}
      </div>
    </div>
  )
}
