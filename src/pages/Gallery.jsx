import { useState, useEffect, useRef } from 'react'
import { useSearchParams } from 'react-router-dom'
import { motion, AnimatePresence } from 'framer-motion'
import { Filter, Grid, List, Search, ArrowUpDown, Users, Check, ChevronDown, X } from 'lucide-react'
import PhotoCard from '../components/common/PhotoCard'
import UserCard from '../components/common/UserCard'
import './Gallery.css'

const fallbackCategories = [
  { id: 1, name: '汽车', icon: 'car', color: '#f97316', sort_order: 1 },
  { id: 2, name: '火车/地铁', icon: 'train', color: '#eab308', sort_order: 2 },
  { id: 3, name: '飞机', icon: 'plane', color: '#3b82f6', sort_order: 3 },
  { id: 4, name: '船舶', icon: 'ship', color: '#0ea5e9', sort_order: 4 },
  { id: 5, name: '摩托车', icon: 'bike', color: '#ef4444', sort_order: 5 },
  { id: 6, name: '特种车辆', icon: 'truck', color: '#8b5cf6', sort_order: 6 },
  { id: 7, name: '夜景', icon: 'moon', color: '#6366f1', sort_order: 7 },
  { id: 8, name: '风光', icon: 'sun', color: '#f59e0b', sort_order: 8 },
  { id: 9, name: '其他', icon: 'tag', color: '#64748b', sort_order: 9 }
]

const sortOptions = [
  { id: 'latest', label: '最新发布', icon: <ArrowUpDown size={16} /> },
  { id: 'views', label: '访问量最高', icon: <ArrowUpDown size={16} /> },
  { id: 'likes', label: '点赞量最高', icon: <ArrowUpDown size={16} /> },
  { id: 'comprehensive', label: '综合排序', icon: <ArrowUpDown size={16} /> }
]

const searchFieldOptions = [
  { id: 'all', label: '全部范围' },
  { id: 'title', label: '照片名称' },
  { id: 'photographer', label: '摄影师' }
]

