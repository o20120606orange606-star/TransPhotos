import { useState, useEffect, useMemo, useRef } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  ArrowLeft, Send, AlertTriangle, X, Hash, ImagePlus, Check,
  Clock, Sparkles, Loader2, Trash2, Save, Lightbulb
} from 'lucide-react'
import { Plane, Heart, Star, Shield, Moon, Sun, Car, Train, Ship, Bike, Truck, Tag, Bus } from 'lucide-react'
import { useAuth } from '../contexts/AuthContext.jsx'
import RichTextEditor from '../components/RichTextEditor.jsx'
import './Forum.css'
import './Announcements.css'

const iconMap = {
  plane: Plane, car: Car, train: Train, ship: Ship, bike: Bike, truck: Truck,
  sun: Sun, moon: Moon, tag: Tag, bus: Bus, heart: Heart, star: Star, shield: Shield
}

function CatIcon({ name, size = 22 }) {
  const IconComp = iconMap[name] || Tag
  return <IconComp size={size} />
}

function isHtml(str) {
  return typeof str === 'string' && /<[a-z][\s\S]*>/i.test(str)
}

function plainText(html) {
  if (!html) return ''
  if (!isHtml(html)) return html.replace(/\s+/g, ' ').trim()
  const tmp = document.createElement('div')
  tmp.innerHTML = html.replace(/<br\s*\/?>/gi, ' ')
  return (tmp.textContent || tmp.innerText || '').replace(/\s+/g, ' ').trim()
}

const draftKey = (editId) => `transphotos_forum_draft_${editId || 'new'}`

