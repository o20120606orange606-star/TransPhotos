import { useState, useEffect, useRef, useCallback } from 'react'
import { Link, useParams, useNavigate } from 'react-router-dom'
import {
  ArrowLeft, MessageSquare, Eye, Clock, Send, Trash2, ThumbsUp, Edit3,
  ImagePlus, X, Bookmark, Share2, Pin, Sparkles, Lock, CornerDownRight,
  ChevronLeft, ChevronRight, Loader2, ArrowRight, AlertCircle, Hash, User as UserIcon
} from 'lucide-react'
import { Plane, Heart, Star, Shield, Moon, Sun, Car, Train, Ship, Bike, Truck, Tag, Bus } from 'lucide-react'
import { useAuth } from '../contexts/AuthContext.jsx'
import './Forum.css'

const iconMap = {
  plane: Plane, car: Car, train: Train, ship: Ship, bike: Bike, truck: Truck,
  sun: Sun, moon: Moon, tag: Tag, bus: Bus, heart: Heart, star: Star, shield: Shield
}

function CatIcon({ name, size = 13 }) {
  const IconComp = iconMap[name] || Tag
  return <IconComp size={size} />
}

function isHtml(str) {
  return typeof str === 'string' && /<[a-z][\s\S]*>/i.test(str)
}

function timeAgo(value) {
  if (!value) return ''
  const diff = Date.now() - new Date(value).getTime()
  if (diff < 60 * 1000) return '刚刚'
  if (diff < 3600 * 1000) return `${Math.floor(diff / 60000)} 分钟前`
  if (diff < 24 * 3600 * 1000) return `${Math.floor(diff / 3600000)} 小时前`
  if (diff < 7 * 24 * 3600 * 1000) return `${Math.floor(diff / 86400000)} 天前`
  return new Date(value).toLocaleDateString('zh-CN')
}

function fullTime(value) {
  return value ? new Date(value).toLocaleString('zh-CN', { hour12: false }) : ''
}

function initialOf(name) {
  return name ? String(name).charAt(0).toUpperCase() : 'U'
}

function avatarColor(name) {
  const palette = ['#f97316', '#0ea5e9', '#8b5cf6', '#10b981', '#ef4444', '#eab308', '#ec4899']
  let hash = 0
  const str = String(name || 'U')
  for (let i = 0; i < str.length; i++) hash = (hash * 31 + str.charCodeAt(i)) % 997
  return palette[hash % palette.length]
}

function Avatar({ src, name, size = 40 }) {
  const [broken, setBroken] = useState(false)
  if (src && !broken) {
    return <img className="f-avatar" src={src} alt={name || ''} style={{ width: size, height: size }} onError={() => setBroken(true)} />
  }
  return (
    <span
      className="f-avatar f-avatar-fallback"
      style={{ width: size, height: size, background: avatarColor(name), fontSize: Math.round(size * 0.4) }}
    >
      {initialOf(name)}
    </span>
  )
}

function plainText(html) {
  if (!html) return ''
  if (!isHtml(html)) return html
  const tmp = document.createElement('div')
  tmp.innerHTML = html
  return (tmp.textContent || tmp.innerText || '').replace(/\s+/g, ' ').trim()
}

function CommentForm({ value, onChange, onSubmit, sending, placeholder, images, onPickImages, onRemoveImage, onCancel, compact }) {
  const fileRef = useRef(null)
  const maxLen = 1000
  return (
    <form className={`fcomment-form ${compact ? 'is-compact' : ''}`} onSubmit={onSubmit}>
      <textarea
        value={value}
        onChange={e => onChange(e.target.value)}
        placeholder={placeholder}
        maxLength={maxLen}
        onKeyDown={e => {
          if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') onSubmit(e)
        }}
      />
      {images.length > 0 && (
        <div className="fcomment-uploads">
          {images.map((img, i) => (
            <div key={i} className="fcomment-upload">
              <img src={URL.createObjectURL(img)} alt="" />
              <button type="button" onClick={() => onRemoveImage(i)}><X size={12} /></button>
            </div>
          ))}
        </div>
      )}
      <div className="fcomment-actions">
        <div className="fcomment-tools">
          <button type="button" onClick={() => fileRef.current?.click()}>
            <ImagePlus size={16} /> 图片 {images.length > 0 && `(${images.length}/3)`}
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            multiple
            hidden
            onChange={e => { onPickImages(e.target.files); e.target.value = '' }}
          />
          <span className="fcomment-hint">支持 @用户名 提醒 · Ctrl+Enter 发送</span>
        </div>
        <div className="fcomment-submit">
          <span className="fcomment-count">{value.length}/{maxLen}</span>
          {onCancel && <button type="button" className="forum-btn forum-btn-ghost forum-btn-sm" onClick={onCancel}>取消</button>}
          <button type="submit" className="forum-btn forum-btn-primary forum-btn-sm" disabled={sending || !value.trim()}>
            {sending ? <Loader2 size={14} className="spin" /> : <Send size={14} />} {sending ? '发送中' : '发送'}
          </button>
        </div>
      </div>
    </form>
  )
}

