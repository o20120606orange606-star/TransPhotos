import { useState, useEffect, useRef, useCallback } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import {
  MessageSquare, Eye, Clock, PenSquare, Search, X, ThumbsUp, Bookmark,
  TrendingUp, Sparkles, Flame, Pin, Hash, Users, FileText, ChevronLeft,
  ChevronRight, ArrowRight, ImageOff
} from 'lucide-react'
import { Plane, Heart, Star, Shield, Moon, Sun, Car, Train, Ship, Bike, Truck, Tag, Bus } from 'lucide-react'
import { useAuth } from '../contexts/AuthContext.jsx'
import './Forum.css'

const iconMap = {
  plane: Plane, car: Car, train: Train, ship: Ship, bike: Bike, truck: Truck,
  sun: Sun, moon: Moon, tag: Tag, bus: Bus, heart: Heart, star: Star, shield: Shield
}

function CatIcon({ name, size = 14 }) {
  const IconComp = iconMap[name] || Tag
  return <IconComp size={size} />
}

const SORTS = [
  { id: 'latest', label: '最新回复', icon: Clock },
  { id: 'hot', label: '热门', icon: Flame },
  { id: 'essence', label: '精华', icon: Sparkles },
  { id: 'unanswered', label: '待回复', icon: MessageSquare }
]

const SEARCH_FIELDS = [
  { id: 'all', label: '全部' },
  { id: 'title', label: '标题' },
  { id: 'author', label: '作者' },
  { id: 'tag', label: '标签' }
]