export default function CreatePost({ darkMode }) {
  const { id: editId } = useParams()
  const { user, loading } = useAuth()
  const navigate = useNavigate()
  const token = localStorage.getItem('transphotos_token')

  const [categories, setCategories] = useState([])
  const [selectedCat, setSelectedCat] = useState('')
  const [title, setTitle] = useState('')
  const [content, setContent] = useState('')
  const [tags, setTags] = useState([])
  const [tagInput, setTagInput] = useState('')
  const [files, setFiles] = useState([])
  const [existingAttachments, setExistingAttachments] = useState([])
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [fatalError, setFatalError] = useState('')
  const [loadingPost, setLoadingPost] = useState(!!editId)
  const [isEdit, setIsEdit] = useState(false)
  const [draftRestored, setDraftRestored] = useState(false)
  const [draftSavedAt, setDraftSavedAt] = useState(null)
  const [toast, setToast] = useState('')
  const fileRef = useRef(null)
  const draftTimer = useRef(null)

  const showToast = (msg) => {
    setToast(msg)
    setTimeout(() => setToast(''), 1800)
  }

  useEffect(() => {
    fetch('/api/forum/categories').then(r => r.json()).then(d => {
      if (d.success) setCategories(d.categories || [])
    }).catch(() => {})
  }, [])

  // 编辑模式：加载帖子
  useEffect(() => {
    if (!editId || !token) {
      setLoadingPost(false)
      return
    }
    let cancelled = false
    fetch(`/api/forum/posts/${editId}`, { headers: { Authorization: `Bearer ${token}` } })
      .then(r => r.json())
      .then(d => {
        if (cancelled) return
        if (d.success && d.post) {
          if (d.post.user_id !== user?.id) {
            setFatalError('无权编辑此帖子')
          } else {
            setSelectedCat(String(d.post.category_id))
            setTitle(d.post.title || '')
            setContent(d.post.content || '')
            setTags(Array.isArray(d.post.tags) ? d.post.tags : [])
            setExistingAttachments(Array.isArray(d.post.attachments) ? d.post.attachments : [])
            setIsEdit(true)
          }
        } else {
          setFatalError('帖子不存在或未通过审核')
        }
      })
      .catch(() => setFatalError('加载帖子失败'))
      .finally(() => { if (!cancelled) setLoadingPost(false) })
    return () => { cancelled = true }
  }, [editId, token, user])

  // 新建：恢复草稿
  useEffect(() => {
    if (editId || loadingPost) return
    try {
      const raw = localStorage.getItem(draftKey(null))
      if (!raw) return
      const draft = JSON.parse(raw)
      if (draft && (draft.title || draft.content)) {
        setSelectedCat(draft.category || '')
        setTitle(draft.title || '')
        setContent(draft.content || '')
        setTags(Array.isArray(draft.tags) ? draft.tags : [])
        setDraftRestored(true)
      }
    } catch {}
  }, [editId, loadingPost])

  // 草稿自动保存
  useEffect(() => {
    if (editId || (!title.trim() && !plainText(content))) return
    if (draftTimer.current) clearTimeout(draftTimer.current)
    draftTimer.current = setTimeout(() => {
      try {
        localStorage.setItem(draftKey(null), JSON.stringify({
          category: selectedCat,
          title,
          content,
          tags,
          savedAt: new Date().toISOString()
        }))
        setDraftSavedAt(new Date())
      } catch {}
    }, 900)
    return () => clearTimeout(draftTimer.current)
  }, [editId, selectedCat, title, content, tags])

  const excerpt = useMemo(() => {
    const text = plainText(content)
    return text.length > 140 ? text.slice(0, 140) + '…' : text
  }, [content])

  const addTag = () => {
    const raw = tagInput.trim().replace(/^#+/, '')
    if (!raw) return
    if (tags.length >= 5) { showToast('最多添加 5 个标签'); return }
    if (tags.some(t => t.toLowerCase() === raw.toLowerCase())) { setTagInput(''); return }
    setTags(prev => [...prev, raw.slice(0, 16)])
    setTagInput('')
  }

  const handleTagKey = (e) => {
    if (e.key === 'Enter' || e.key === ',' || e.key === '，') {
      e.preventDefault()
      addTag()
    } else if (e.key === 'Backspace' && !tagInput && tags.length) {
      setTags(prev => prev.slice(0, -1))
    }
  }

  const pickFiles = (e) => {
    const list = Array.from(e.target.files || []).filter(f => f.type.startsWith('image/'))
    if (files.length + list.length > 6) { showToast('最多上传 6 张图片'); e.target.value = ''; return }
    setFiles(prev => [...prev, ...list])
    e.target.value = ''
  }

  const saveDraft = () => {
    try {
      localStorage.setItem(draftKey(null), JSON.stringify({
        category: selectedCat, title, content, tags, savedAt: new Date().toISOString()
      }))
      setDraftSavedAt(new Date())
      showToast('草稿已保存到本地')
    } catch {
      showToast('保存失败，浏览器存储不可用')
    }
  }

  const discardDraft = () => {
    localStorage.removeItem(draftKey(null))
    setDraftRestored(false)
    setTitle('')
    setContent('')
    setTags([])
    setSelectedCat('')
    showToast('已清空草稿')
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')
    if (!selectedCat) { setError('请选择帖子分类'); return }
    if (!title.trim()) { setError('请输入帖子标题'); return }
    if (!plainText(content)) { setError('请输入帖子内容'); return }

    setSubmitting(true)
    try {
      const formData = new FormData()
      formData.append('category_id', selectedCat)
      formData.append('title', title.trim())
      formData.append('content', content)
      formData.append('tags', JSON.stringify(tags))
      files.forEach(f => formData.append('attachments', f))

      const url = isEdit ? `/api/forum/posts/${editId}` : '/api/forum/posts'
      const method = isEdit ? 'PUT' : 'POST'
      const res = await fetch(url, {
        method,
        headers: { Authorization: `Bearer ${token}` },
        body: formData
      })
      const d = await res.json()
      if (d.success) {
        if (!isEdit) localStorage.removeItem(draftKey(null))
        navigate(`/forum/${d.post.id}`, { replace: true, state: { flash: d.message } })
      } else {
        setError(d.error || '操作失败，请重试')
      }
    } catch {
      setError('网络错误，请检查连接后重试')
    } finally {
      setSubmitting(false)
    }
  }

  if (loading || loadingPost) {
    return <div className="forum-page"><div className="forum-loading"><Loader2 size={26} className="spin" /> 正在加载…</div></div>
  }
  if (!user) { navigate('/login'); return null }
  if (fatalError) {
    return <div className="forum-page"><div className="forum-empty forum-empty-lg"><AlertTriangle size={44} /><p>{fatalError}</p><Link to="/forum" className="forum-btn forum-btn-primary">返回论坛</Link></div></div>
  }

  const canSubmit = !!selectedCat && !!title.trim() && !!plainText(content) && !submitting

  return (
    <div className="forum-page">
      <div className="forum-shell forum-shell-editor">
        <main className="forum-main">
          <Link to={isEdit ? `/forum/${editId}` : '/forum'} className="forum-back"><ArrowLeft size={16} /> {isEdit ? '返回帖子' : '返回论坛'}</Link>

          <div className="feditor-head">
            <div>
              <span className="forum-eyebrow">{isEdit ? 'EDIT POST' : 'NEW DISCUSSION'}</span>
              <h1>{isEdit ? '编辑帖子' : '发起新讨论'}</h1>
              <p>{isEdit ? '修改后可能需要重新审核，请耐心等待。' : '一个清晰的标题和具体的描述，会让你的问题更快得到回应。'}</p>
            </div>
            {isEdit && existingAttachments.length > 0 && (
              <span className="feditor-existing"><ImagePlus size={14} /> 已上传 {existingAttachments.length} 张图片</span>
            )}
          </div>

          {draftRestored && !isEdit && (
            <div className="feditor-draft">
              <span><Clock size={14} /> 已恢复上次未发布的草稿</span>
              <button type="button" onClick={discardDraft}><Trash2 size={13} /> 丢弃草稿</button>
            </div>
          )}

          {error && (
            <div className="feditor-error"><AlertTriangle size={16} /> {error}</div>
          )}

          <form className="feditor-card" onSubmit={handleSubmit}>
            <div className="fform-block">
              <label className="fform-label">选择分类 <i>*</i></label>
              <div className="fcat-grid">
                {categories.map(cat => {
                  const active = selectedCat === String(cat.id)
                  return (
                    <button
                      type="button"
                      key={cat.id}
                      className={`fcat-card ${active ? 'active' : ''}`}
                      style={active ? { '--cat-color': cat.color } : undefined}
                      onClick={() => setSelectedCat(String(cat.id))}
                    >
                      <span className="fcat-card-icon" style={{ color: active ? cat.color : undefined }}><CatIcon name={cat.icon} /></span>
                      <span className="fcat-card-name">{cat.name}</span>
                      {active && <span className="fcat-card-check"><Check size={13} /></span>}
                    </button>
                  )
                })}
              </div>
            </div>

            <div className="fform-block">
              <label className="fform-label" htmlFor="post-title">帖子标题 <i>*</i></label>
              <div className="fform-title-wrap">
                <input
                  id="post-title"
                  type="text"
                  value={title}
                  onChange={e => setTitle(e.target.value)}
                  maxLength={100}
                  placeholder="用一句话概括你想讨论的内容…"
                />
                <span className={`fform-count ${title.length > 90 ? 'warn' : ''}`}>{title.length}/100</span>
              </div>
            </div>

            <div className="fform-block">
              <label className="fform-label">正文内容 <i>*</i></label>
              <div className="feditor-rich">
                <RichTextEditor
                  value={content}
                  onChange={setContent}
                  placeholder="分享你的见闻、器材体验、线路攻略或疑问… 可插入图片与格式"
                  token={token}
                  uploadUrl="/api/forum/upload"
                  minHeight={300}
                />
              </div>
            </div>

            <div className="fform-block">
              <label className="fform-label">标签 <small>最多 5 个，帮助他人找到你的帖子</small></label>
              <div className="ftag-editor">
                {tags.map(t => (
                  <span key={t} className="ftag-chip">
                    #{t}
                    <button type="button" onClick={() => setTags(prev => prev.filter(x => x !== t))}><X size={12} /></button>
                  </span>
                ))}
                {tags.length < 5 && (
                  <div className="ftag-input-wrap">
                    <Hash size={14} />
                    <input
                      value={tagInput}
                      onChange={e => setTagInput(e.target.value)}
                      onKeyDown={handleTagKey}
                      onBlur={addTag}
                      placeholder={tags.length ? '继续添加…' : '如：复兴号、城市夜景'}
                      maxLength={16}
                    />
                  </div>
                )}
              </div>
            </div>

            <div className="fform-block">
              <label className="fform-label">图片附件 <small>最多 6 张，作为帖子封面展示</small></label>
              {existingAttachments.length > 0 && (
                <div className="fupload-grid">
                  {existingAttachments.map((att, i) => (
                    <div key={`old-${i}`} className="fupload-item is-existing">
                      <img src={att.url} alt="" />
                      <span>已发布</span>
                    </div>
                  ))}
                </div>
              )}
              <div className="fupload-grid">
                {files.map((f, i) => (
                  <div key={i} className="fupload-item">
                    <img src={URL.createObjectURL(f)} alt="" />
                    <button type="button" onClick={() => setFiles(prev => prev.filter((_, idx) => idx !== i))}><X size={12} /></button>
                  </div>
                ))}
                {files.length < 6 && (
                  <button type="button" className="fupload-add" onClick={() => fileRef.current?.click()}>
                    <ImagePlus size={20} />
                    <span>添加图片</span>
                  </button>
                )}
              </div>
              <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={pickFiles} />
            </div>

            <div className="feditor-foot">
              <div className="feditor-foot-info">
                {draftSavedAt && !isEdit && <span><Clock size={13} /> 草稿自动保存于 {draftSavedAt.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}</span>}
              </div>
              <div className="feditor-foot-actions">
                {!isEdit && (
                  <button type="button" className="forum-btn forum-btn-ghost" onClick={saveDraft}>
                    <Save size={15} /> 存草稿
                  </button>
                )}
                <button type="submit" className="forum-btn forum-btn-primary" disabled={!canSubmit}>
                  {submitting ? <Loader2 size={16} className="spin" /> : <Send size={16} />}
                  {submitting ? '提交中…' : isEdit ? '保存修改' : '发布帖子'}
                </button>
              </div>
            </div>
          </form>
        </main>

        <aside className="forum-side">
          <section className="fside-card">
            <h4><Sparkles size={15} /> 实时预览</h4>
            <div className="fpreview">
              <div className="fpreview-cat">
                {categories.find(c => String(c.id) === selectedCat)?.name || '未选择分类'}
              </div>
              <h5>{title || '你的帖子标题会显示在这里'}</h5>
              <p>{excerpt || '正文摘要会显示在这里，帮助读者快速了解内容。'}</p>
              {tags.length > 0 && <div className="fpreview-tags">{tags.map(t => <span key={t}>#{t}</span>)}</div>}
            </div>
          </section>

          <section className="fside-card">
            <h4><Lightbulb size={15} /> 发布指南</h4>
            <ul className="fguide">
              <li><b>标题具体</b>：说明交通工具、地点或具体问题。</li>
              <li><b>内容完整</b>：附上时间、线路或拍摄参数。</li>
              <li><b>图文并茂</b>：合适的封面图能显著提升阅读量。</li>
              <li><b>善用标签</b>：让同好更容易搜索到你的帖子。</li>
              <li><b>友善交流</b>：尊重他人观点，避免发布广告。</li>
            </ul>
          </section>

          <section className="fside-card fside-rules">
            <h4><Shield size={15} /> 审核说明</h4>
            <p>帖子发布后将进入审核队列，通常在 24 小时内完成。管理员拥有免审核权限的帖子会直接发布。</p>
            <Link to="/rules" className="fside-more">查看社区规则</Link>
          </section>
        </aside>
      </div>

      {toast && <div className="forum-toast">{toast}</div>}
    </div>
  )
}
