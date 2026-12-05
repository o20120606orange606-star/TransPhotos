import { useState, useEffect, useRef } from 'react'
import { useParams, Link, useNavigate } from 'react-router-dom'
import { motion } from 'framer-motion'
import { User, FileImage, Calendar, MapPin, Check, Image, Plus, Users, UserCheck, AlertTriangle, Mail } from 'lucide-react'
import { useAuth } from '../contexts/AuthContext.jsx'
import PhotoCard from '../components/common/PhotoCard'
import './Profile.css'

function UserProfile({ darkMode }) {
  // === 所有 hooks 必须在组件顶层 ===
  const { id } = useParams()
  const navigate = useNavigate()
  const { user, authJsonHeaders } = useAuth()
  const mountedRef = useRef(false)

  const [profileUser, setProfileUser] = useState(null)
  const [photos, setPhotos] = useState([])
  const [photosLoading, setPhotosLoading] = useState(true)
  const [isFollowing, setIsFollowing] = useState(false)
  const [followToggling, setFollowToggling] = useState(false)
  const [message, setMessage] = useState(null)
  const [notFound, setNotFound] = useState(false)
  const [loading, setLoading] = useState(true)
  const [activeTab, setActiveTab] = useState('photos')

  // === 工具函数 ===
  const showMsg = (text, type = 'info') => {
    setMessage({ text, type })
    setTimeout(() => setMessage(null), 3500)
  }

  const avatarUrl = (avatar) => {
    if (!avatar) return ''
    if (avatar.startsWith('http')) return avatar
    return avatar.startsWith('/uploads') ? avatar : `/uploads/${avatar}`
  }

  const parseTitles = (raw) => {
    if (!Array.isArray(raw) || raw.length === 0) return []
    return raw.map(t =>
      typeof t === 'object' && t !== null
        ? t
        : { id: t, name: String(t), icon: '🎖️', bg_color: '#ede9fe', text_color: '#7c3aed', border_color: '#8b5cf6' }
    )
  }

  // === 数据加载 ===
  useEffect(() => {
    if (!id) return

    mountedRef.current = true
    setProfileUser(null)
    setPhotosLoading(true)
    setNotFound(false)
    setLoading(true)
    setIsFollowing(false)

    // 1. 加载用户资料
    fetch(`/api/users/${id}`)
      .then(r => r.json())
      .then(data => {
        if (!mountedRef.current) return
        if (data.success && data.user) {
          setProfileUser(data.user)
          setLoading(false)
        } else {
          setNotFound(true)
          setLoading(false)
        }
      })
      .catch(() => {
        if (mountedRef.current) {
          setNotFound(true)
          setLoading(false)
        }
      })

    // 2. 加载用户照片
    fetch(`/api/users/${id}/photos`)
      .then(r => r.json())
      .then(data => {
        if (mountedRef.current && data.success) {
          setPhotos(data.photos || [])
        }
      })
      .catch(() => {})
      .finally(() => {
        if (mountedRef.current) setPhotosLoading(false)
      })

    // 3. 如果已登录，检查关注状态
    if (user) {
      fetch(`/api/users/${id}/follow-status`, { headers: authJsonHeaders() })
        .then(r => r.json())
        .then(data => {
          if (mountedRef.current && data.success) {
            setIsFollowing(data.is_following || false)
          }
        })
        .catch(() => {})
    }

    return () => {
      mountedRef.current = false
    }
  }, [id, user])

  // === 关注/取消关注 ===
  const handleToggleFollow = async () => {
    if (!user) { showMsg('请先登录后操作', 'error'); return }
    setFollowToggling(true)
    try {
      const res = await fetch(`/api/users/${id}/follow`, {
        method: 'POST',
        headers: authJsonHeaders()
      })
      const data = await res.json()
      if (data.success) {
        setIsFollowing(data.is_following)
        showMsg(data.is_following ? '已关注' : '已取消关注', 'success')
      } else {
        showMsg(data.error || '操作失败', 'error')
      }
    } catch (e) {
      showMsg('网络错误，请重试', 'error')
    } finally {
      setFollowToggling(false)
    }
  }

  // === 渲染判断 ===
  // 加载中
  if (loading) {
    return (
      <div className={`profile-page ${darkMode ? 'dark' : 'light'}`}>
        <div className="profile-loading">
          <div className="spinner"></div>
          <p>正在加载用户资料...</p>
        </div>
      </div>
    )
  }

  // 用户不存在
  if (notFound || !profileUser) {
    return (
      <div className={`profile-page ${darkMode ? 'dark' : 'light'}`}>
        <div className="profile-loading">
          <p>该用户不存在</p>
          <Link to="/gallery" style={{ marginTop: '12px', color: '#8b5cf6' }}>返回作品集</Link>
        </div>
      </div>
    )
  }

  // === 渲染用户资料 ===
  const displayName = profileUser.name || profileUser.username || '匿名用户'
  // 从后端直接获取完整的称号对象，不需要转换
  const wornTitles = Array.isArray(profileUser.displayed_titles) && profileUser.displayed_titles.length > 0 && typeof profileUser.displayed_titles[0] === 'object'
    ? profileUser.displayed_titles.filter(t => t && t.id !== undefined)
    : (Array.isArray(profileUser.displayed_titles) ? [] : [])
  const allTitles = Array.isArray(profileUser.titles) && profileUser.titles.length > 0 && typeof profileUser.titles[0] === 'object'
    ? profileUser.titles.filter(t => t && t.id !== undefined)
    : (Array.isArray(profileUser.titles) ? [] : [])
  const joinDate = profileUser.created_at ? new Date(profileUser.created_at).toISOString().slice(0, 10) : '2024-01-01'

  const stats = {
    photos: profileUser.photo_count ?? photos.length,
    followers: profileUser.followers ?? 0,
    following: profileUser.following ?? 0,
    likes: profileUser.total_likes || 0
  }

  const tabs = [
    { id: 'photos', label: 'TA的作品', icon: <FileImage size={18} />, count: stats.photos },
    { id: 'followers', label: 'TA的粉丝', icon: <Users size={18} />, count: stats.followers },
    { id: 'following', label: 'TA的关注', icon: <UserCheck size={18} />, count: stats.following }
  ]

  return (
    <div className={`profile-page ${darkMode ? 'dark' : 'light'}`}>
      {/* 全局消息提示 */}
      {message && (
        <div className={`global-message ${message.type}`}>
          {message.type === 'success' && <Check size={18} />}
          {message.type === 'error' && <AlertTriangle size={18} />}
          <span>{message.text}</span>
        </div>
      )}

      {/* Header */}
      <div className="profile-header">
        <div className="header-background"></div>
        <div className="profile-container">
          {/* 用户信息 */}
          <motion.div
            className="profile-info"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
          >
            <div className="avatar-wrapper avatar-readonly">
              {profileUser.avatar ? (
                <img src={avatarUrl(profileUser.avatar)} alt={displayName} className="avatar" />
              ) : (
                <div className="avatar avatar-default">
                  <User size={48} />
                </div>
              )}
            </div>

            <div className="user-info">
              <div className="name-row">
                <h1>{displayName}</h1>
                <div className="user-titles">
                  {wornTitles.map((t, i) => (
                    <span
                      key={i}
                      className="user-title"
                      style={{
                        background: t.bg_color,
                        color: t.text_color,
                        border: `1px solid ${t.border_color}`,
                        padding: '2px 10px',
                        borderRadius: '12px',
                        fontSize: '13px',
                        fontWeight: 500,
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '4px'
                      }}
                      title={t.description || ''}
                    >
                      <span>{t.icon || '🎖️'}</span>
                      {t.name}
                    </span>
                  ))}
                </div>
              </div>
              <p className="username">@{profileUser.username}</p>
              <p className="bio">{profileUser.bio || '该用户还没有个人简介'}</p>

              <div className="user-meta">
                {profileUser.location && (
                  <span className="meta-item">
                    <MapPin size={14} />
                    {profileUser.location}
                  </span>
                )}
                <span className="meta-item">
                  <Calendar size={14} />
                  加入于 {joinDate}
                </span>
              </div>
            </div>

            <button
              className={`edit-profile-btn ${isFollowing ? 'following' : ''}`}
              onClick={handleToggleFollow}
              disabled={followToggling}
            >
              {followToggling ? '处理中...' : (isFollowing ? '✓ 已关注' : '+ 关注')}
            </button>
            {user && parseInt(id) !== user.id && (
              <button
                className="edit-profile-btn"
                style={{ background: 'linear-gradient(135deg, #6366f1, #8b5cf6)', color: '#fff', border: 'none', marginLeft: '8px' }}
                onClick={() => navigate(`/messages?userId=${id}`)}
              >
                <Mail size={16} style={{ marginRight: '6px' }} />
                私信
              </button>
            )}
          </motion.div>

          {/* 统计数据 */}
          <motion.div
            className="profile-stats"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 0.2 }}
          >
            <div className="stat-item clickable" onClick={() => setActiveTab('photos')} title="点击查看作品">
              <div className="stat-value">{stats.photos}</div>
              <div className="stat-label">作品</div>
            </div>
            <div className="stat-item clickable" onClick={() => setActiveTab('followers')} title="点击查看粉丝">
              <div className="stat-value">{stats.followers}</div>
              <div className="stat-label">粉丝</div>
            </div>
            <div className="stat-item clickable" onClick={() => setActiveTab('following')} title="点击查看关注">
              <div className="stat-value">{stats.following}</div>
              <div className="stat-label">关注</div>
            </div>
            <div className="stat-item">
              <div className="stat-value">{stats.likes}</div>
              <div className="stat-label">获赞</div>
            </div>
          </motion.div>

          {/* 佩戴的称号 */}
          {wornTitles.length > 0 && (
            <motion.div
              className="profile-titles-section"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.25 }}
              style={{
                padding: '20px',
                borderRadius: '14px',
                marginTop: '18px',
                background: darkMode ? '#1f2937' : '#ffffff',
                border: darkMode ? '1px solid #374151' : '1px solid #e5e7eb'
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px', flexWrap: 'wrap', gap: '10px' }}>
                <h3 style={{ margin: 0, fontSize: '16px', display: 'flex', alignItems: 'center', gap: '8px' }}>
                  🏅 TA佩戴的称号
                  <span style={{ fontSize: '12px', color: '#9ca3af', fontWeight: 400, marginLeft: '4px' }}>
                    共 {wornTitles.length} 个
                  </span>
                </h3>
              </div>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
                {wornTitles.map((t, i) => (
                  <div
                    key={i}
                    title={t.description || t.name}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '6px',
                      padding: '8px 14px',
                      borderRadius: '14px',
                      fontSize: '14px',
                      fontWeight: 500,
                      background: t.bg_color || '#ede9fe',
                      color: t.text_color || '#7c3aed',
                      border: `1px solid ${t.border_color || '#8b5cf6'}`,
                      cursor: 'default',
                      minWidth: '120px'
                    }}
                  >
                    <span style={{ fontSize: '16px' }}>{t.icon || '🎖️'}</span>
                    <span style={{ flex: 1 }}>{t.name}</span>
                  </div>
                ))}
              </div>
            </motion.div>
          )}
        </div>
      </div>

      {/* Content */}
      <div className="profile-content">
        <div className="profile-container">
          {/* Tabs */}
          <div className="profile-tabs">
            {tabs.map(tab => (
              <button
                key={tab.id}
                className={`tab-btn ${activeTab === tab.id ? 'active' : ''}`}
                onClick={() => setActiveTab(tab.id)}
              >
                {tab.icon}
                <span>{tab.label}</span>
                {tab.count !== undefined && <span className="tab-count">{tab.count}</span>}
              </button>
            ))}
          </div>

          {/* Tab Content */}
          <motion.div
            className="tab-content"
            key={activeTab}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
          >
            {/* 作品列表 */}
            {activeTab === 'photos' && (
              <>
                <div className="content-header">
                  <h2>TA的作品</h2>
                  <div className="stats-summary">
                    <FileImage size={16} />
                    <span>共 {photos.length} 张作品</span>
                  </div>
                </div>
                {photosLoading ? (
                  <div className="profile-loading"><div className="spinner"></div><p>加载作品中...</p></div>
                ) : photos.length > 0 ? (
                  <div className="photos-grid">
                    {photos.map((photo, index) => (
                      <motion.div
                        key={photo.id}
                        initial={{ opacity: 0, y: 20 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: index * 0.05 }}
                      >
                        <PhotoCard photo={{
                          ...photo,
                          photographer: profileUser.name || profileUser.username
                        }} darkMode={darkMode} />
                      </motion.div>
                    ))}
                  </div>
                ) : (
                  <div className="empty-state">
                    <Image size={48} />
                    <p>TA还没有上传任何作品</p>
                  </div>
                )}
              </>
            )}

            {/* 粉丝列表 */}
            {activeTab === 'followers' && (
              <>
                <div className="content-header">
                  <h2>TA的粉丝</h2>
                  <div className="stats-summary">
                    <Users size={16} />
                    <span>共 {stats.followers} 位粉丝</span>
                  </div>
                </div>
                <div className="empty-state">
                  <Users size={48} />
                  <p>粉丝列表暂不展示</p>
                </div>
              </>
            )}

            {/* 关注列表 */}
            {activeTab === 'following' && (
              <>
                <div className="content-header">
                  <h2>TA的关注</h2>
                  <div className="stats-summary">
                    <UserCheck size={16} />
                    <span>共关注 {stats.following} 位摄影师</span>
                  </div>
                </div>
                <div className="empty-state">
                  <UserCheck size={48} />
                  <p>关注列表暂不展示</p>
                </div>
              </>
            )}
          </motion.div>
        </div>
      </div>
    </div>
  )
}

export default UserProfile