function timeAgo(value) {
  if (!value) return ''
  const diff = Date.now() - new Date(value).getTime()
  if (diff < 60 * 1000) return '刚刚'
  if (diff < 3600 * 1000) return `${Math.floor(diff / 60000)} 分钟前`
  if (diff < 24 * 3600 * 1000) return `${Math.floor(diff / 3600000)} 小时前`
  if (diff < 7 * 24 * 3600 * 1000) return `${Math.floor(diff / 86400000)} 天前`
  return new Date(value).toLocaleDateString('zh-CN')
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

function Avatar({ src, name, size = 40, className = '' }) {
  const [broken, setBroken] = useState(false)
  if (src && !broken) {
    return <img className={`f-avatar ${className}`} src={src} alt={name || ''} style={{ width: size, height: size }} onError={() => setBroken(true)} />
  }
  return (
    <span
      className={`f-avatar f-avatar-fallback ${className}`}
      style={{ width: size, height: size, background: avatarColor(name), fontSize: Math.round(size * 0.4) }}
    >
      {initialOf(name)}
    </span>
  )
}

function PostSkeleton() {
  return (
    <div className="fpost fpost-skeleton">
      <div className="fpost-main">
        <div className="sk-line sk-sm" />
        <div className="sk-line sk-lg" />
        <div className="sk-line sk-md" />
        <div className="sk-line sk-xs" />
      </div>
      <div className="fpost-cover sk-cover" />
    </div>
  )
}

export default function Forum({ darkMode }) {
  const { user } = useAuth()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const initialTag = searchParams.get('tag') || ''

  const [categories, setCategories] = useState([])
  const [stats, setStats] = useState(null)
  const [hotTags, setHotTags] = useState([])
  const [activeAuthors, setActiveAuthors] = useState([])

  const [posts, setPosts] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [activeCat, setActiveCat] = useState('all')
  const [tag, setTag] = useState(initialTag)
  const [sort, setSort] = useState('latest')
  const [page, setPage] = useState(1)
  const [totalPages, setTotalPages] = useState(1)
  const [total, setTotal] = useState(0)
  const [scope, setScope] = useState('all') // all | mine | bookmarks

  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  const [searchField, setSearchField] = useState('all')
  const searchTimer = useRef(null)

  const token = localStorage.getItem('transphotos_token')

  // 侧栏数据
  useEffect(() => {
    fetch('/api/forum/categories').then(r => r.json()).then(d => {
      if (d.success) setCategories(d.categories || [])
    }).catch(() => {})
    fetch('/api/forum/stats').then(r => r.json()).then(d => {
      if (d.success) setStats(d.stats)
    }).catch(() => {})
    fetch('/api/forum/tags?limit=14').then(r => r.json()).then(d => {
      if (d.success) setHotTags(d.tags || [])
    }).catch(() => {})
    fetch('/api/forum/active-authors').then(r => r.json()).then(d => {
      if (d.success) setActiveAuthors(d.authors || [])
    }).catch(() => {})
  }, [])

  // 搜索防抖
  useEffect(() => {
    if (searchTimer.current) clearTimeout(searchTimer.current)
    searchTimer.current = setTimeout(() => setSearch(searchInput.trim()), 380)
    return () => clearTimeout(searchTimer.current)
  }, [searchInput])

  useEffect(() => {
    setPage(1)
  }, [search, searchField, activeCat, tag, sort, scope])

  const fetchPosts = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      let list = []
      let pages = 1
      let totalCount = 0

      if (scope !== 'all') {
        const url = scope === 'mine' ? '/api/forum/my/posts' : '/api/forum/my/bookmarks'
        const res = await fetch(url, { headers: token ? { Authorization: `Bearer ${token}` } : {} })
        const d = await res.json()
        if (!d.success) throw new Error(d.error || '加载失败')
        list = d.posts || []
        if (activeCat !== 'all') list = list.filter(p => String(p.category_id) === activeCat)
        if (tag) list = list.filter(p => (p.tags || []).some(t => t.toLowerCase() === tag.toLowerCase()))
        if (search) {
          const kw = search.toLowerCase()
          list = list.filter(p => {
            if (searchField === 'title') return (p.title || '').toLowerCase().includes(kw)
            if (searchField === 'author') return (p.author_name || '').toLowerCase().includes(kw)
            if (searchField === 'tag') return (p.tags || []).some(t => t.toLowerCase().includes(kw))
            return (p.title || '').toLowerCase().includes(kw) ||
              (p.author_name || '').toLowerCase().includes(kw) ||
              (p.excerpt || '').toLowerCase().includes(kw)
          })
        }
        totalCount = list.length
      } else {
        const params = new URLSearchParams()
        params.set('category', activeCat)
        params.set('sort', sort)
        params.set('page', page)
        params.set('page_size', 15)
        if (tag) params.set('tag', tag)
        if (search) {
          params.set('search', search)
          params.set('search_field', searchField)
        }
        const res = await fetch(`/api/forum/posts?${params.toString()}`, {
          headers: token ? { Authorization: `Bearer ${token}` } : {}
        })
        const d = await res.json()
        if (!d.success) throw new Error(d.error || '加载失败')
        list = d.posts || []
        pages = d.total_pages || 1
        totalCount = d.total || 0
      }

      setPosts(list)
      setTotalPages(pages)
      setTotal(totalCount)
    } catch (err) {
      setError(err.message || '网络错误')
      setPosts([])
    } finally {
      setLoading(false)
    }
  }, [scope, activeCat, tag, sort, page, search, searchField, token])

  useEffect(() => { fetchPosts() }, [fetchPosts])

  const changeCat = (id) => {
    setActiveCat(id)
    setTag('')
    setScope('all')
  }

  const changeTag = (name) => {
    setTag(prev => prev === name ? '' : name)
    setActiveCat('all')
    setScope('all')
  }

  const clearFilters = () => {
    setActiveCat('all')
    setTag('')
    setSearchInput('')
    setSearch('')
    setScope('all')
    setSort('latest')
  }

  const hasFilter = activeCat !== 'all' || tag || search || scope !== 'all'

  const pageNumbers = (() => {
    const arr = []
    for (let p = 1; p <= totalPages; p++) {
      if (p === 1 || p === totalPages || Math.abs(p - page) <= 1) arr.push(p)
    }
    return arr
  })()

  return (
    <div className="forum-page">
      {/* 顶部主视觉 */}
      <section className="forum-hero">
        <div className="forum-hero-glow" aria-hidden="true" />
        <div className="forum-hero-inner">
          <div className="forum-hero-copy">
            <span className="forum-eyebrow">TRANS PHOTOS · COMMUNITY</span>
            <h1>交通影像论坛</h1>
            <p>记录路上的每一次相遇 —— 分享作品、交流器材、讨论线路与旅行见闻。</p>
            <div className="forum-hero-chips">
              <span className="forum-chip"><FileText size={14} /> {stats?.posts ?? '—'} 篇讨论</span>
              <span className="forum-chip"><MessageSquare size={14} /> {stats?.comments ?? '—'} 条回复</span>
              <span className="forum-chip"><Users size={14} /> {stats?.members ?? '—'} 位成员</span>
              {stats?.today_posts > 0 && <span className="forum-chip forum-chip-hot"><TrendingUp size={14} /> 今日 +{stats.today_posts}</span>}
            </div>
          </div>
          <div className="forum-hero-actions">
            {user ? (
              <button className="forum-btn forum-btn-primary" onClick={() => navigate('/forum/create')}>
                <PenSquare size={17} /> 发布新帖
              </button>
            ) : (
              <Link className="forum-btn forum-btn-primary" to="/login">登录后参与讨论</Link>
            )}
            <Link className="forum-btn forum-btn-ghost" to="/gallery">逛逛图库 <ArrowRight size={16} /></Link>
          </div>
        </div>
      </section>

      <div className="forum-shell">
        <main className="forum-main">
          {/* 搜索栏 */}
          <div className="forum-searchbar">
            <div className="forum-search-input">
              <Search size={17} />
              <input
                value={searchInput}
                onChange={e => setSearchInput(e.target.value)}
                placeholder="搜索标题、内容、作者或标签…"
                aria-label="搜索帖子"
              />
              {searchInput && (
                <button type="button" className="forum-search-clear" onClick={() => setSearchInput('')} aria-label="清空搜索">
                  <X size={14} />
                </button>
              )}
            </div>
            <div className="forum-search-scope">
              {SEARCH_FIELDS.map(f => (
                <button
                  key={f.id}
                  type="button"
                  className={searchField === f.id ? 'active' : ''}
                  onClick={() => setSearchField(f.id)}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          {/* 排序与视图 */}
          <div className="forum-tabs">
            <div className="forum-tab-group">
              {SORTS.map(s => {
                const Icon = s.icon
                return (
                  <button
                    key={s.id}
                    className={`forum-tab ${sort === s.id && scope === 'all' ? 'active' : ''}`}
                    onClick={() => { setSort(s.id); setScope('all') }}
                  >
                    <Icon size={14} /> {s.label}
                  </button>
                )
              })}
            </div>
            {user && (
              <div className="forum-tab-group forum-tab-group-right">
                <button className={`forum-tab ${scope === 'mine' ? 'active' : ''}`} onClick={() => setScope(prev => prev === 'mine' ? 'all' : 'mine')}>
                  <FileText size={14} /> 我的帖子
                </button>
                <button className={`forum-tab ${scope === 'bookmarks' ? 'active' : ''}`} onClick={() => setScope(prev => prev === 'bookmarks' ? 'all' : 'bookmarks')}>
                  <Bookmark size={14} /> 我的收藏
                </button>
              </div>
            )}
          </div>

          {/* 分类筛选 */}
          <div className="forum-cat-scroll">
            <button className={`forum-cat ${activeCat === 'all' && !tag ? 'active' : ''}`} onClick={() => { changeCat('all'); setTag('') }}>
              全部
            </button>
            {categories.map(cat => (
              <button
                key={cat.id}
                className={`forum-cat ${activeCat === String(cat.id) ? 'active' : ''}`}
                onClick={() => changeCat(String(cat.id))}
                style={activeCat === String(cat.id) ? { '--cat-color': cat.color } : undefined}
              >
                <CatIcon name={cat.icon} size={14} />
                {cat.name}
                {cat.post_count > 0 && <span className="forum-cat-count">{cat.post_count}</span>}
              </button>
            ))}
          </div>

          {hasFilter && (
            <div className="forum-filter-note">
              <span>
                {scope === 'mine' ? '正在查看我的帖子' : scope === 'bookmarks' ? '正在查看我的收藏' : '筛选结果'}
                {tag && <> · 标签 <b>#{tag}</b></>}
                {search && <> · 关键词 <b>{search}</b></>}
                <em>共 {total} 条</em>
              </span>
              <button onClick={clearFilters}><X size={13} /> 清除筛选</button>
            </div>
          )}

          {/* 列表 */}
          {loading ? (
            <div className="forum-list">
              {[0, 1, 2, 3].map(i => <PostSkeleton key={i} />)}
            </div>
          ) : error ? (
            <div className="forum-empty">
              <ImageOff size={42} />
              <p>{error}</p>
              <button className="forum-btn forum-btn-ghost" onClick={fetchPosts}>重新加载</button>
            </div>
          ) : posts.length === 0 ? (
            <div className="forum-empty">
              <MessageSquare size={46} />
              <p>{hasFilter ? '没有找到符合条件的帖子' : '论坛还很安静，来发布第一帖吧'}</p>
              {user ? (
                <button className="forum-btn forum-btn-primary" onClick={() => navigate('/forum/create')}>
                  <PenSquare size={16} /> 发布帖子
                </button>
              ) : (
                <Link className="forum-btn forum-btn-primary" to="/login">登录后发帖</Link>
              )}
            </div>
          ) : (
            <>
              <div className="forum-list">
                {posts.map(post => (
                  <article
                    key={post.id}
                    className={`fpost ${post.is_pinned ? 'is-pinned' : ''} ${post.status && post.status !== 'approved' ? 'is-unpublished' : ''}`}
                    onClick={() => navigate(`/forum/${post.id}`)}
                    tabIndex={0}
                    role="link"
                    onKeyDown={e => { if (e.key === 'Enter') navigate(`/forum/${post.id}`) }}
                  >
                    <div className="fpost-main">
                      <div className="fpost-badges">
                        {post.is_pinned && <span className="fpost-badge badge-pin"><Pin size={11} /> 置顶</span>}
                        {post.is_essence && <span className="fpost-badge badge-essence"><Sparkles size={11} /> 精华</span>}
                        {post.is_locked && <span className="fpost-badge badge-lock">已锁定</span>}
                        <span className="fpost-badge badge-cat" style={{ '--cat-color': post.category_color }}>
                          <CatIcon name={post.category_icon} size={11} /> {post.category_name}
                        </span>
                        {post.status === 'pending' && <span className="fpost-badge badge-pending">审核中</span>}
                        {post.status === 'rejected' && <span className="fpost-badge badge-rejected">已拒绝</span>}
                      </div>

                      <h3 className="fpost-title">{post.title}</h3>
                      {post.excerpt && <p className="fpost-excerpt">{post.excerpt}</p>}

                      <div className="fpost-foot">
                        <span className="fpost-author" onClick={e => { e.stopPropagation(); navigate(`/profile/${post.user_id}`) }}>
                          <Avatar src={post.author_avatar} name={post.author_name} size={24} />
                          <b>{post.author_name}</b>
                          {post.author_title && <i>[{post.author_title}]</i>}
                        </span>
                        <span className="fpost-meta">
                          <Clock size={12} /> {timeAgo(post.last_reply_at || post.created_at)}
                          <Eye size={12} /> {post.views || 0}
                          <MessageSquare size={12} /> {post.comment_count || 0}
                          <ThumbsUp size={12} /> {post.likes || 0}
                        </span>
                        {(post.tags || []).length > 0 && (
                          <span className="fpost-tags">
                            {post.tags.slice(0, 3).map(t => (
                              <button key={t} className="fpost-tag" onClick={e => { e.stopPropagation(); changeTag(t) }}>#{t}</button>
                            ))}
                          </span>
                        )}
                      </div>
                    </div>

                    {post.cover && (
                      <div className="fpost-cover">
                        <img src={post.cover} alt="" loading="lazy" onError={e => { e.currentTarget.parentElement.style.display = 'none' }} />
                        {post.attachments?.length > 1 && <span className="fpost-cover-count">+{post.attachments.length - 1}</span>}
                      </div>
                    )}
                  </article>
                ))}
              </div>

              {scope === 'all' && totalPages > 1 && (
                <nav className="forum-pagination">
                  <button className="fp-btn" disabled={page <= 1} onClick={() => setPage(p => p - 1)}>
                    <ChevronLeft size={16} />
                  </button>
                  {pageNumbers.map((p, idx) => (
                    <span key={p} className="fp-slot">
                      {idx > 0 && pageNumbers[idx - 1] !== p - 1 && <i>…</i>}
                      <button className={`fp-btn ${p === page ? 'active' : ''}`} onClick={() => setPage(p)}>{p}</button>
                    </span>
                  ))}
                  <button className="fp-btn" disabled={page >= totalPages} onClick={() => setPage(p => p + 1)}>
                    <ChevronRight size={16} />
                  </button>
                </nav>
              )}
            </>
          )}
        </main>

        {/* 侧栏 */}
        <aside className="forum-side">
          <section className="fside-card">
            <h4><TrendingUp size={15} /> 社区数据</h4>
            <div className="fside-stats">
              <div><b>{stats?.posts ?? 0}</b><span>帖子</span></div>
              <div><b>{stats?.comments ?? 0}</b><span>回复</span></div>
              <div><b>{stats?.members ?? 0}</b><span>成员</span></div>
              <div><b>{stats?.week_posts ?? 0}</b><span>本周新增</span></div>
            </div>
          </section>

          <section className="fside-card">
            <h4><PenSquare size={15} /> 快速入口</h4>
            <div className="fside-links">
              <button onClick={() => user ? navigate('/forum/create') : navigate('/login')}>
                <span className="fside-link-ico"><PenSquare size={15} /></span> 发布新帖
              </button>
              <button onClick={() => user ? setScope('mine') : navigate('/login')}>
                <span className="fside-link-ico"><FileText size={15} /></span> 我的帖子
              </button>
              <button onClick={() => user ? setScope('bookmarks') : navigate('/login')}>
                <span className="fside-link-ico"><Bookmark size={15} /></span> 我的收藏
              </button>
            </div>
          </section>

          {hotTags.length > 0 && (
            <section className="fside-card">
              <h4><Hash size={15} /> 热门标签</h4>
              <div className="fside-tags">
                {hotTags.map(t => (
                  <button key={t.name} className={tag === t.name ? 'active' : ''} onClick={() => changeTag(t.name)}>
                    #{t.name}<em>{t.count}</em>
                  </button>
                ))}
              </div>
            </section>
          )}

          {activeAuthors.length > 0 && (
            <section className="fside-card">
              <h4><Star size={15} /> 活跃创作者</h4>
              <div className="fside-authors">
                {activeAuthors.map((a, i) => (
                  <button key={a.id} onClick={() => navigate(`/profile/${a.id}`)}>
                    <span className="fside-rank">{i + 1}</span>
                    <Avatar src={a.avatar} name={a.name} size={30} />
                    <span className="fside-author-name">
                      {a.name}
                      {a.title && <i>[{a.title}]</i>}
                    </span>
                    <em>{a.post_count} 帖</em>
                  </button>
                ))}
              </div>
            </section>
          )}

          <section className="fside-card fside-rules">
            <h4><Shield size={15} /> 社区公约</h4>
            <ul>
              <li>尊重每一位创作者，友善交流</li>
              <li>发布内容请标注来源，拒绝抄袭</li>
              <li>禁止发布广告、违规与敏感信息</li>
              <li>提问前先搜索，优质发问更容易获得帮助</li>
            </ul>
            <Link to="/rules" className="fside-more">查看完整规则 <ArrowRight size={13} /></Link>
          </section>
        </aside>
      </div>
    </div>
  )
}
