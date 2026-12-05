import { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { Database, Tag, Image, ChevronLeft, ChevronRight, Folder, Search, Play } from 'lucide-react'
import './Databases.css'

function Databases({ darkMode }) {
  const [databases, setDatabases] = useState([])
  const [selectedDb, setSelectedDb] = useState(null)
  const [selectedDbInfo, setSelectedDbInfo] = useState(null)
  const [loading, setLoading] = useState(true)
  const [currentCategoryId, setCurrentCategoryId] = useState(null)
  const [currentCategoryInfo, setCurrentCategoryInfo] = useState(null)
  const [currentCategories, setCurrentCategories] = useState([])
  const [currentEntries, setCurrentEntries] = useState([])
  const [breadcrumb, setBreadcrumb] = useState([])
  const [searchQuery, setSearchQuery] = useState('')
  const [searchResults, setSearchResults] = useState(null)

  const getMediaUrl = (url) => {
    if (!url) return ''
    if (url.startsWith('http')) return url
    if (url.startsWith('/uploads')) return url
    if (url.startsWith('uploads/')) return '/' + url
    return `/uploads/${url}`
  }

  const isVideoFile = (entry) => {
    if (entry.type === 'video') return true
    if (entry.media_type === 'video') return true
    const path = entry.image_path || entry.video_path || entry.thumbnail_path || ''
    const videoExts = ['.mp4', '.mov', '.avi', '.mkv', '.webm', '.flv', '.wmv']
    return videoExts.some(ext => path.toLowerCase().endsWith(ext))
  }

  useEffect(() => {
    fetch('/api/databases')
      .then(r => r.json())
      .then(d => { if (d.success) setDatabases(d.databases || []) })
      .catch(() => {})
      .finally(() => setLoading(false))
  }, [])

  const enterDb = (db) => {
    setSelectedDb(db.id)
    setSelectedDbInfo(db)
    setCurrentCategoryId(null)
    setCurrentCategoryInfo(null)
    setBreadcrumb([{ id: null, name: db.name, isDb: true }])
    loadCategories(db.id, null)
    loadEntries(db.id, null)
  }

  const loadCategories = (dbId, parentId) => {
    let url = '/api/databases/' + dbId + '/categories'
    if (parentId) url += '?parent_id=' + parentId
    fetch(url)
      .then(r => r.json())
      .then(data => {
        if (data.success) {
          setCurrentCategories(data.categories || [])
        }
      })
  }

  const loadEntries = (dbId, categoryId) => {
    fetch('/api/databases/' + dbId + '/entries')
      .then(r => r.json())
      .then(data => {
        if (data.success) {
          let entries = data.entries || []
          if (categoryId) {
            entries = entries.filter(e => e.db_category_id === categoryId)
          } else {
            entries = entries.filter(e => !e.db_category_id)
          }
          setCurrentEntries(entries)
        }
      })
  }

  const enterCategory = (cat) => {
    setBreadcrumb(prev => [...prev, { id: cat.id, name: cat.name, isCategory: true }])
    setCurrentCategoryId(cat.id)
    setCurrentCategoryInfo(cat)
    loadCategories(selectedDb, cat.id)
    loadEntries(selectedDb, cat.id)
  }

  const goBack = () => {
    if (breadcrumb.length <= 1) {
      setSelectedDb(null)
      setSelectedDbInfo(null)
      setCurrentCategoryId(null)
      setCurrentCategoryInfo(null)
      setBreadcrumb([])
      return
    }
    const newBreadcrumb = breadcrumb.slice(0, -1)
    const lastItem = newBreadcrumb[newBreadcrumb.length - 1]
    setBreadcrumb(newBreadcrumb)
    const parentId = lastItem.isDb ? null : lastItem.id
    setCurrentCategoryId(parentId)
    if (parentId) {
      fetch('/api/db-categories/' + parentId)
        .then(r => r.json())
        .then(d => { if (d.success) setCurrentCategoryInfo(d.category) })
    } else {
      setCurrentCategoryInfo(null)
    }
    loadCategories(selectedDb, parentId)
    loadEntries(selectedDb, parentId)
  }

  const handleSearch = () => {
    if (!searchQuery.trim()) {
      setSearchResults(null)
      return
    }
    fetch('/api/databases/search?q=' + encodeURIComponent(searchQuery))
      .then(r => r.json())
      .then(data => {
        if (data.success) {
          setSearchResults(data)
        }
      })
  }

  const currentCategoryName = breadcrumb.length > 1 ? breadcrumb[breadcrumb.length - 1].name : (selectedDbInfo?.name || '')
  const currentCategoryCover = currentCategoryInfo?.cover_image || (currentCategoryId ? null : selectedDbInfo?.cover_image)
  const coverUrl = currentCategoryCover ? getMediaUrl(currentCategoryCover) : ''

  return (
    <div className={'databases-page ' + (darkMode ? 'dark' : 'light')}>
      <div className="databases-container">
        <div className="databases-header">
          <h1>交通工具数据库</h1>
          <p>由管理员维护的权威交通工具照片资料库，每个数据库对应一种交通工具类型</p>
        </div>

        {/* 搜索框 */}
        <div className="db-search-bar">
          <div className="db-search-input-wrap">
            <Search size={18} className="db-search-icon" />
            <input
              type="text"
              placeholder="搜索数据库、分类、条目..."
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && handleSearch()}
              className="db-search-input"
            />
          </div>
          <button onClick={handleSearch} className="db-search-btn">搜索</button>
        </div>

        {/* 搜索结果 */}
        {searchResults && (
          <div className="db-search-results">
            <div className="db-search-results-header">
              <h3>搜索结果 ({searchResults.total})</h3>
              <button onClick={() => setSearchResults(null)} className="db-close-btn">×</button>
            </div>
            
            {searchResults.databases && searchResults.databases.length > 0 && (
              <div className="db-search-section">
                <h4>数据库</h4>
                {searchResults.databases.map(db => (
                  <div key={db.id} className="db-search-item" onClick={() => { setSearchResults(null); enterDb(db) }}>
                    <Database size={14} style={{ color: db.color, marginRight: '6px' }} />
                    {db.name}
                  </div>
                ))}
              </div>
            )}
            
            {searchResults.categories && searchResults.categories.length > 0 && (
              <div className="db-search-section">
                <h4>分类</h4>
                {searchResults.categories.map(cat => (
                  <div key={cat.id} className="db-search-item">
                    <Folder size={14} style={{ color: cat.color, marginRight: '6px' }} />
                    {cat.name}
                    <span className="db-search-sub">- {cat.database_name}</span>
                  </div>
                ))}
              </div>
            )}
            
            {searchResults.entries && searchResults.entries.length > 0 && (
              <div className="db-search-section">
                <h4>条目</h4>
                <div className="db-search-entry-grid">
                  {searchResults.entries.map(entry => (
                    <div key={entry.id} className="db-search-entry-card">
                      <div 
                        className="db-search-entry-img"
                        style={{ background: entry.image_path ? `url(${entry.image_path}) center/cover` : '#e5e7eb' }}
                      />
                      <div className="db-search-entry-title">{entry.title}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {selectedDb === null ? (
          <div>
            {loading ? (
              <div className="db-loading">加载中...</div>
            ) : databases.length === 0 ? (
              <div className="db-empty-state">
                <Database size={64} />
                <h3>暂无数据库</h3>
                <p>管理员正在努力搭建中，敬请期待！</p>
              </div>
            ) : (
              <div className="db-grid db-cover-grid">
                {databases.map(db => (
                  <div key={db.id} className="db-cover-card" onClick={() => enterDb(db)}>
                    <div 
                      className="db-cover-img"
                      style={{
                        background: db.cover_image 
                          ? `url(${getMediaUrl(db.cover_image)}) center/cover`
                          : `linear-gradient(135deg, ${db.color}66, ${db.color}33)`
                      }}
                    >
                      {!db.cover_image && <Database size={50} style={{ color: '#fff', opacity: 0.8 }} />}
                    </div>
                    <div className="db-cover-info">
                      <h3 className="db-cover-title">{db.name}</h3>
                      {db.description && <p className="db-cover-desc">{db.description}</p>}
                      <div className="db-cover-meta">
                        {(db.categories && db.categories.length) || 0} 个分类
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : (
          <div>
            {/* 顶部封面区域 */}
            <div 
              className="db-detail-cover"
              style={{
                background: coverUrl
                  ? `linear-gradient(rgba(0,0,0,0.3), rgba(0,0,0,0.5)), url(${coverUrl}) center/cover`
                  : 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)'
              }}
            >
              <div className="db-detail-cover-content">
                <div className="db-detail-breadcrumb">
                  <span className="db-breadcrumb-back" onClick={goBack}>← 返回</span>
                  {breadcrumb.length > 1 && <span className="db-breadcrumb-sep">·</span>}
                  {breadcrumb.map((item, idx) => (
                    <span key={idx} className="db-breadcrumb-item-wrap">
                      <span 
                        className={'db-breadcrumb-item ' + (idx === breadcrumb.length - 1 ? 'active' : '')}
                        onClick={() => {
                          if (idx === 0) {
                            const newPath = breadcrumb.slice(0, 1)
                            setBreadcrumb(newPath)
                            setCurrentCategoryId(null)
                            setCurrentCategoryInfo(null)
                            loadCategories(selectedDb, null)
                            loadEntries(selectedDb, null)
                          } else {
                            const newPath = breadcrumb.slice(0, idx + 1)
                            setBreadcrumb(newPath)
                            const catId = newPath[newPath.length - 1].id
                            setCurrentCategoryId(catId)
                            fetch('/api/db-categories/' + catId)
                              .then(r => r.json())
                              .then(d => { if (d.success) setCurrentCategoryInfo(d.category) })
                            loadCategories(selectedDb, catId)
                            loadEntries(selectedDb, catId)
                          }
                        }}
                      >
                        {item.name}
                      </span>
                      {idx < breadcrumb.length - 1 && <ChevronRight size={14} className="db-breadcrumb-chevron" />}
                    </span>
                  ))}
                </div>
                <h1 className="db-detail-title">{currentCategoryName}</h1>
                <p className="db-detail-stats">
                  {currentCategories.length} 个子分类 · {currentEntries.length} 个条目
                </p>
              </div>
            </div>

            {/* 子分类列表 */}
            {currentCategories.length > 0 && (
              <div className="db-subcategories">
                <h3 className="db-section-title">
                  <Folder size={18} style={{ color: '#8b5cf6', marginRight: '8px' }} />
                  子分类 ({currentCategories.length})
                </h3>
                <div className="db-subcat-grid">
                  {currentCategories.map(cat => (
                    <div key={cat.id} className="db-subcat-card" onClick={() => enterCategory(cat)}>
                      <div 
                        className="db-subcat-cover"
                        style={{
                        background: cat.cover_image 
                          ? `url(${getMediaUrl(cat.cover_image)}) center/cover`
                          : `linear-gradient(135deg, ${cat.color}55, ${cat.color}33)`
                      }}
                      >
                        {!cat.cover_image && <Folder size={36} style={{ color: cat.color, opacity: 0.7 }} />}
                        <div className="db-subcat-enter-tag">点击进入 →</div>
                      </div>
                      <div className="db-subcat-name">{cat.name}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* 条目列表 */}
            <div className="db-entries-section">
              <h3 className="db-section-title">
                <Image size={18} style={{ color: '#3b82f6', marginRight: '8px' }} />
                条目 ({currentEntries.length})
              </h3>
              {currentEntries.length === 0 ? (
                <div className="db-empty-state db-empty-small">
                  <Image size={40} />
                  <h3>暂无照片记录</h3>
                  <p>管理员会在审核通过后将相关照片添加到此数据库</p>
                </div>
              ) : (
                <div className="db-entry-grid">
                  {currentEntries.map(entry => {
                    const isVideo = isVideoFile(entry)
                    const mediaUrl = getMediaUrl(entry.thumbnail_path || entry.image_path)
                    return (
                      <Link 
                        key={entry.id} 
                        to={'/photo/' + entry.photo_id}
                        className="db-entry-card"
                        style={{ textDecoration: 'none', color: 'inherit' }}
                      >
                        <div className="db-entry-image-wrap">
                          {isVideo ? (
                            <div className="db-entry-thumb-wrap">
                              <video
                                src={mediaUrl}
                                className="db-entry-video"
                                muted
                                preload="metadata"
                                playsInline
                              />
                              <div className="db-play-overlay">
                                <Play size={28} style={{ marginLeft: '4px' }} />
                              </div>
                              <div className="db-video-tag">视频</div>
                            </div>
                          ) : (
                            <img src={mediaUrl} alt={entry.title} className="db-entry-image" />
                          )}
                        </div>
                        <div className="db-entry-info">
                          <h4>{entry.title || '（无标题）'}</h4>
                          {entry.location && <p>{entry.location}</p>}
                          {entry.vehicle_details && Object.keys(entry.vehicle_details).length > 0 && (
                            <div className="db-entry-details">
                              {Object.entries(entry.vehicle_details).slice(0, 3).map(([k, v]) => (
                                v && <span key={k}><strong>{k}:</strong> {String(v)}</span>
                              ))}
                            </div>
                          )}
                        </div>
                      </Link>
                    )
                  })}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

export default Databases