function CustomSelect({ options, value, onChange, icon, placeholder, darkMode }) {
  const [open, setOpen] = useState(false)
  const ref = useRef(null)
  const selected = options.find(o => o.id === value) || options[0]

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (ref.current && !ref.current.contains(e.target)) {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  return (
    <div
      ref={ref}
      className={`custom-select ${darkMode ? 'dark' : 'light'} ${open ? 'open' : ''}`}
    >
      <button
        type="button"
        className="custom-select-trigger"
        onClick={() => setOpen(!open)}
      >
        {icon}
        <span className="custom-select-label">{selected.label}</span>
        <ChevronDown size={16} className={`custom-select-arrow ${open ? 'rotated' : ''}`} />
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            className="custom-select-dropdown"
            initial={{ opacity: 0, y: -8, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.95 }}
            transition={{ duration: 0.15 }}
          >
            {options.map((opt) => (
              <button
                key={opt.id}
                type="button"
                className={`custom-select-option ${opt.id === value ? 'selected' : ''}`}
                onClick={() => {
                  onChange(opt.id)
                  setOpen(false)
                }}
              >
                {opt.icon && <span className="option-icon">{opt.icon}</span>}
                <span className="option-label">{opt.label}</span>
                {opt.id === value && <Check size={16} className="option-check" />}
              </button>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

function Gallery({ darkMode }) {
  const [searchParams] = useSearchParams()
  const [photos, setPhotos] = useState([])
  const [categories, setCategories] = useState(fallbackCategories)
  const [users, setUsers] = useState([])
  const [loading, setLoading] = useState(true)
  const [usersLoading, setUsersLoading] = useState(false)
  const [viewMode, setViewMode] = useState('grid')
  const [showFilters, setShowFilters] = useState(false)
  const [selectedCategory, setSelectedCategory] = useState(searchParams.get('category') || 'all')
  const [selectedSubcategory, setSelectedSubcategory] = useState('all')
  const [searchQuery, setSearchQuery] = useState('')
  const [sortBy, setSortBy] = useState('latest')
  const [searchField, setSearchField] = useState('all')

  // 加载照片（支持排序、搜索、分类筛选）
  useEffect(() => {
    const params = new URLSearchParams()
    params.set('sort', sortBy)
    if (searchQuery && searchField !== 'photographer') {
      params.set('search', searchQuery)
      params.set('search_field', searchField)
    }
    if (selectedCategory !== 'all') {
      params.set('category', selectedCategory)
    }
    if (selectedSubcategory !== 'all') {
      params.set('subcategory', selectedSubcategory)
    }

    setLoading(true)
    fetch(`/api/photos?${params.toString()}`)
      .then(r => r.json())
      .then(data => {
        if (data && data.success) {
          setPhotos(data.photos || [])
        }
        setLoading(false)
      })
      .catch(() => {
        setLoading(false)
      })
  }, [sortBy, searchQuery, searchField, selectedCategory, selectedSubcategory])

  // 加载分类
  useEffect(() => {
    fetch('/api/categories')
      .then(r => r.json())
      .then(data => {
        if (data && data.success && data.categories && data.categories.length > 0) {
          setCategories(data.categories)
        } else {
          setCategories(fallbackCategories)
        }
      })
      .catch(() => {
        setCategories(fallbackCategories)
      })
  }, [])

  // 搜索摄影师
  useEffect(() => {
    if (!searchQuery || (searchField !== 'photographer' && searchField !== 'all')) {
      setUsers([])
      return
    }

    setUsersLoading(true)
    fetch(`/api/users/search?q=${encodeURIComponent(searchQuery)}&limit=6`)
      .then(r => r.json())
      .then(data => {
        if (data && data.success) {
          setUsers(data.users || [])
        }
        setUsersLoading(false)
      })
      .catch(() => {
        setUsersLoading(false)
      })
  }, [searchQuery, searchField])

  const showUsers = (searchField === 'photographer' || searchField === 'all') && searchQuery && users.length > 0
  const showPhotos = searchField !== 'photographer' || !searchQuery || photos.length > 0

  return (
    <div className={`gallery ${darkMode ? 'dark' : 'light'}`}>
      <div className="gallery-header">
        <div className="container">
          <motion.h1
            initial={{ opacity: 0, y: -20 }}
            animate={{ opacity: 1, y: 0 }}
          >
            交通工具图库
          </motion.h1>
          <motion.p
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 0.2 }}
          >
            探索精彩交通工具摄影作品
          </motion.p>
        </div>
      </div>

      <div className="gallery-toolbar">
        <div className="container">
          <div className="toolbar-content">
            {/* 搜索框 */}
            <div className="search-box-wrapper">
              <div className="search-box">
                <Search size={18} className="search-icon" />
                <input
                  type="text"
                  placeholder="搜索照片、交通工具或摄影师..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
                {searchQuery && (
                  <button
                    className="search-clear-btn"
                    onClick={() => setSearchQuery('')}
                    aria-label="清除搜索"
                  >
                    <X size={16} />
                  </button>
                )}
              </div>

              {/* 搜索范围选择器 */}
              <CustomSelect
                options={searchFieldOptions}
                value={searchField}
                onChange={setSearchField}
                icon={<Search size={16} />}
                darkMode={darkMode}
              />
            </div>

            {/* 操作区 */}
            <div className="toolbar-actions">
              {/* 排序选择器 */}
              <CustomSelect
                options={sortOptions}
                value={sortBy}
                onChange={setSortBy}
                icon={<ArrowUpDown size={16} />}
                darkMode={darkMode}
              />

              {/* 筛选按钮 */}
              <button
                className={`filter-btn ${showFilters ? 'active' : ''}`}
                onClick={() => setShowFilters(!showFilters)}
              >
                <Filter size={18} />
                <span>筛选分类</span>
              </button>

              {/* 视图切换 */}
              <div className="view-toggle">
                <button
                  className={viewMode === 'grid' ? 'active' : ''}
                  onClick={() => setViewMode('grid')}
                >
                  <Grid size={18} />
                </button>
                <button
                  className={viewMode === 'list' ? 'active' : ''}
                  onClick={() => setViewMode('list')}
                >
                  <List size={18} />
                </button>
              </div>
            </div>
          </div>

          {/* 分类筛选面板 */}
          <AnimatePresence>
            {showFilters && (
              <motion.div
                className="filters-panel"
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
              >
                <div className="filter-group">
                  <label>一级分类</label>
                  <div className="filter-options">
                    <button
                      className={selectedCategory === 'all' ? 'active' : ''}
                      onClick={() => { setSelectedCategory('all'); setSelectedSubcategory('all') }}
                    >
                      全部
                    </button>
                    {categories.map(cat => (
                      <button
                        key={cat.id}
                        className={selectedCategory === String(cat.id) ? 'active' : ''}
                        onClick={() => { setSelectedCategory(String(cat.id)); setSelectedSubcategory('all') }}
                        style={selectedCategory === String(cat.id) ? {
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
                {selectedCategory !== 'all' && (() => {
                  const cat = categories.find(c => String(c.id) === selectedCategory)
                  if (cat?.children?.length > 0) {
                    return (
                      <div className="filter-group" style={{ marginTop: '12px' }}>
                        <label>二级分类</label>
                        <div className="filter-options" style={{ marginLeft: '20px' }}>
                          <button
                            className={selectedSubcategory === 'all' ? 'active' : ''}
                            onClick={() => setSelectedSubcategory('all')}
                          >
                            全部
                          </button>
                          {cat.children.map(sub => (
                            <button
                              key={sub.id}
                              className={selectedSubcategory === String(sub.id) ? 'active' : ''}
                              onClick={() => setSelectedSubcategory(String(sub.id))}
                              style={selectedSubcategory === String(sub.id) ? {
                                borderColor: sub.color || cat.color,
                                background: (sub.color || cat.color) + '20',
                                color: sub.color || cat.color
                              } : {}}
                            >
                              ↳ {sub.name}
                            </button>
                          ))}
                        </div>
                      </div>
                    )
                  }
                  return null
                })()}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>

      <div className="gallery-content">
        <div className="container">
          {/* 搜索提示 */}
          {searchQuery && (
            <div className="search-info">
              <Search size={14} />
              <span>
                正在搜索 "<strong>{searchQuery}</strong>"
                {searchField !== 'all' && ` 在 ${searchFieldOptions.find(o => o.id === searchField)?.label} 范围`}
              </span>
            </div>
          )}

          {/* 摄影师名片区域 */}
          <AnimatePresence>
            {showUsers && (
              <motion.div
                className="users-section"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
              >
                <div className="users-section-header">
                  <Users size={18} />
                  <h2>找到的摄影师 <span className="count-badge">{users.length}</span></h2>
                </div>
                <div className="users-grid">
                  {users.map((user, index) => (
                    <motion.div
                      key={user.id}
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: index * 0.05 }}
                    >
                      <UserCard user={user} darkMode={darkMode} />
                    </motion.div>
                  ))}
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* 加载状态 - 照片 */}
          {loading ? (
            <div className="loading-grid">
              {Array.from({ length: 12 }).map((_, i) => (
                <div key={i} className="skeleton-card">
                  <div className="skeleton skeleton-image"></div>
                  <div className="skeleton skeleton-text"></div>
                  <div className="skeleton skeleton-text short"></div>
                </div>
              ))}
            </div>
          ) : (
            <>
              {/* 照片标题区 */}
              {showUsers && photos.length > 0 && (
                <div className="photos-section-header">
                  <h2>相关作品 <span className="count-badge">{photos.length}</span></h2>
                </div>
              )}

              {/* 照片网格 */}
              <motion.div
                className={`photos-grid ${viewMode}`}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
              >
                {photos.map((photo, index) => (
                  <motion.div
                    key={photo.id}
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: index * 0.05 }}
                  >
                    <PhotoCard photo={photo} darkMode={darkMode} priority={index < 6} />
                  </motion.div>
                ))}
              </motion.div>

              {/* 无结果 */}
              {!loading && photos.length === 0 && (
                <div className="no-results">
                  <p>没有找到符合条件的照片</p>
                  <p className="no-results-hint">试试其他关键词或调整筛选条件</p>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  )
}

export default Gallery