export default function PostDetail({ darkMode }) {
  const { id } = useParams()
  const navigate = useNavigate()
  const { user } = useAuth()
  const token = localStorage.getItem('transphotos_token')

  const [post, setPost] = useState(null)
  const [comments, setComments] = useState([])
  const [related, setRelated] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const [commentText, setCommentText] = useState('')
  const [commentImages, setCommentImages] = useState([])
  const [sending, setSending] = useState(false)
  const [replyTo, setReplyTo] = useState(null)
  const [replyText, setReplyText] = useState('')
  const [replyImages, setReplyImages] = useState([])
  const [replySending, setReplySending] = useState(false)
  const [sortOrder, setSortOrder] = useState('asc')

  const [liking, setLiking] = useState(false)
  const [bookmarking, setBookmarking] = useState(false)
  const [lightbox, setLightbox] = useState(-1)
  const [toast, setToast] = useState('')

  const showToast = useCallback((msg) => {
    setToast(msg)
    setTimeout(() => setToast(''), 2200)
  }, [])

  const fetchData = useCallback(async () => {
    try {
      const res = await fetch(`/api/forum/posts/${id}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {}
      })
      const d = await res.json()
      if (!d.success) {
        setError(d.error || '帖子不存在或未通过审核')
      } else {
        setPost(d.post)
        setComments(d.comments || [])
        setRelated(d.related || [])
      }
    } catch {
      setError('网络错误，请稍后重试')
    } finally {
      setLoading(false)
    }
  }, [id, token])

  useEffect(() => { fetchData() }, [fetchData])

  useEffect(() => {
    const onKey = (e) => {
      if (lightbox < 0) return
      if (e.key === 'Escape') setLightbox(-1)
      if (e.key === 'ArrowRight') setLightbox(i => Math.min(i + 1, (post?.attachments?.length || 1) - 1))
      if (e.key === 'ArrowLeft') setLightbox(i => Math.max(i - 1, 0))
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [lightbox, post])

  const isOwner = user && post && post.user_id === user.id
  const isAdmin = user && (user.role === 'admin' || user.role === 'superadmin')
  const canDelete = isOwner || isAdmin
  const canEdit = isOwner

  const handleLike = async () => {
    if (!user) { navigate('/login'); return }
    if (isOwner) return
    setLiking(true)
    try {
      const res = await fetch(`/api/forum/posts/${id}/like`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` }
      })
      const d = await res.json()
      if (d.success) {
        setPost(prev => ({ ...prev, likes: d.likes, is_liked: d.is_liked }))
      } else {
        showToast(d.error || '操作失败')
      }
    } catch {
      showToast('网络错误')
    } finally {
      setLiking(false)
    }
  }

  const handleBookmark = async () => {
    if (!user) { navigate('/login'); return }
    setBookmarking(true)
    try {
      const res = await fetch(`/api/forum/posts/${id}/bookmark`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` }
      })
      const d = await res.json()
      if (d.success) {
        setPost(prev => ({ ...prev, is_bookmarked: d.is_bookmarked, bookmark_count: d.bookmark_count }))
        showToast(d.message)
      } else {
        showToast(d.error || '操作失败')
      }
    } catch {
      showToast('网络错误')
    } finally {
      setBookmarking(false)
    }
  }

  const handleShare = async () => {
    const url = window.location.href
    try {
      if (navigator.share) {
        await navigator.share({ title: post?.title, url })
      } else {
        await navigator.clipboard.writeText(url)
        showToast('链接已复制到剪贴板')
      }
    } catch {
      try {
        await navigator.clipboard.writeText(url)
        showToast('链接已复制到剪贴板')
      } catch {
        showToast('复制失败，请手动复制地址栏链接')
      }
    }
  }

  const handleLikeComment = async (cid) => {
    if (!user) { navigate('/login'); return }
    try {
      const res = await fetch(`/api/forum/comments/${cid}/like`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` }
      })
      const d = await res.json()
      if (d.success) {
        setComments(prev => prev.map(c => c.id === cid ? { ...c, likes: d.likes, is_liked: d.is_liked } : c))
      } else {
        showToast(d.error || '操作失败')
      }
    } catch {
      showToast('网络错误')
    }
  }

  const handleDeletePost = async () => {
    if (!confirm('确定删除此帖子？删除后不可恢复。')) return
    const res = await fetch(`/api/forum/posts/${id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` }
    })
    const d = await res.json()
    if (d.success) navigate('/forum')
    else showToast(d.error || '删除失败')
  }

  const handleDeleteComment = async (cid) => {
    if (!confirm('确定删除此评论？其下的回复也会一并删除。')) return
    const res = await fetch(`/api/forum/comments/${cid}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` }
    })
    const d = await res.json()
    if (d.success) {
      setComments(prev => {
        const remove = new Set([cid])
        let changed = true
        while (changed) {
          changed = false
          prev.forEach(c => {
            if (c.parent_id && remove.has(c.parent_id) && !remove.has(c.id)) {
              remove.add(c.id)
              changed = true
            }
          })
        }
        return prev.filter(c => !remove.has(c.id))
      })
      setPost(prev => prev ? { ...prev, comment_count: Math.max((prev.comment_count || 1) - 1, 0) } : prev)
      showToast('评论已删除')
    } else {
      showToast(d.error || '删除失败')
    }
  }

  const pickImages = (files, setter, current) => {
    const list = Array.from(files || [])
    if (list.length + current.length > 3) {
      showToast('最多上传 3 张图片')
      return
    }
    const imgs = list.filter(f => f.type.startsWith('image/'))
    setter(prev => [...prev, ...imgs])
  }

  const submitComment = async (e, parentId = null, text, images, reset) => {
    e.preventDefault()
    if (!text.trim()) return
    if (!user) { navigate('/login'); return }
    const setBusy = parentId ? setReplySending : setSending
    setBusy(true)
    try {
      const formData = new FormData()
      formData.append('content', text)
      if (parentId) formData.append('parent_id', parentId)
      images.forEach(img => formData.append('images', img))
      const res = await fetch(`/api/forum/posts/${id}/comments`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: formData
      })
      const d = await res.json()
      if (d.success) {
        setComments(prev => [...prev, d.comment])
        setPost(prev => prev ? { ...prev, comment_count: (prev.comment_count || 0) + 1 } : prev)
        reset()
        setReplyTo(null)
        showToast('回复成功')
      } else {
        showToast(d.error || '评论失败')
      }
    } catch {
      showToast('网络错误')
    } finally {
      setBusy(false)
    }
  }

  if (loading) {
    return (
      <div className="forum-page">
        <div className="forum-loading"><Loader2 size={26} className="spin" /> 正在加载帖子…</div>
      </div>
    )
  }

  if (error || !post) {
    return (
      <div className="forum-page">
        <div className="forum-empty forum-empty-lg">
          <AlertCircle size={46} />
          <p>{error || '帖子不存在'}</p>
          <Link to="/forum" className="forum-btn forum-btn-primary">返回论坛</Link>
        </div>
      </div>
    )
  }

  const topComments = comments.filter(c => !c.parent_id)
  const repliesOf = (rootId) => comments.filter(c => {
    if (!c.parent_id) return false
    let cur = c
    const guard = new Set()
    while (cur && cur.parent_id && !guard.has(cur.id)) {
      guard.add(cur.id)
      cur = comments.find(x => x.id === cur.parent_id)
    }
    return cur && cur.id === rootId
  })
  const sortedTop = sortOrder === 'asc' ? topComments : [...topComments].reverse()
  const attachments = post.attachments || []

  return (
    <div className="forum-page">
      <div className="forum-shell forum-shell-detail">
        <main className="forum-main">
          <Link to="/forum" className="forum-back"><ArrowLeft size={16} /> 返回论坛</Link>

          <article className="fdetail-card">
            <div className="fdetail-badges">
              {post.is_pinned && <span className="fpost-badge badge-pin"><Pin size={11} /> 置顶</span>}
              {post.is_essence && <span className="fpost-badge badge-essence"><Sparkles size={11} /> 精华</span>}
              <span className="fpost-badge badge-cat" style={{ '--cat-color': post.category_color }}>
                <CatIcon name={post.category_icon} size={11} /> {post.category_name}
              </span>
              {post.is_locked && <span className="fpost-badge badge-lock"><Lock size={11} /> 已锁定</span>}
              {post.status === 'pending' && <span className="fpost-badge badge-pending">审核中</span>}
              {post.status === 'rejected' && <span className="fpost-badge badge-rejected">已拒绝</span>}
            </div>

            <h1 className="fdetail-title">{post.title}</h1>

            <div className="fdetail-meta">
              <span className="fdetail-author" onClick={() => navigate(`/profile/${post.user_id}`)}>
                <Avatar src={post.author_avatar} name={post.author_name} size={36} />
                <span>
                  <b>{post.author_name}{post.author_title && <i>[{post.author_title}]</i>}</b>
                  <small><Clock size={11} /> {fullTime(post.created_at)}</small>
                </span>
              </span>
              <div className="fdetail-actions">
                {canEdit && (
                  <button className="forum-btn forum-btn-soft forum-btn-sm" onClick={() => navigate(`/forum/${id}/edit`)}>
                    <Edit3 size={14} /> 编辑
                  </button>
                )}
                {canDelete && (
                  <button className="forum-btn forum-btn-danger forum-btn-sm" onClick={handleDeletePost}>
                    <Trash2 size={14} /> 删除
                  </button>
                )}
              </div>
            </div>

            {(post.status === 'pending' || post.status === 'rejected') && (
              <div className="fdetail-status">
                <AlertCircle size={16} />
                {post.status === 'pending' ? '帖子正在审核中，仅你和管理员可见。' : `帖子未通过审核${post.reject_reason ? '：' + post.reject_reason : ''}`}
              </div>
            )}

            <div className="fdetail-content">
              {isHtml(post.content)
                ? <div className="forum-rich" dangerouslySetInnerHTML={{ __html: post.content }} />
                : <div className="forum-rich forum-rich-plain">{post.content}</div>}
            </div>

            {(post.tags || []).length > 0 && (
              <div className="fdetail-tags">
                {post.tags.map(t => (
                  <Link key={t} to={`/forum?tag=${encodeURIComponent(t)}`} className="fdetail-tag">
                    <Hash size={12} /> {t}
                  </Link>
                ))}
              </div>
            )}

            {attachments.length > 0 && (
              <div className={`fdetail-gallery ${attachments.length === 1 ? 'single' : ''}`}>
                {attachments.map((att, i) => (
                  att.url && <img key={i} src={att.url} alt="" loading="lazy" onClick={() => setLightbox(i)} />
                ))}
              </div>
            )}

            <div className="fdetail-bar">
              <button className={`fdetail-act ${post.is_liked ? 'active-red' : ''}`} onClick={handleLike} disabled={liking || isOwner} title={isOwner ? '不能给自己的帖子点赞' : '点赞'}>
                <ThumbsUp size={16} fill={post.is_liked ? 'currentColor' : 'none'} />
                <span>{post.likes || 0}</span>
              </button>
              <button className={`fdetail-act ${post.is_bookmarked ? 'active-orange' : ''}`} onClick={handleBookmark} disabled={bookmarking}>
                <Bookmark size={16} fill={post.is_bookmarked ? 'currentColor' : 'none'} />
                <span>{post.is_bookmarked ? '已收藏' : '收藏'}{post.bookmark_count ? ` ${post.bookmark_count}` : ''}</span>
              </button>
              <button className="fdetail-act" onClick={handleShare}>
                <Share2 size={16} /> <span>分享</span>
              </button>
              <span className="fdetail-stat"><Eye size={15} /> {post.views || 0} 次浏览</span>
              <span className="fdetail-stat"><MessageSquare size={15} /> {comments.length} 条回复</span>
            </div>
          </article>

          {/* 评论区 */}
          <section className="fcomments">
            <div className="fcomments-head">
              <h3><MessageSquare size={17} /> 全部回复 <em>{comments.length}</em></h3>
              {comments.length > 1 && (
                <div className="fcomments-sort">
                  <button className={sortOrder === 'asc' ? 'active' : ''} onClick={() => setSortOrder('asc')}>正序</button>
                  <button className={sortOrder === 'desc' ? 'active' : ''} onClick={() => setSortOrder('desc')}>倒序</button>
                </div>
              )}
            </div>

            {comments.length === 0 ? (
              <div className="fcomments-empty">还没有回复，来抢沙发吧。</div>
            ) : (
              <div className="fcomment-list">
                {sortedTop.map(root => {
                  const replies = repliesOf(root.id)
                  return (
                    <div key={root.id} className="fcomment-thread">
                      <CommentItem
                        comment={root}
                        post={post}
                        user={user}
                        isAdmin={isAdmin}
                        onLike={handleLikeComment}
                        onDelete={handleDeleteComment}
                        onReply={() => { setReplyTo(root); setReplyText('') }}
                        isTarget={replyTo?.id === root.id}
                        replySlot={replyTo?.id === root.id && (
                          <CommentForm
                            compact
                            value={replyText}
                            onChange={setReplyText}
                            images={replyImages}
                            onPickImages={files => pickImages(files, setReplyImages, replyImages)}
                            onRemoveImage={i => setReplyImages(prev => prev.filter((_, idx) => idx !== i))}
                            onSubmit={e => submitComment(e, root.id, replyText, replyImages, () => { setReplyText(''); setReplyImages([]) })}
                            sending={replySending}
                            placeholder={`回复 @${root.author_name}…`}
                            onCancel={() => { setReplyTo(null); setReplyText(''); setReplyImages([]) }}
                          />
                        )}
                      />
                      {replies.map(reply => (
                        <div key={reply.id} className="fcomment-reply">
                          <CornerDownRight size={14} className="fcomment-reply-mark" />
                          <CommentItem
                            comment={reply}
                            post={post}
                            user={user}
                            isAdmin={isAdmin}
                            onLike={handleLikeComment}
                            onDelete={handleDeleteComment}
                            onReply={() => { setReplyTo(reply); setReplyText('') }}
                            isTarget={replyTo?.id === reply.id}
                            replyToName={reply.reply_to_name}
                            replySlot={replyTo?.id === reply.id && (
                              <CommentForm
                                compact
                                value={replyText}
                                onChange={setReplyText}
                                images={replyImages}
                                onPickImages={files => pickImages(files, setReplyImages, replyImages)}
                                onRemoveImage={i => setReplyImages(prev => prev.filter((_, idx) => idx !== i))}
                                onSubmit={e => submitComment(e, reply.id, replyText, replyImages, () => { setReplyText(''); setReplyImages([]) })}
                                sending={replySending}
                                placeholder={`回复 @${reply.author_name}…`}
                                onCancel={() => { setReplyTo(null); setReplyText(''); setReplyImages([]) }}
                              />
                            )}
                          />
                        </div>
                      ))}
                    </div>
                  )
                })}
              </div>
            )}

            {user ? (
              post.is_locked ? (
                <div className="fcomments-locked"><Lock size={15} /> 该帖子已被锁定，暂时无法回复。</div>
              ) : post.status === 'approved' ? (
                <div className="fcomments-editor">
                  <Avatar src={user.avatar} name={user.nickname || user.username} size={36} />
                  <div className="fcomments-editor-body">
                    <CommentForm
                      value={commentText}
                      onChange={setCommentText}
                      images={commentImages}
                      onPickImages={files => pickImages(files, setCommentImages, commentImages)}
                      onRemoveImage={i => setCommentImages(prev => prev.filter((_, idx) => idx !== i))}
                      onSubmit={e => submitComment(e, null, commentText, commentImages, () => { setCommentText(''); setCommentImages([]) })}
                      sending={sending}
                      placeholder="写下你的看法… 支持上传图片，@用户可提醒对方"
                    />
                  </div>
                </div>
              ) : null
            ) : (
              <div className="fcomments-login">
                <Link to="/login" className="forum-btn forum-btn-primary forum-btn-sm">登录</Link>
                <span>后即可参与讨论</span>
              </div>
            )}
          </section>
        </main>

        <aside className="forum-side">
          <section className="fside-card fside-author-card">
            <h4><UserIcon size={15} /> 关于作者</h4>
            <div className="fside-author-hero" onClick={() => navigate(`/profile/${post.user_id}`)}>
              <Avatar src={post.author_avatar} name={post.author_name} size={56} />
              <b>{post.author_name}</b>
              {post.author_title && <span className="fside-author-title">{post.author_title}</span>}
              <small>加入于 {post.author_joined ? new Date(post.author_joined).getFullYear() : '—'}</small>
            </div>
            <button className="forum-btn forum-btn-ghost forum-btn-sm fside-full" onClick={() => navigate(`/profile/${post.user_id}`)}>
              查看主页 <ArrowRight size={14} />
            </button>
          </section>

          {(post.tags || []).length > 0 && (
            <section className="fside-card">
              <h4><Hash size={15} /> 本文标签</h4>
              <div className="fside-tags">
                {post.tags.map(t => <Link key={t} to="/forum" className="fside-tag-link">#{t}</Link>)}
              </div>
            </section>
          )}

          {related.length > 0 && (
            <section className="fside-card">
              <h4><Sparkles size={15} /> 相关讨论</h4>
              <div className="fside-related">
                {related.map(r => (
                  <button key={r.id} onClick={() => { setLoading(true); navigate(`/forum/${r.id}`) }}>
                    <span className="fside-related-title">{r.title}</span>
                    <span className="fside-related-meta">
                      <MessageSquare size={11} /> {r.comment_count} · {timeAgo(r.created_at)}
                    </span>
                  </button>
                ))}
              </div>
            </section>
          )}
        </aside>
      </div>

      {lightbox >= 0 && attachments[lightbox] && (
        <div className="forum-lightbox" onClick={() => setLightbox(-1)}>
          <button className="forum-lightbox-close" onClick={() => setLightbox(-1)}><X size={22} /></button>
          {lightbox > 0 && (
            <button className="forum-lightbox-nav prev" onClick={e => { e.stopPropagation(); setLightbox(i => i - 1) }}>
              <ChevronLeft size={24} />
            </button>
          )}
          <img src={attachments[lightbox].url} alt="" onClick={e => e.stopPropagation()} />
          {lightbox < attachments.length - 1 && (
            <button className="forum-lightbox-nav next" onClick={e => { e.stopPropagation(); setLightbox(i => i + 1) }}>
              <ChevronRight size={24} />
            </button>
          )}
          <span className="forum-lightbox-count">{lightbox + 1} / {attachments.length}</span>
        </div>
      )}

      {toast && <div className="forum-toast">{toast}</div>}
    </div>
  )
}

function CommentItem({ comment, post, user, isAdmin, onLike, onDelete, onReply, replySlot, isTarget, replyToName }) {
  const isOwner = user && comment.user_id === user.id
  const canDelete = isOwner || isAdmin
  const isPostAuthor = comment.user_id === post.user_id
  return (
    <div className={`fcomment ${isTarget ? 'is-target' : ''}`}>
      <div className="fcomment-side">
        <Avatar src={comment.author_avatar} name={comment.author_name} size={38} />
      </div>
      <div className="fcomment-body">
        <div className="fcomment-head">
          <span className="fcomment-name">
            {comment.author_name}
            {comment.author_title && <i>[{comment.author_title}]</i>}
            {isPostAuthor && <span className="fcomment-badge">楼主</span>}
            {comment.author_role === 'admin' || comment.author_role === 'superadmin' ? <span className="fcomment-badge badge-admin">管理员</span> : null}
          </span>
          <span className="fcomment-floor">#{comment.floor} · {timeAgo(comment.created_at)}</span>
        </div>
        {replyToName && <div className="fcomment-replyto">回复 @{replyToName}</div>}
        <div className="fcomment-content">
          {isHtml(comment.content)
            ? <div className="forum-rich" dangerouslySetInnerHTML={{ __html: comment.content }} />
            : <p>{comment.content}</p>}
        </div>
        {comment.images?.length > 0 && (
          <div className="fcomment-imgs">
            {comment.images.map((img, i) => (
              <img key={i} src={img.url} alt="" loading="lazy" />
            ))}
          </div>
        )}
        <div className="fcomment-bar">
          <button className={comment.is_liked ? 'active-red' : ''} onClick={() => onLike(comment.id)}>
            <ThumbsUp size={13} fill={comment.is_liked ? 'currentColor' : 'none'} /> {comment.likes || 0}
          </button>
          {post.status === 'approved' && !post.is_locked && user && (
            <button onClick={onReply}><CornerDownRight size={13} /> 回复</button>
          )}
          {canDelete && (
            <button className="danger" onClick={() => onDelete(comment.id)}><Trash2 size={13} /> 删除</button>
          )}
        </div>
        {replySlot}
      </div>
    </div>
  )
}
