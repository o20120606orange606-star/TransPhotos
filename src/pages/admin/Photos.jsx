import { useState, useEffect, useCallback } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { X, Image as ImageIcon, Loader2, Eye, Edit3, CheckSquare, Square, Check, Trash2, ThumbsUp, ThumbsDown, FolderOpen, Undo, AlertTriangle } from 'lucide-react'
import { useAuth } from '../../contexts/AuthContext.jsx'
import './AdminPhotos.css'

function AdminPhotos({ darkMode }) {
  const navigate = useNavigate()
  const [photos, setPhotos] = useState([])
  const [loading, setLoading] = useState(true)
  const [filter, setFilter] = useState('pending')
  const [search, setSearch] = useState('')
  const { user } = useAuth()
  const token = localStorage.getItem('transphotos_token')

  // 批量选择状态
  const [selectedIds, setSelectedIds] = useState(new Set())
  const [selectMode, setSelectMode] = useState(false)

  // 批量操作弹窗
  const [batchModal, setBatchModal] = useState(null) // null | { action: 'reject'|'delete'|'category', reason?: string }
  const [batchReason, setBatchReason] = useState('')
  const [batchCategoryId, setBatchCategoryId] = useState('')
  const [categories, setCategories] = useState([])
  const [batchProcessing, setBatchProcessing] = useState(false)
  const [batchResult, setBatchResult] = useState(null)

  // 结果提示
  const [toast, setToast] = useState(null)

  const showToast = (msg, type = 'success') => {
    setToast({ msg, type })
    setTimeout(() => setToast(null), 3000)
  }

  const loadPhotos = useCallback(() => {
    setLoading(true)
    setSelectedIds(new Set())
    setSelectMode(false)
    fetch(`/api/admin/all-photos?status=${filter}&search=${search}`, {
      headers: { Authorization: `Bearer ${token}` }
    })
      .then(res => res.json())
      .then(data => {
        if (data.success) setPhotos(data.photos)
        setLoading(false)
      })
      .catch(() => setLoading(false))
  }, [filter, search, token])

  useEffect(() => { loadPhotos() }, [loadPhotos])

  // 加载分类列表
  useEffect(() => {
    fetch('/api/categories/all', {
      headers: { Authorization: `Bearer ${token}` }
    })
      .then(res => res.json())
      .then(data => {
        if (Array.isArray(data)) setCategories(data)
        else if (data.categories) setCategories(data.categories)
      })
      .catch(() => {})
  }, [token])

  const handleDelete = (id, e) => {
    e.stopPropagation()
    if (!confirm('确定删除这张照片？')) return
    fetch(`/api/admin/photos/${id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` }
    })
      .then(res => res.json())
      .then(data => { if (data.success) loadPhotos() })
  }

  const handleCardClick = (photoId) => {
    if (selectMode) {
      toggleSelect(photoId)
      return
    }
    navigate(`/admin/photos/${photoId}/review`)
  }

  // ----- 批量选择逻辑 -----
  const toggleSelect = (id) => {
    setSelectedIds(prev => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      if (next.size === 0) setSelectMode(false)
      return next
    })
  }

  const toggleSelectAll = () => {
    if (selectedIds.size === photos.length) {
      setSelectedIds(new Set())
      setSelectMode(false)
    } else {
      setSelectedIds(new Set(photos.map(p => p.id)))
      setSelectMode(true)
    }
  }

  const enterSelectMode = (id, e) => {
    e.stopPropagation()
    setSelectMode(true)
    setSelectedIds(new Set([id]))
  }

  // ----- 批量操作 -----
  const executeBatch = async () => {
    if (selectedIds.size === 0) return
    setBatchProcessing(true)

    const body = { ids: Array.from(selectedIds), action: batchModal.action }
    if (batchModal.action === 'reject' && batchReason.trim()) body.reason = batchReason.trim()
    if (batchModal.action === 'category' && batchCategoryId) body.category_id = parseInt(batchCategoryId)

    try {
      const res = await fetch('/api/admin/photos/batch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(body)
      })
      const data = await res.json()
      if (data.success) {
        setBatchResult(data)
        showToast(data.message || '批量操作成功')
        setSelectedIds(new Set())
        setSelectMode(false)
        setTimeout(() => loadPhotos(), 500)
      } else {
        showToast(data.error || '操作失败', 'error')
      }
    } catch (e) {
      showToast('网络错误，请重试', 'error')
    }
    setBatchProcessing(false)
    setBatchModal(null)
    setBatchReason('')
    setBatchCategoryId('')
  }

  const openBatchModal = (action) => {
    if (action === 'approve') {
      if (!confirm(`确定批量通过 ${selectedIds.size} 张照片？`)) return
      setBatchModal({ action: 'approve' })
      executeBatchDirect('approve')
      return
    }
    if (action === 'pending') {
      if (!confirm(`确定将 ${selectedIds.size} 张照片移回待审核？`)) return
      setBatchModal({ action: 'pending' })
      executeBatchDirect('pending')
      return
    }
    setBatchModal({ action })
  }

  const executeBatchDirect = async (action) => {
    setBatchProcessing(true)
    const body = { ids: Array.from(selectedIds), action }
    try {
      const res = await fetch('/api/admin/photos/batch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(body)
      })
      const data = await res.json()
      if (data.success) {
        showToast(data.message || '批量操作成功')
        setSelectedIds(new Set())
        setSelectMode(false)
        setTimeout(() => loadPhotos(), 500)
      } else {
        showToast(data.error || '操作失败', 'error')
      }
    } catch (e) {
      showToast('网络错误，请重试', 'error')
    }
    setBatchProcessing(false)
    setBatchModal(null)
  }

  const statusColors = {
    pending: { bg: 'rgba(245, 158, 11, 0.9)', text: '#fff', label: '待审核' },
    approved: { bg: 'rgba(16, 185, 129, 0.9)', text: '#fff', label: '已通过' },
    rejected: { bg: 'rgba(239, 68, 68, 0.9)', text: '#fff', label: '已拒绝' }
  }

  const actionLabels = {
    approve: '批量通过',
    reject: '批量拒绝',
    delete: '批量删除',
    category: '批量改分类',
    pending: '移回待审核'
  }

  const actionIcons = {
    approve: <ThumbsUp size={16} />,
    reject: <ThumbsDown size={16} />,
    delete: <Trash2 size={16} />,
    category: <FolderOpen size={16} />,
    pending: <Undo size={16} />
  }

  const actionColors = {
    approve: { bg: 'rgba(16, 185, 129, 0.1)', color: '#10b981', hover: 'rgba(16, 185, 129, 0.2)', border: 'rgba(16, 185, 129, 0.3)' },
    reject: { bg: 'rgba(239, 68, 68, 0.1)', color: '#ef4444', hover: 'rgba(239, 68, 68, 0.2)', border: 'rgba(239, 68, 68, 0.3)' },
    delete: { bg: 'rgba(239, 68, 68, 0.1)', color: '#ef4444', hover: 'rgba(239, 68, 68, 0.2)', border: 'rgba(239, 68, 68, 0.3)' },
    category: { bg: 'rgba(102, 126, 234, 0.1)', color: '#667eea', hover: 'rgba(102, 126, 234, 0.2)', border: 'rgba(102, 126, 234, 0.3)' },
    pending: { bg: 'rgba(245, 158, 11, 0.1)', color: '#f59e0b', hover: 'rgba(245, 158, 11, 0.2)', border: 'rgba(245, 158, 11, 0.3)' }
  }

  return (
    <div className={`admin-photos ${darkMode ? 'dark' : 'light'}`}>
      <div className="admin-container">
        <div className="admin-header">
          <div>
            <h1 className="admin-title">照片管理</h1>
            <Link to="/admin" className="admin-back-link">← 返回管理中心</Link>
          </div>
          <div className="admin-stats" style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            {selectMode && (
              <span style={{ color: '#667eea', fontWeight: 600, fontSize: '14px' }}>
                已选 {selectedIds.size} 张
              </span>
            )}
            {selectMode ? (
              <button
                className="cancel-select-btn"
                onClick={() => { setSelectedIds(new Set()); setSelectMode(false) }}
              >
                取消选择
              </button>
            ) : null}
            <span>共 {photos.length} 张照片</span>
          </div>
        </div>

        <div className="admin-filters">
          <select
            value={filter}
            onChange={e => setFilter(e.target.value)}
            className="filter-select"
          >
            <option value="all">全部</option>
            <option value="pending">待审核</option>
            <option value="approved">已通过</option>
            <option value="rejected">已拒绝</option>
          </select>
          <input
            type="text"
            placeholder="搜索标题/注册号/用户名..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="search-input"
          />
          <button
            className={`batch-mode-btn ${selectMode ? 'active' : ''}`}
            onClick={() => { setSelectMode(!selectMode); if (!selectMode) setSelectedIds(new Set()) }}
            title="批量选择模式"
          >
            <CheckSquare size={16} />
            {selectMode ? '退出批量' : '批量操作'}
          </button>
        </div>

        <div className="tips-bar">
          <Eye size={14} /> 
          {selectMode 
            ? '点击卡片选择/取消选择照片，底部工具栏执行批量操作' 
            : '点击卡片查看详细信息并审核照片，点击 ☑ 图标进入批量选择'}
        </div>

        {/* 批量操作工具栏 - 选中时显示 */}
        {selectMode && selectedIds.size > 0 && (
          <div className="batch-toolbar">
            <div className="batch-toolbar-left">
              <button className="select-all-btn" onClick={toggleSelectAll}>
                {selectedIds.size === photos.length ? <CheckSquare size={16} /> : <Square size={16} />}
                {selectedIds.size === photos.length ? '取消全选' : '全选'}
              </button>
              <span className="batch-count">已选 <strong>{selectedIds.size}</strong> 张</span>
            </div>
            <div className="batch-toolbar-actions">
              {['approve', 'reject', 'pending', 'category', 'delete'].map(action => {
                const c = actionColors[action]
                return (
                  <button
                    key={action}
                    className="batch-action-btn"
                    style={{
                      '--btn-bg': c.bg,
                      '--btn-color': c.color,
                      '--btn-hover': c.hover,
                      '--btn-border': c.border
                    }}
                    onClick={() => openBatchModal(action)}
                    disabled={batchProcessing}
                  >
                    {actionIcons[action]}
                    {actionLabels[action]}
                  </button>
                )
              })}
            </div>
          </div>
        )}

        {/* Toast 提示 */}
        {toast && (
          <div className={`batch-toast ${toast.type}`}>
            {toast.type === 'success' ? <Check size={16} /> : <AlertTriangle size={16} />}
            {toast.msg}
          </div>
        )}

        {loading ? (
          <div className="loading-state">
            <Loader2 size={32} style={{ animation: 'spin 1s linear infinite' }} />
            <span>加载中...</span>
          </div>
        ) : photos.length === 0 ? (
          <div className="empty-state">
            <ImageIcon size={48} className="empty-icon" />
            <p>暂无照片</p>
          </div>
        ) : (
          <div className="photos-grid">
            {photos.map(photo => {
              const isSelected = selectedIds.has(photo.id)
              return (
                <div
                  key={photo.id}
                  className={`photo-card ${isSelected ? 'selected' : ''} ${selectMode ? 'select-mode' : ''}`}
                  onClick={() => handleCardClick(photo.id)}
                >
                  {/* 选中覆盖层 */}
                  {isSelected && (
                    <div className="selected-overlay">
                      <Check size={40} />
                    </div>
                  )}
                  <div className="photo-image-container">
                    {/* 复选框 - 进入选择模式后显示 */}
                    {selectMode && (
                      <div className="photo-checkbox" onClick={(e) => { e.stopPropagation(); toggleSelect(photo.id) }}>
                        {isSelected ? <CheckSquare size={22} className="checkbox-checked" /> : <Square size={22} className="checkbox-unchecked" />}
                      </div>
                    )}
                    {/* 快速选择入口 - 非选择模式时显示 */}
                    {!selectMode && (
                      <div className="photo-select-trigger" onClick={(e) => enterSelectMode(photo.id, e)} title="选择此照片">
                        <Square size={16} />
                      </div>
                    )}
                    {photo.image_url ? (
                      photo.media_type === 'video' ? (
                        <video src={photo.image_url} className="photo-img" muted preload="metadata" playsInline />
                      ) : (
                        <img src={photo.image_url} alt={photo.title} className="photo-img" />
                      )
                    ) : (
                      <div className="photo-placeholder">
                        <ImageIcon size={40} />
                        <span>文件加载失败</span>
                      </div>
                    )}
                    <span className="status-badge" style={{ background: statusColors[photo.status]?.bg || '#999', color: statusColors[photo.status]?.text || '#fff' }}>
                      {statusColors[photo.status]?.label || photo.status}
                    </span>
                    {!selectMode && (
                      <div className="card-hover-overlay">
                        <Edit3 size={24} />
                        <span>查看详情并审核</span>
                      </div>
                    )}
                  </div>
                  <div className="photo-info">
                    <h3 className="photo-title">{photo.title || '无标题'}</h3>
                    <div className="photo-meta">
                      <div>用户: {photo.username}</div>
                      <div>邮箱: {photo.email}</div>
                      {photo.registration && <div>注册号: {photo.registration}</div>}
                      {photo.category_name && <div>分类: {photo.category_name}</div>}
                    </div>
                    <div className="photo-actions">
                      {photo.status === 'pending' && (
                        <button className="review-btn-primary" onClick={(e) => { e.stopPropagation(); navigate(`/admin/photos/${photo.id}/review`) }}>
                          <Edit3 size={14} /> 审核
                        </button>
                      )}
                      {photo.status !== 'pending' && (
                        <button className="review-btn-secondary" onClick={(e) => { e.stopPropagation(); navigate(`/admin/photos/${photo.id}/review`) }}>
                          <Eye size={14} /> 查看
                        </button>
                      )}
                      <button
                        className="delete-btn"
                        onClick={(e) => handleDelete(photo.id, e)}
                      >
                        <X size={14} /> 删除
                      </button>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>

      {/* 批量拒绝弹窗 */}
      {batchModal?.action === 'reject' && (
        <div className="batch-modal-overlay" onClick={() => setBatchModal(null)}>
          <div className="batch-modal" onClick={e => e.stopPropagation()}>
            <div className="batch-modal-header">
              <h3>批量拒绝照片</h3>
              <button className="modal-close-btn" onClick={() => setBatchModal(null)}><X size={18} /></button>
            </div>
            <div className="batch-modal-body">
              <p>将拒绝 <strong>{selectedIds.size}</strong> 张照片，可填写拒绝理由（选填）：</p>
              <textarea
                className="batch-reason-input"
                placeholder="输入拒绝理由（可选）..."
                value={batchReason}
                onChange={e => setBatchReason(e.target.value)}
                rows={3}
              />
            </div>
            <div className="batch-modal-footer">
              <button className="modal-cancel-btn" onClick={() => setBatchModal(null)}>取消</button>
              <button className="modal-confirm-btn reject-btn" onClick={executeBatch} disabled={batchProcessing}>
                {batchProcessing ? <Loader2 size={16} style={{ animation: 'spin 1s linear infinite' }} /> : null}
                确认拒绝
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 批量改分类弹窗 */}
      {batchModal?.action === 'category' && (
        <div className="batch-modal-overlay" onClick={() => setBatchModal(null)}>
          <div className="batch-modal" onClick={e => e.stopPropagation()}>
            <div className="batch-modal-header">
              <h3>批量修改分类</h3>
              <button className="modal-close-btn" onClick={() => setBatchModal(null)}><X size={18} /></button>
            </div>
            <div className="batch-modal-body">
              <p>将 <strong>{selectedIds.size}</strong> 张照片的分类修改为：</p>
              <select
                className="batch-category-select"
                value={batchCategoryId}
                onChange={e => setBatchCategoryId(e.target.value)}
              >
                <option value="">请选择分类</option>
                {categories.map(cat => (
                  <option key={cat.id} value={cat.id}>{cat.name}</option>
                ))}
              </select>
            </div>
            <div className="batch-modal-footer">
              <button className="modal-cancel-btn" onClick={() => setBatchModal(null)}>取消</button>
              <button
                className="modal-confirm-btn"
                onClick={executeBatch}
                disabled={batchProcessing || !batchCategoryId}
              >
                {batchProcessing ? <Loader2 size={16} style={{ animation: 'spin 1s linear infinite' }} /> : null}
                确认修改
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 批量删除弹窗 */}
      {batchModal?.action === 'delete' && (
        <div className="batch-modal-overlay" onClick={() => setBatchModal(null)}>
          <div className="batch-modal" onClick={e => e.stopPropagation()}>
            <div className="batch-modal-header">
              <h3>批量删除照片</h3>
              <button className="modal-close-btn" onClick={() => setBatchModal(null)}><X size={18} /></button>
            </div>
            <div className="batch-modal-body">
              <div className="batch-delete-warning">
                <AlertTriangle size={24} />
                <p>确定要删除选中的 <strong>{selectedIds.size}</strong> 张照片？</p>
              </div>
              <p className="batch-delete-hint">照片将被移至回收站，可在回收站中恢复。</p>
            </div>
            <div className="batch-modal-footer">
              <button className="modal-cancel-btn" onClick={() => setBatchModal(null)}>取消</button>
              <button className="modal-confirm-btn reject-btn" onClick={executeBatch} disabled={batchProcessing}>
                {batchProcessing ? <Loader2 size={16} style={{ animation: 'spin 1s linear infinite' }} /> : null}
                确认删除
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export default AdminPhotos