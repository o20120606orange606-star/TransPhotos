import { useState, useEffect, useCallback } from 'react'
import { Link } from 'react-router-dom'
import { Star, ChevronUp, ChevronDown, Import as ImportIcon, Save, Grid, Maximize2, Search, Check, X, Loader2, Image as ImageIcon } from 'lucide-react'
import { useAuth } from '../../contexts/AuthContext.jsx'
import './FeaturedManager.css'

function FeaturedManager({ darkMode }) {
  const { user } = useAuth()
  const token = localStorage.getItem('transphotos_token')
  const [photos, setPhotos] = useState([])          // 全部照片
  const [displayMode, setDisplayMode] = useState('classic') // classic / hero
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [toast, setToast] = useState(null)
  const [search, setSearch] = useState('')

  // 精选状态管理（本地编辑，保存时提交）
  const [featuredIds, setFeaturedIds] = useState([])   // 有序精选 id 列表

  const showToast = (msg, type = 'success') => {
    setToast({ msg, type })
    setTimeout(() => setToast(null), 2600)
  }

  const loadData = useCallback(() => {
    setLoading(true)
    fetch('/api/admin/featured', { headers: { Authorization: `Bearer ${token}` } })
      .then(r => r.json())
      .then(data => {
        if (data.success) {
          setPhotos(data.photos || [])
          setDisplayMode(data.displayMode || 'classic')
          const featured = (data.photos || [])
            .filter(p => p.featured)
            .sort((a, b) => (a.featured_order || 0) - (b.featured_order || 0))
            .map(p => p.id)
          setFeaturedIds(featured)
        }
        setLoading(false)
      })
      .catch(() => setLoading(false))
  }, [token])
  useEffect(() => { loadData() }, [loadData])

  const featuredPhotos = photos.filter(p => featuredIds.includes(p.id))
  const nonFeatured = photos.filter(p => !featuredIds.includes(p.id))

  const toggleFeatured = (id) => {
    setFeaturedIds(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id])
  }

  const moveUp = (index) => {
    if (index <= 0) return
    setFeaturedIds(prev => {
      const next = [...prev]
      ;[next[index - 1], next[index]] = [next[index], next[index - 1]]
      return next
    })
  }
  const moveDown = (index) => {
    if (index >= featuredIds.length - 1) return
    setFeaturedIds(prev => {
      const next = [...prev]
      ;[next[index + 1], next[index]] = [next[index], next[index + 1]]
      return next
    })
  }

  const saveFeatured = async () => {
    setSaving(true)
    try {
      // 先保存顺序与精选集合
      const reorderRes = await fetch('/api/admin/featured/reorder', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids: featuredIds })
      })
      const reorderData = await reorderRes.json()
      if (!reorderData.success) throw new Error(reorderData.error || '保存失败')

      // 再保存展示模式
      const displayRes = await fetch('/api/admin/featured/display', {
        method: 'PUT',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ displayMode })
      })
      const displayData = await displayRes.json()
      if (!displayData.success) throw new Error(displayData.error || '保存展示模式失败')

      showToast('已保存，前台精选已更新')
      loadData()
    } catch (e) {
      showToast(e.message || '保存失败', 'error')
    } finally {
      setSaving(false)
    }
  }

  // 快速批量：把当前搜索结果全部设为精选/全部取消
  const batchAdd = () => {
    const targets = nonFeatured.filter(p =>
      !search.trim() || (p.title || '').toLowerCase().includes(search.toLowerCase()) || (p.username || '').toLowerCase().includes(search.toLowerCase())
    )
    const ids = targets.map(p => p.id)
    setFeaturedIds(prev => [...new Set([...prev, ...ids])])
  }
  const batchClear = () => {
    setFeaturedIds([])
  }

  const canManage = user?.role === 'admin' || user?.role === 'superadmin'

  return (
    <div className={`featured-manager ${darkMode ? 'dark' : 'light'}`}>
      <div className="featured-manager-header">
        <div>
          <h1><Star size={26} /> 精选管理</h1>
          <p>设置精选作品、调整展示顺序，并选择首页的展示模式</p>
        </div>
        <button className="featured-save-btn" onClick={saveFeatured} disabled={saving}>
          {saving ? <Loader2 size={18} className="spin" /> : <Save size={18} />}
          {saving ? '保存中...' : '点击保存并运用'}
        </button>
      </div>

      {!canManage && (
        <div className="featured-manager-empty">您没有管理精选的权限</div>
      )}

      {canManage && (
        <>
          {/* 展示模式切换 */}
          <div className="featured-mode-section">
            <h2 className="featured-section-label">首页展示模式</h2>
            <div className="featured-mode-options">
              <button
                className={`featured-mode-option ${displayMode === 'classic' ? 'active' : ''}`}
                onClick={() => setDisplayMode('classic')}
              >
                <Grid size={26} />
                <div>
                  <div className="featured-mode-name">经典模式</div>
                  <div className="featured-mode-desc">当前配置，以小卡片网格展示</div>
                </div>
                {displayMode === 'classic' && <Check size={18} className="featured-mode-check" />}
              </button>
              <button
                className={`featured-mode-option ${displayMode === 'hero' ? 'active' : ''}`}
                onClick={() => setDisplayMode('hero')}
              >
                <Maximize2 size={26} />
                <div>
                  <div className="featured-mode-name">大幅照片模式</div>
                  <div className="featured-mode-desc">大图轮播，每3秒自动切换，带过渡动画</div>
                </div>
                {displayMode === 'hero' && <Check size={18} className="featured-mode-check" />}
              </button>
            </div>
            <p className="featured-mode-hint">点击「保存并运用」后，首页立即切换到所选模式。大幅照片模式在首页为全宽大图轮播。</p>
          </div>

          <div className="featured-manager-body">
            {/* 左：精选作品（有序） */}
            <div className="featured-panel featured-panel-selected">
              <div className="featured-panel-header">
                <h2 className="featured-panel-title">
                  <Star size={20} /> 已精选 <span className="featured-count">{featuredIds.length}</span>
                </h2>
                <button className="featured-plain-btn" onClick={batchClear}>全部移除</button>
              </div>
              {featuredIds.length === 0 ? (
                <div className="featured-panel-empty">
                  <Star size={40} />
                  <p>还没有精选作品</p>
                  <p className="featured-panel-empty-sub">从右侧照片中点击「精选」添加</p>
                </div>
              ) : (
                <ul className="featured-list">
                  {featuredPhotos.map((p, i) => (
                    <li key={p.id} className="featured-list-item">
                      <span className="featured-order-badge">{i + 1}</span>
                      <img src={p.thumbnail_url || p.thumbnail_path || p.image_url || p.image_path} alt="" className="featured-thumb" loading="lazy" decoding="async" />
                      <div className="featured-item-info">
                        <div className="featured-item-title">{p.title || '未命名作品'}</div>
                        <div className="featured-item-sub">{p.username || '未知用户'}</div>
                      </div>
                      <div className="featured-item-actions">
                        <button onClick={() => moveUp(i)} disabled={i === 0} title="上移"><ChevronUp size={16} /></button>
                        <button onClick={() => moveDown(i)} disabled={i === featuredIds.length - 1} title="下移"><ChevronDown size={16} /></button>
                        <button onClick={() => toggleFeatured(p.id)} className="featured-remove-btn" title="移除精选"><X size={16} /></button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* 右：全部照片 */}
            <div className="featured-panel featured-panel-all">
              <div className="featured-panel-header">
                <h2 className="featured-panel-title"><ImageIcon size={20} /> 全部照片</h2>
                <div className="featured-panel-header-actions">
                  <div className="featured-search">
                    <Search size={15} />
                    <input
                      value={search}
                      onChange={e => setSearch(e.target.value)}
                      placeholder="搜索标题/作者"
                    />
                  </div>
                  <button className="featured-plain-btn" onClick={batchAdd}>
                    <ImportIcon size={14} /> 批量精选当前结果
                  </button>
                </div>
              </div>
              {nonFeatured.filter(p => !search.trim() || (p.title || '').toLowerCase().includes(search.toLowerCase()) || (p.username || '').toLowerCase().includes(search.toLowerCase())).length === 0 ? (
                <div className="featured-panel-empty">
                  <p>没有可添加的照片</p>
                </div>
              ) : (
                <ul className="featured-all-grid">
                  {nonFeatured
                    .filter(p => !search.trim() || (p.title || '').toLowerCase().includes(search.toLowerCase()) || (p.username || '').toLowerCase().includes(search.toLowerCase()))
                    .map(p => (
                      <li key={p.id} className="featured-all-card">
                        <Link to={`/photo/${p.id}`} target="_blank" className="featured-all-img-wrap">
                          <img src={p.thumbnail_url || p.thumbnail_path || p.image_url || p.image_path} alt="" className="featured-all-img" loading="lazy" decoding="async" />
                        </Link>
                        <div className="featured-all-title">{p.title || '未命名'}</div>
                        <button className="featured-add-btn" onClick={() => toggleFeatured(p.id)}>设为精选</button>
                      </li>
                    ))}
                </ul>
              )}
            </div>
          </div>
        </>
      )}

      {toast && (
        <div className={`featured-toast ${toast.type === 'error' ? 'error' : ''}`}>
          {toast.msg}
        </div>
      )}
    </div>
  )
}

export default FeaturedManager