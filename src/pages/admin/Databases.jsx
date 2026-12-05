import { useState, useEffect, useRef } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { Database, Plus, Edit2, Trash2, Save, ChevronUp, ChevronDown, Tag, X, Settings, ChevronRight, ChevronLeft, Search, Image, Folder, Upload, Check, ArrowLeft, Play } from 'lucide-react'

function AdminDatabases({ darkMode }) {
  const location = useLocation()
  const navigate = useNavigate()
  const [databases, setDatabases] = useState([])
  const [loading, setLoading] = useState(true)
  const [editingId, setEditingId] = useState(null)
  const [editForm, setEditForm] = useState(null)
  const [catEditId, setCatEditId] = useState(null)
  const [selectedDb, setSelectedDb] = useState(null)
  const [currentCategoryId, setCurrentCategoryId] = useState(null)
  const [currentCategoryInfo, setCurrentCategoryInfo] = useState(null)
  const [currentCategories, setCurrentCategories] = useState([])
  const [currentEntries, setCurrentEntries] = useState([])
  const [breadcrumb, setBreadcrumb] = useState([])
  const token = localStorage.getItem('transphotos_token')
  const [message, setMessage] = useState('')
  const [searchQuery, setSearchQuery] = useState('')
  const [searchResults, setSearchResults] = useState(null)
  const [showCoverPicker, setShowCoverPicker] = useState(null)
  const [coverPhotos, setCoverPhotos] = useState([])
  const coverInputRef = useRef(null)

  const [addPhotoId, setAddPhotoId] = useState(null)
  const [addingPhoto, setAddingPhoto] = useState(false)
  const [photoToAdd, setPhotoToAdd] = useState(null)

  const [newDb, setNewDb] = useState({ name: '', icon: 'database', color: '#6366f1', description: '', vehicle_type_hint: '', cover_image: '' })
  const [newCategory, setNewCategory] = useState({ name: '', icon: 'tag', color: '#8b5cf6', cover_image: '' })

  const loadAll = () => {
    setLoading(true)
    fetch('/api/databases', { headers: { Authorization: 'Bearer ' + token } })
      .then(r => r.json())
      .then(data => { if (data.success) setDatabases(data.databases || []); setLoading(false) })
      .catch(() => setLoading(false))
  }

  useEffect(() => { loadAll() }, [])

  useEffect(() => {
    const params = new URLSearchParams(location.search)
    const photoId = params.get('addPhoto')
    if (photoId) {
      setAddPhotoId(photoId)
      fetch('/api/photos/' + photoId, { headers: { Authorization: 'Bearer ' + token } })
        .then(r => r.json())
        .then(data => {
          if (data.success) {
            setPhotoToAdd(data.photo)
          }
        })
    }
  }, [location.search])

  const cancelAddPhoto = () => {
    setAddPhotoId(null)
    setPhotoToAdd(null)
    navigate('/admin/databases', { replace: true })
  }

  const handleAddPhotoHere = () => {
    if (!selectedDb || !addPhotoId) return
    setAddingPhoto(true)
    fetch('/api/admin/databases/' + selectedDb.id + '/add-photo', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + token },
      body: JSON.stringify({ 
        photo_id: addPhotoId, 
        db_category_id: currentCategoryId || null,
        vehicle_details: photoToAdd?.vehicle_details
      })
    })
      .then(r => r.json())
      .then(data => {
        if (data.success) {
          showMsg('✅ 照片已添加到数据库！')
          loadEntries(selectedDb.id, currentCategoryId)
          setTimeout(() => {
            cancelAddPhoto()
          }, 1500)
        } else {
          showMsg('❌ ' + (data.error || '添加失败'))
        }
      })
      .catch(() => showMsg('❌ 网络错误'))
      .finally(() => setAddingPhoto(false))
  }

  const showMsg = (text) => {
    setMessage(text)
    setTimeout(() => setMessage(''), 3000)
  }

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

  const handleAddDb = () => {
    if (!newDb.name.trim()) { showMsg('请输入数据库名称'); return }
    fetch('/api/admin/databases', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: JSON.stringify(newDb)
    }).then(r => r.json()).then(d => {
      if (d.success) {
        showMsg('✅ 已创建')
        setNewDb({ name: '', icon: 'database', color: '#6366f1', description: '', vehicle_type_hint: '', cover_image: '' })
        loadAll()
      } else {
        showMsg('❌ ' + (d.error || '创建失败'))
      }
    })
  }

  const handleDeleteDb = (id) => {
    if (!confirm('确定删除此数据库？其下所有分类和条目都会被移除。')) return
    fetch('/api/admin/databases/' + id, {
      method: 'DELETE',
      headers: { Authorization: 'Bearer ' + token }
    }).then(r => r.json()).then(d => {
      if (d.success) { loadAll(); showMsg('✅ 已删除') } else showMsg('❌ ' + (d.error || '删除失败'))
    })
  }

  const openEditDb = (db) => {
    setEditingId(db.id)
    setEditForm({ 
      name: db.name, 
      description: db.description || '', 
      icon: db.icon || 'database', 
      color: db.color || '#6366f1', 
      vehicle_type_hint: db.vehicle_type_hint || '',
      cover_image: db.cover_image || ''
    })
  }

  const saveEditDb = (id) => {
    fetch('/api/admin/databases/' + id, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: JSON.stringify(editForm)
    }).then(r => r.json()).then(d => {
      if (d.success) { setEditingId(null); loadAll(); showMsg('✅ 已保存') }
      else showMsg('❌ ' + (d.error || '保存失败'))
    })
  }

  const handleMoveDb = (idx, direction) => {
    const sorted = [...databases].sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0))
    if (direction === 'up' && idx === 0) return
    if (direction === 'down' && idx === sorted.length - 1) return
    const swapIdx = direction === 'up' ? idx - 1 : idx + 1
    const orders = [
      { id: sorted[idx].id, sort_order: sorted[swapIdx].sort_order },
      { id: sorted[swapIdx].id, sort_order: sorted[idx].sort_order }
    ]
    Promise.all(orders.map(o => fetch('/api/admin/databases/' + o.id, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: JSON.stringify({ sort_order: o.sort_order })
    }))).then(() => loadAll())
  }

  const enterDb = (db) => {
    setSelectedDb(db)
    setCurrentCategoryId(null)
    setBreadcrumb([{ id: null, name: db.name, isDb: true }])
    loadCategories(db.id, null)
    loadEntries(db.id, null)
  }

  const loadCategories = (dbId, parentId) => {
    let url = '/api/databases/' + dbId + '/categories'
    if (parentId) url += '?parent_id=' + parentId
    fetch(url, { headers: { Authorization: 'Bearer ' + token } })
      .then(r => r.json())
      .then(data => {
        if (data.success) {
          setCurrentCategories(data.categories || [])
        }
      })
  }

  const loadEntries = (dbId, categoryId) => {
    fetch('/api/databases/' + dbId + '/entries', { headers: { Authorization: 'Bearer ' + token } })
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

  const loadCurrentCategoryInfo = (catId) => {
    if (!catId) {
      setCurrentCategoryInfo(null)
      return
    }
    fetch('/api/db-categories/' + catId)
      .then(r => r.json())
      .then(d => {
        if (d.success) {
          setCurrentCategoryInfo(d.category)
        }
      })
  }

  const enterCategory = (cat) => {
    setBreadcrumb(prev => [...prev, { id: cat.id, name: cat.name, isCategory: true }])
    setCurrentCategoryId(cat.id)
    setCurrentCategoryInfo(cat)
    loadCategories(selectedDb.id, cat.id)
    loadEntries(selectedDb.id, cat.id)
  }

  const goBack = () => {
    if (breadcrumb.length <= 1) {
      setSelectedDb(null)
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
    loadCurrentCategoryInfo(parentId)
    loadCategories(selectedDb.id, parentId)
    loadEntries(selectedDb.id, parentId)
  }

  const handleAddCategory = () => {
    if (!newCategory.name.trim()) { showMsg('请输入类别名称'); return }
    const dbId = selectedDb.id
    const parent_id = currentCategoryId || null
    fetch('/api/admin/databases/' + dbId + '/categories', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: JSON.stringify({ ...newCategory, parent_id })
    }).then(r => r.json()).then(d => {
      if (d.success) {
        showMsg('✅ 已添加类别')
        setNewCategory({ name: '', icon: 'tag', color: '#8b5cf6', cover_image: '' })
        loadCategories(dbId, currentCategoryId)
        loadAll()
      } else showMsg('❌ ' + (d.error || '失败'))
    })
  }

  const handleDeleteCategory = (catId) => {
    if (!confirm('确定删除此类别？该类别下的所有子分类和条目都将被删除。')) return
    fetch('/api/admin/db-categories/' + catId, {
      method: 'DELETE',
      headers: { Authorization: 'Bearer ' + token }
    }).then(r => r.json()).then(d => {
      if (d.success) {
        showMsg(`✅ 已删除 ${d.deleted_count} 个分类`)
        loadCategories(selectedDb.id, currentCategoryId)
        loadEntries(selectedDb.id, currentCategoryId)
        loadAll()
      } else showMsg('❌ ' + (d.error || '失败'))
    })
  }

  const handleDeleteEntry = (entryId) => {
    if (!confirm('确定删除此条目？')) return
    fetch('/api/admin/db-entries/' + entryId, {
      method: 'DELETE',
      headers: { Authorization: 'Bearer ' + token }
    }).then(r => r.json()).then(d => {
      if (d.success) {
        showMsg('✅ 已删除')
        loadEntries(selectedDb.id, currentCategoryId)
      } else showMsg('❌ ' + (d.error || '失败'))
    })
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

  const openCoverPicker = (type, id) => {
    setShowCoverPicker({ type, id })
    setCoverPhotos([])
    fetch('/api/photos?page=1&limit=20&status=approved', {
      headers: { Authorization: 'Bearer ' + token }
    })
      .then(r => r.json())
      .then(data => {
        if (data.success) setCoverPhotos(data.photos || [])
      })
  }

  const selectCover = (photo) => {
    if (!showCoverPicker) return
    const coverImage = photo.image_path || photo.thumbnail_path
    
    if (showCoverPicker.type === 'database') {
      fetch('/api/admin/databases/' + showCoverPicker.id, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
        body: JSON.stringify({ cover_image: coverImage })
      }).then(r => r.json()).then(d => {
        if (d.success) {
          showMsg('✅ 封面已设置')
          loadAll()
        }
      })
    } else if (showCoverPicker.type === 'category') {
      fetch('/api/admin/db-categories/' + showCoverPicker.id, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
        body: JSON.stringify({ cover_image: coverImage })
      }).then(r => r.json()).then(d => {
        if (d.success) {
          showMsg('✅ 封面已设置')
          loadCategories(selectedDb.id, currentCategoryId)
        }
      })
    }
    setShowCoverPicker(null)
  }

  const handleCoverUpload = (e) => {
    const file = e.target.files?.[0]
    if (!file || !showCoverPicker) return
    const formData = new FormData()
    formData.append('photo', file)
    fetch('/api/upload/photo', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + token },
      body: formData
    })
      .then(r => r.json())
      .then(data => {
        if (data.success) {
          const coverImage = data.url || data.path
          if (showCoverPicker.type === 'database') {
            fetch('/api/admin/databases/' + showCoverPicker.id, {
              method: 'PUT',
              headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
              body: JSON.stringify({ cover_image: coverImage })
            }).then(r => r.json()).then(d => {
              if (d.success) {
                showMsg('✅ 封面已设置')
                loadAll()
              } else {
                showMsg('❌ ' + (d.error || '设置失败'))
              }
            })
          } else if (showCoverPicker.type === 'category') {
            fetch('/api/admin/db-categories/' + showCoverPicker.id, {
              method: 'PUT',
              headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
              body: JSON.stringify({ cover_image: coverImage })
            }).then(r => r.json()).then(d => {
              if (d.success) {
                showMsg('✅ 封面已设置')
                loadCategories(selectedDb.id, currentCategoryId)
                // 重新加载当前分类信息
                if (currentCategoryId === showCoverPicker.id) {
                  loadCurrentCategoryInfo()
                }
              } else {
                showMsg('❌ ' + (d.error || '设置失败'))
              }
            })
          }
          setShowCoverPicker(null)
        } else {
          showMsg('❌ ' + (data.error || '上传失败'))
        }
      })
      .catch(err => {
        console.error('封面上传错误:', err)
        showMsg('❌ 上传失败：' + err.message)
      })
  }

  if (selectedDb) {
    const currentCategoryName = breadcrumb.length > 1 ? breadcrumb[breadcrumb.length - 1].name : selectedDb.name
    const currentCategoryCover = currentCategoryInfo?.cover_image || (currentCategoryId ? null : selectedDb.cover_image)
    const coverUrl = currentCategoryCover ? getMediaUrl(currentCategoryCover) : ''

    return (
      <div style={{ padding: '0 0 40px', maxWidth: '1200px', margin: '0 auto' }}>
        {/* 顶部封面区域 */}
        <div style={{
          position: 'relative',
          height: '200px',
          background: coverUrl
            ? `linear-gradient(rgba(0,0,0,0.3), rgba(0,0,0,0.5)), url(${coverUrl}) center/cover`
            : 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
          borderRadius: '0 0 20px 20px',
          marginBottom: '24px',
          display: 'flex',
          alignItems: 'flex-end',
          padding: '24px 32px',
          color: '#fff'
        }}>
          <div style={{ flex: 1 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px', fontSize: '13px', opacity: 0.8 }}>
              <span 
                onClick={goBack}
                style={{ cursor: 'pointer' }}
              >
                ← 返回
              </span>
              {breadcrumb.length > 1 && <span>·</span>}
              {breadcrumb.map((item, idx) => (
                <span key={idx} style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <span 
                    onClick={() => {
                      if (idx === 0) {
                        const newPath = breadcrumb.slice(0, 1)
                        setBreadcrumb(newPath)
                        setCurrentCategoryId(null)
                        setCurrentCategoryInfo(null)
                        loadCategories(selectedDb.id, null)
                        loadEntries(selectedDb.id, null)
                      } else {
                        const newPath = breadcrumb.slice(0, idx + 1)
                        setBreadcrumb(newPath)
                        const catId = newPath[newPath.length - 1].id
                        setCurrentCategoryId(catId)
                        loadCurrentCategoryInfo(catId)
                        loadCategories(selectedDb.id, catId)
                        loadEntries(selectedDb.id, catId)
                      }
                    }}
                    style={{ 
                      cursor: idx === breadcrumb.length - 1 ? 'default' : 'pointer',
                      fontWeight: idx === breadcrumb.length - 1 ? 'bold' : 'normal',
                      opacity: idx === breadcrumb.length - 1 ? 1 : 0.7
                    }}
                  >
                    {item.name}
                  </span>
                  {idx < breadcrumb.length - 1 && <ChevronRight size={14} style={{ opacity: 0.5 }} />}
                </span>
              ))}
            </div>
            <h1 style={{ fontSize: '28px', margin: 0, fontWeight: 'bold' }}>{currentCategoryName}</h1>
            <p style={{ margin: '4px 0 0', opacity: 0.8, fontSize: '14px' }}>
              {currentCategories.length} 个子分类 · {currentEntries.length} 个条目
            </p>
          </div>
          <button
            onClick={() => openCoverPicker(currentCategoryId ? 'category' : 'database', currentCategoryId || selectedDb.id)}
            style={{
              padding: '8px 16px',
              borderRadius: '8px',
              border: '1px solid rgba(255,255,255,0.3)',
              background: 'rgba(255,255,255,0.15)',
              color: '#fff',
              cursor: 'pointer',
              backdropFilter: 'blur(8px)',
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              fontSize: '13px'
            }}
          >
            <Image size={16} /> 更换封面
          </button>
          {addPhotoId && (
            <button
              onClick={handleAddPhotoHere}
              disabled={addingPhoto}
              style={{
                padding: '8px 16px',
                borderRadius: '8px',
                border: 'none',
                background: '#10b981',
                color: '#fff',
                cursor: addingPhoto ? 'not-allowed' : 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                fontSize: '13px',
                opacity: addingPhoto ? 0.7 : 1,
                marginLeft: '8px'
              }}
            >
              <Plus size={16} /> {addingPhoto ? '添加中...' : '添加照片到此处'}
            </button>
          )}
        </div>

        <div style={{ padding: '0 20px' }}>
          {message && <div style={{
            padding: '10px 14px', marginBottom: '16px', borderRadius: '8px',
            background: message.includes('✅') ? 'rgba(16,185,129,0.1)' : 'rgba(239,68,68,0.1)',
            color: message.includes('✅') ? '#047857' : '#b91c1c', fontSize: '14px'
          }}>{message}</div>}

          {/* 新建子分类 */}
          <div className="glass-surface" style={{
            padding: '20px', borderRadius: '12px', marginBottom: '24px',
            background: darkMode ? '#1f2937' : '#fff',
            border: darkMode ? '1px solid #374151' : '1px solid #e5e7eb'
          }}>
            <h3 style={{ margin: '0 0 12px', fontSize: '16px' }}>📁 添加子分类</h3>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 120px auto', gap: '10px' }}>
              <input placeholder="分类名称 *" value={newCategory.name} onChange={e => setNewCategory({ ...newCategory, name: e.target.value })}
                style={{ padding: '10px', borderRadius: '8px', border: darkMode ? '1px solid #374151' : '1px solid #e5e7eb', background: darkMode ? '#111827' : '#f8fafc', color: darkMode ? '#fff' : '#000' }} />
              <input placeholder="图标（lucide key）" value={newCategory.icon} onChange={e => setNewCategory({ ...newCategory, icon: e.target.value })}
                style={{ padding: '10px', borderRadius: '8px', border: darkMode ? '1px solid #374151' : '1px solid #e5e7eb', background: darkMode ? '#111827' : '#f8fafc', color: darkMode ? '#fff' : '#000' }} />
              <input type="color" value={newCategory.color} onChange={e => setNewCategory({ ...newCategory, color: e.target.value })}
                style={{ padding: '4px', borderRadius: '8px', border: darkMode ? '1px solid #374151' : '1px solid #e5e7eb', height: '44px', cursor: 'pointer' }} />
              <button onClick={handleAddCategory} style={{ padding: '10px 20px', borderRadius: '8px', border: 'none', background: '#6366f1', color: '#fff', cursor: 'pointer' }}>
                <Plus size={16} style={{ display: 'inline', verticalAlign: 'middle' }} /> 添加
              </button>
            </div>
          </div>

          {/* 子分类列表 */}
          {currentCategories.length > 0 && (
            <div style={{ marginBottom: '28px' }}>
              <h3 style={{ margin: '0 0 12px', fontSize: '16px', display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Folder size={18} style={{ color: '#8b5cf6' }} /> 子分类 ({currentCategories.length})
              </h3>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: '12px' }}>
                {currentCategories.map(cat => (
                  <div key={cat.id} className="glass-surface" style={{
                    borderRadius: '12px', overflow: 'hidden',
                    background: darkMode ? '#1f2937' : '#fff',
                    border: '1px solid ' + (cat.color || '#8b5cf6') + '33',
                    cursor: 'pointer', transition: 'all 0.2s',
                    boxShadow: '0 1px 3px rgba(0,0,0,0.05)'
                  }}
                  onMouseEnter={e => { e.currentTarget.style.transform = 'translateY(-3px)'; e.currentTarget.style.boxShadow = '0 4px 12px rgba(0,0,0,0.1)' }}
                  onMouseLeave={e => { e.currentTarget.style.transform = 'translateY(0)'; e.currentTarget.style.boxShadow = '0 1px 3px rgba(0,0,0,0.05)' }}
                  >
                    <div 
                      onClick={() => enterCategory(cat)}
                      style={{
                        height: '100px',
                        background: cat.cover_image 
                          ? `url(${getMediaUrl(cat.cover_image)}) center/cover`
                          : `linear-gradient(135deg, ${cat.color}55, ${cat.color}33)`,
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                        position: 'relative'
                      }}
                    >
                      {!cat.cover_image && <Folder size={36} style={{ color: cat.color, opacity: 0.7 }} />}
                      <div style={{
                        position: 'absolute',
                        bottom: '8px',
                        right: '8px',
                        background: 'rgba(0,0,0,0.5)',
                        color: '#fff',
                        padding: '2px 8px',
                        borderRadius: '12px',
                        fontSize: '11px'
                      }}>
                        点击进入 →
                      </div>
                    </div>
                    <div style={{ padding: '12px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                        <span style={{ fontWeight: 'bold', fontSize: '14px' }} onClick={() => enterCategory(cat)}>{cat.name}</span>
                        <div style={{ display: 'flex', gap: '4px' }}>
                          <button 
                            onClick={(e) => { e.stopPropagation(); openCoverPicker('category', cat.id) }}
                            style={{ padding: '4px', borderRadius: '4px', border: 'none', background: 'transparent', cursor: 'pointer', color: '#6b7280' }}
                            title="设置封面"
                          >
                            <Image size={14} />
                          </button>
                          <button 
                            onClick={(e) => { e.stopPropagation(); handleDeleteCategory(cat.id) }}
                            style={{ padding: '4px', borderRadius: '4px', border: 'none', background: 'transparent', cursor: 'pointer', color: '#ef4444' }}
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 条目列表 */}
          <div>
            <h3 style={{ margin: '0 0 12px', fontSize: '16px', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Image size={18} style={{ color: '#3b82f6' }} /> 条目 ({currentEntries.length})
            </h3>
            {currentEntries.length === 0 ? (
              <div className="glass-surface" style={{ padding: '40px', textAlign: 'center', background: darkMode ? '#1f2937' : '#fff', borderRadius: '12px', border: darkMode ? '1px solid #374151' : '1px solid #e5e7eb' }}>
                <div style={{ fontSize: '40px', marginBottom: '12px' }}>📷</div>
                <div style={{ fontWeight: 'bold', marginBottom: '4px' }}>暂无条目</div>
                <div style={{ fontSize: '13px', opacity: 0.6 }}>在照片审核页面可添加照片到数据库</div>
              </div>
            ) : (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: '12px' }}>
                {currentEntries.map(entry => {
                  const isVideo = isVideoFile(entry)
                  const mediaUrl = getMediaUrl(entry.thumbnail_path || entry.image_path)
                  return (
                    <div key={entry.id} className="glass-surface" style={{
                      borderRadius: '10px', overflow: 'hidden',
                      background: darkMode ? '#1f2937' : '#fff',
                      border: darkMode ? '1px solid #374151' : '1px solid #e5e7eb',
                      position: 'relative',
                      cursor: 'pointer'
                    }}
                    onClick={() => window.open('/photo/' + entry.photo_id, '_blank')}
                    >
                      <div style={{
                        height: '150px',
                        position: 'relative',
                        overflow: 'hidden',
                        background: isVideo 
                          ? 'linear-gradient(135deg, #8b5cf6, #6366f1)'
                          : (mediaUrl 
                              ? `url(${mediaUrl}) center/cover`
                              : 'linear-gradient(135deg, #6366f1, #8b5cf6)')
                      }}>
                        {isVideo && mediaUrl && (
                          <video
                            src={mediaUrl}
                            style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                            muted
                            preload="metadata"
                            playsInline
                          />
                        )}
                        {isVideo && (
                          <div style={{
                            position: 'absolute',
                            top: '50%',
                            left: '50%',
                            transform: 'translate(-50%, -50%)',
                            width: '50px',
                            height: '50px',
                            borderRadius: '50%',
                            background: 'rgba(0,0,0,0.6)',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            color: '#fff',
                            zIndex: 2
                          }}>
                            <Play size={24} style={{ marginLeft: '4px' }} />
                          </div>
                        )}
                        {isVideo && (
                          <div style={{
                            position: 'absolute',
                            top: '8px',
                            right: '8px',
                            background: 'rgba(0,0,0,0.7)',
                            color: '#fff',
                            padding: '2px 8px',
                            borderRadius: '12px',
                            fontSize: '11px',
                            zIndex: 2
                          }}>
                            视频
                          </div>
                        )}
                      </div>
                      <div style={{ padding: '10px' }}>
                        <div style={{ fontWeight: 'bold', fontSize: '13px', marginBottom: '4px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {entry.title || '（无标题）'}
                        </div>
                        <div style={{ fontSize: '12px', opacity: 0.6, marginBottom: '8px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {entry.location || '—'}
                        </div>
                        <button 
                          onClick={(e) => { e.stopPropagation(); handleDeleteEntry(entry.id) }}
                          style={{ padding: '4px 10px', borderRadius: '4px', border: 'none', background: '#fef2f2', color: '#ef4444', cursor: 'pointer', fontSize: '12px', width: '100%' }}
                        >
                          <Trash2 size={12} style={{ display: 'inline', verticalAlign: 'middle', marginRight: '4px' }} /> 删除
                        </button>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        </div>

        {/* 封面选择弹窗 */}
        {showCoverPicker && (
          <div style={{
            position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
            background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000
          }} onClick={() => setShowCoverPicker(null)}>
            <div
              className="glass-surface"
              style={{
                background: darkMode ? '#1f2937' : '#fff',
                borderRadius: '12px', padding: '24px', maxWidth: '800px', maxHeight: '80vh', width: '90%', overflow: 'auto'
              }}
              onClick={e => e.stopPropagation()}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
                <h3 style={{ margin: 0 }}>选择封面图片</h3>
                <button onClick={() => setShowCoverPicker(null)} style={{ border: 'none', background: 'transparent', cursor: 'pointer' }}>
                  <X size={20} />
                </button>
              </div>
              <div style={{ marginBottom: '16px' }}>
                <input 
                  type="file" 
                  accept="image/*" 
                  ref={coverInputRef} 
                  onChange={handleCoverUpload}
                  style={{ display: 'none' }}
                />
                <button 
                  onClick={() => coverInputRef.current?.click()}
                  style={{ padding: '8px 16px', borderRadius: '8px', border: 'none', background: '#6366f1', color: '#fff', cursor: 'pointer' }}
                >
                  <Upload size={16} style={{ display: 'inline', verticalAlign: 'middle', marginRight: '6px' }} /> 上传新图片
                </button>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(120px, 1fr))', gap: '10px' }}>
                {coverPhotos.map(photo => (
                  <div
                    key={photo.id}
                    onClick={() => selectCover(photo)}
                    style={{
                      height: '100px', borderRadius: '8px', cursor: 'pointer',
                      background: photo.image_path ? `url(${photo.image_path}) center/cover` : '#e5e7eb',
                      border: '2px solid transparent', transition: 'border-color 0.2s'
                    }}
                    onMouseEnter={e => e.currentTarget.style.borderColor = '#6366f1'}
                    onMouseLeave={e => e.currentTarget.style.borderColor = 'transparent'}
                  />
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    )
  }

  return (
    <div style={{ padding: '40px 20px', maxWidth: '1200px', margin: '0 auto' }}>
      <div style={{ marginBottom: '20px' }}>
        <Link to="/admin" style={{ color: '#667eea', textDecoration: 'none' }}>← 返回管理中心</Link>
        <h1 style={{ fontSize: '28px', margin: '8px 0 4px' }}>数据库管理</h1>
        <p style={{ opacity: 0.7, fontSize: '14px', marginTop: 0 }}>
          创建数据库和多层级分类，每个层级都可设置封面。
        </p>
        {message && <div style={{
          padding: '10px 14px', marginTop: '12px', borderRadius: '8px',
          background: message.includes('✅') ? 'rgba(16,185,129,0.1)' : 'rgba(239,68,68,0.1)',
          color: message.includes('✅') ? '#047857' : '#b91c1c', fontSize: '14px'
        }}>{message}</div>}
      </div>

      {/* 添加照片提示条 */}
      {addPhotoId && (
        <div style={{
          padding: '16px 20px',
          marginBottom: '20px',
          borderRadius: '12px',
          background: 'linear-gradient(135deg, #6366f1 0%, #8b5cf6 100%)',
          color: '#fff',
          display: 'flex',
          alignItems: 'center',
          gap: '16px',
          boxShadow: '0 4px 12px rgba(99,102,241,0.3)'
        }}>
          {photoToAdd && (
            <div style={{
              width: '60px',
              height: '60px',
              borderRadius: '8px',
              background: photoToAdd.image_path 
                ? `url(${photoToAdd.image_path}) center/cover` 
                : 'rgba(255,255,255,0.2)',
              flexShrink: 0
            }} />
          )}
          <div style={{ flex: 1 }}>
            <div style={{ fontWeight: 'bold', fontSize: '16px', marginBottom: '4px' }}>
              📸 添加照片到数据库
            </div>
            <div style={{ fontSize: '13px', opacity: 0.9 }}>
              {selectedDb 
                ? '当前位置：' + breadcrumb.map(b => b.name).join(' / ') + ' — 点击下方"添加到此处"按钮'
                : '请选择一个数据库，进入后选择分类层级，然后点击"添加到此处"按钮'}
            </div>
          </div>
          <button 
            onClick={cancelAddPhoto}
            style={{
              padding: '8px 16px',
              borderRadius: '8px',
              border: '1px solid rgba(255,255,255,0.3)',
              background: 'rgba(255,255,255,0.15)',
              color: '#fff',
              cursor: 'pointer',
              fontSize: '13px',
              flexShrink: 0
            }}
          >
            取消
          </button>
        </div>
      )}

      {/* 搜索框 */}
      <div style={{ marginBottom: '20px', position: 'relative' }}>
        <div style={{ display: 'flex', gap: '10px' }}>
          <div style={{ flex: 1, position: 'relative' }}>
            <Search size={18} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', opacity: 0.5 }} />
            <input
              type="text"
              placeholder="搜索数据库、分类、条目..."
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && handleSearch()}
              style={{
                width: '100%', padding: '12px 12px 12px 44px',
                borderRadius: '10px',
                border: darkMode ? '1px solid #374151' : '1px solid #e5e7eb',
                background: darkMode ? '#1f2937' : '#fff',
                color: darkMode ? '#fff' : '#000',
                fontSize: '14px', boxSizing: 'border-box'
              }}
            />
          </div>
          <button onClick={handleSearch} style={{
            padding: '12px 24px', borderRadius: '10px', border: 'none',
            background: 'linear-gradient(135deg,#6366f1 0%,#8b5cf6 100%)',
            color: '#fff', cursor: 'pointer', fontSize: '14px'
          }}>
            搜索
          </button>
        </div>
      </div>

      {/* 搜索结果 */}
      {searchResults && (
        <div className="glass-surface" style={{
          padding: '24px', borderRadius: '12px', marginBottom: '20px',
          background: darkMode ? '#1f2937' : '#fff',
          border: darkMode ? '1px solid #374151' : '1px solid #e5e7eb'
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
            <h3 style={{ margin: 0 }}>搜索结果 ({searchResults.total})</h3>
            <button onClick={() => setSearchResults(null)} style={{ border: 'none', background: 'transparent', cursor: 'pointer' }}>
              <X size={18} />
            </button>
          </div>
          
          {searchResults.databases.length > 0 && (
            <div style={{ marginBottom: '16px' }}>
              <h4 style={{ margin: '0 0 8px', fontSize: '14px', opacity: 0.7 }}>数据库</h4>
              {searchResults.databases.map(db => (
                <div key={db.id} style={{ padding: '8px 12px', borderRadius: '6px', background: darkMode ? '#374151' : '#f3f4f6', marginBottom: '4px', cursor: 'pointer' }}
                  onClick={() => { setSearchResults(null); enterDb(db) }}
                >
                  <Database size={14} style={{ display: 'inline', verticalAlign: 'middle', marginRight: '6px', color: db.color }} />
                  {db.name}
                </div>
              ))}
            </div>
          )}
          
          {searchResults.categories.length > 0 && (
            <div style={{ marginBottom: '16px' }}>
              <h4 style={{ margin: '0 0 8px', fontSize: '14px', opacity: 0.7 }}>分类</h4>
              {searchResults.categories.map(cat => (
                <div key={cat.id} style={{ padding: '8px 12px', borderRadius: '6px', background: darkMode ? '#374151' : '#f3f4f6', marginBottom: '4px' }}>
                  <Folder size={14} style={{ display: 'inline', verticalAlign: 'middle', marginRight: '6px', color: cat.color }} />
                  {cat.name}
                  <span style={{ fontSize: '12px', opacity: 0.6, marginLeft: '8px' }}>- {cat.database_name}</span>
                </div>
              ))}
            </div>
          )}
          
          {searchResults.entries.length > 0 && (
            <div>
              <h4 style={{ margin: '0 0 8px', fontSize: '14px', opacity: 0.7 }}>条目</h4>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: '8px' }}>
                {searchResults.entries.map(entry => (
                  <div key={entry.id} style={{
                    borderRadius: '6px', overflow: 'hidden',
                    background: darkMode ? '#374151' : '#f3f4f6',
                  }}>
                    <div style={{
                      height: '80px',
                      background: entry.image_path ? `url(${entry.image_path}) center/cover` : '#e5e7eb'
                    }} />
                    <div style={{ padding: '6px', fontSize: '12px' }}>{entry.title}</div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* 新建数据库 */}
      <div className="glass-surface" style={{
        padding: '24px', borderRadius: '12px', marginBottom: '20px',
        background: darkMode ? '#1f2937' : '#fff',
        border: darkMode ? '1px solid #374151' : '1px solid #e5e7eb'
      }}>
        <h2 style={{ margin: '0 0 12px', fontSize: '18px' }}><Database size={18} style={{ verticalAlign: 'middle', marginRight: '6px' }} /> 添加新数据库</h2>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 120px', gap: '10px', marginBottom: '10px' }}>
          <input placeholder="名称 *（如：中国高铁列车）" value={newDb.name} onChange={e => setNewDb({ ...newDb, name: e.target.value })}
            style={{ padding: '10px', borderRadius: '8px', border: darkMode ? '1px solid #374151' : '1px solid #e5e7eb', background: darkMode ? '#111827' : '#f8fafc', color: darkMode ? '#fff' : '#000' }} />
          <input placeholder="交通工具类型提示（如：复兴号、和谐号）" value={newDb.vehicle_type_hint} onChange={e => setNewDb({ ...newDb, vehicle_type_hint: e.target.value })}
            style={{ padding: '10px', borderRadius: '8px', border: darkMode ? '1px solid #374151' : '1px solid #e5e7eb', background: darkMode ? '#111827' : '#f8fafc', color: darkMode ? '#fff' : '#000' }} />
          <input type="color" value={newDb.color} onChange={e => setNewDb({ ...newDb, color: e.target.value })}
            style={{ padding: '4px', borderRadius: '8px', border: darkMode ? '1px solid #374151' : '1px solid #e5e7eb', height: '44px', cursor: 'pointer' }} />
        </div>
        <input placeholder="描述（可选）" value={newDb.description} onChange={e => setNewDb({ ...newDb, description: e.target.value })}
          style={{ padding: '10px', borderRadius: '8px', border: darkMode ? '1px solid #374151' : '1px solid #e5e7eb', background: darkMode ? '#111827' : '#f8fafc', color: darkMode ? '#fff' : '#000', width: '100%', boxSizing: 'border-box', marginBottom: '12px' }} />
        <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
          <button onClick={handleAddDb} style={{ padding: '10px 20px', borderRadius: '8px', border: 'none', background: 'linear-gradient(135deg,#6366f1 0%,#8b5cf6 100%)', color: '#fff', cursor: 'pointer', fontSize: '14px' }}>
            <Plus size={16} style={{ display: 'inline', verticalAlign: 'middle' }} /> 创建数据库
          </button>
        </div>
      </div>

      {/* 数据库列表 */}
      {loading ? (
        <div style={{ textAlign: 'center', padding: '40px' }}>加载中...</div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: '16px' }}>
          {databases.length === 0 && (
            <div className="glass-surface" style={{ padding: '40px', textAlign: 'center', background: darkMode ? '#1f2937' : '#fff', borderRadius: '12px', border: darkMode ? '1px solid #374151' : '1px solid #e5e7eb', gridColumn: '1 / -1' }}>
              暂无数据库，请在上方创建第一个。
            </div>
          )}
          {databases.map((db, idx) => (
            <div key={db.id} className="glass-surface" style={{
              borderRadius: '14px',
              background: darkMode ? '#1f2937' : '#fff',
              border: '1px solid ' + (darkMode ? '#374151' : '#e5e7eb'),
              padding: '20px',
              cursor: 'pointer',
              transition: 'transform 0.15s ease, box-shadow 0.15s ease',
              boxShadow: '0 1px 3px rgba(0,0,0,0.06)'
            }}
            onMouseEnter={e => { e.currentTarget.style.transform = 'translateY(-3px)'; e.currentTarget.style.boxShadow = '0 8px 20px rgba(0,0,0,0.08)' }}
            onMouseLeave={e => { e.currentTarget.style.transform = 'translateY(0)'; e.currentTarget.style.boxShadow = '0 1px 3px rgba(0,0,0,0.06)' }}
            >
              {editingId === db.id ? (
                <div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', marginBottom: '8px' }}>
                    <input placeholder="名称" value={editForm.name} onChange={e => setEditForm({ ...editForm, name: e.target.value })}
                      style={{ padding: '8px', borderRadius: '6px', border: darkMode ? '1px solid #374151' : '1px solid #e5e7eb', background: darkMode ? '#111827' : '#f8fafc', color: darkMode ? '#fff' : '#000' }} />
                    <input placeholder="类型提示" value={editForm.vehicle_type_hint} onChange={e => setEditForm({ ...editForm, vehicle_type_hint: e.target.value })}
                      style={{ padding: '8px', borderRadius: '6px', border: darkMode ? '1px solid #374151' : '1px solid #e5e7eb', background: darkMode ? '#111827' : '#f8fafc', color: darkMode ? '#fff' : '#000' }} />
                  </div>
                  <input placeholder="描述" value={editForm.description} onChange={e => setEditForm({ ...editForm, description: e.target.value })}
                    style={{ padding: '8px', borderRadius: '6px', border: darkMode ? '1px solid #374151' : '1px solid #e5e7eb', background: darkMode ? '#111827' : '#f8fafc', color: darkMode ? '#fff' : '#000', width: '100%', boxSizing: 'border-box', marginBottom: '8px' }} />
                  <button onClick={() => saveEditDb(db.id)} style={{ padding: '8px 16px', borderRadius: '6px', border: 'none', background: '#10b981', color: '#fff', cursor: 'pointer' }}><Save size={14} style={{ display: 'inline', verticalAlign: 'middle' }} /> 保存</button>
                </div>
              ) : (
                <>
                  <div onClick={() => enterDb(db)} style={{ display: 'flex', gap: '16px', alignItems: 'flex-start' }}>
                    <div style={{
                      width: '56px', height: '56px', borderRadius: '12px',
                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                      flexShrink: 0,
                      background: db.cover_image 
                        ? `url(${getMediaUrl(db.cover_image)}) center/cover`
                        : (db.color || '#6366f1') + '25',
                      color: db.color || '#6366f1'
                    }}>
                      {!db.cover_image && <Database size={28} />}
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <h3 style={{ margin: '0 0 6px 0', fontSize: '18px' }}>{db.name}</h3>
                      {db.description && <p style={{ fontSize: '13px', opacity: 0.7, margin: '0 0 6px 0', lineHeight: 1.5 }}>{db.description}</p>}
                      {db.vehicle_type_hint && <p style={{ fontSize: '12px', opacity: 0.6, margin: '0', fontStyle: 'italic' }}>示例：{db.vehicle_type_hint}</p>}
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginTop: '14px', paddingTop: '14px', borderTop: '1px solid ' + (darkMode ? '#374151' : '#f3f4f6') }}>
                    <button onClick={(e) => { e.stopPropagation(); openCoverPicker('database', db.id) }} style={{ padding: '6px 10px', borderRadius: '6px', border: '1px solid #6366f1', color: '#6366f1', background: 'transparent', cursor: 'pointer', fontSize: '12px' }}>
                      <Image size={12} style={{ display: 'inline', verticalAlign: 'middle', marginRight: '4px' }} /> 封面
                    </button>
                    <button onClick={(e) => { e.stopPropagation(); openEditDb(db) }} style={{ padding: '6px 10px', borderRadius: '6px', border: '1px solid #667eea', background: 'transparent', color: '#667eea', cursor: 'pointer', fontSize: '12px' }}>
                      <Edit2 size={12} style={{ display: 'inline', verticalAlign: 'middle', marginRight: '4px' }} /> 编辑
                    </button>
                    <button onClick={(e) => { e.stopPropagation(); handleDeleteDb(db.id) }} style={{ padding: '6px 10px', borderRadius: '6px', border: '1px solid #ef4444', background: 'transparent', color: '#ef4444', cursor: 'pointer', fontSize: '12px' }}>
                      <Trash2 size={12} style={{ display: 'inline', verticalAlign: 'middle', marginRight: '4px' }} /> 删除
                    </button>
                  </div>
                </>
              )}
            </div>
          ))}
        </div>
      )}

      {/* 封面选择弹窗 */}
      {showCoverPicker && (
        <div style={{
          position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
          background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000
        }} onClick={() => setShowCoverPicker(null)}>
          <div
            className="glass-surface"
            style={{
              background: darkMode ? '#1f2937' : '#fff',
              borderRadius: '12px', padding: '24px', maxWidth: '800px', maxHeight: '80vh', width: '90%', overflow: 'auto'
            }}
            onClick={e => e.stopPropagation()}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
              <h3 style={{ margin: 0 }}>选择封面图片</h3>
              <button onClick={() => setShowCoverPicker(null)} style={{ border: 'none', background: 'transparent', cursor: 'pointer' }}>
                <X size={20} />
              </button>
            </div>
            <div style={{ marginBottom: '16px' }}>
              <input 
                type="file" 
                accept="image/*" 
                ref={coverInputRef} 
                onChange={handleCoverUpload}
                style={{ display: 'none' }}
              />
              <button 
                onClick={() => coverInputRef.current?.click()}
                style={{ padding: '8px 16px', borderRadius: '8px', border: 'none', background: '#6366f1', color: '#fff', cursor: 'pointer' }}
              >
                <Upload size={16} style={{ display: 'inline', verticalAlign: 'middle', marginRight: '6px' }} /> 上传新图片
              </button>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(120px, 1fr))', gap: '10px' }}>
              {coverPhotos.map(photo => (
                <div
                  key={photo.id}
                  onClick={() => selectCover(photo)}
                  style={{
                    height: '100px', borderRadius: '8px', cursor: 'pointer',
                    background: photo.image_path ? `url(${photo.image_path}) center/cover` : '#e5e7eb',
                    border: '2px solid transparent', transition: 'border-color 0.2s'
                  }}
                  onMouseEnter={e => e.currentTarget.style.borderColor = '#6366f1'}
                  onMouseLeave={e => e.currentTarget.style.borderColor = 'transparent'}
                />
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export default AdminDatabases
