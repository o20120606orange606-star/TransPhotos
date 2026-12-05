import { useState, useEffect, useRef } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { motion } from 'framer-motion'
import { User, FileImage, Heart, Settings, Camera, Calendar, MapPin, Edit, TrendingUp, X, Mail, Lock, AlertTriangle, Check, Image, Plus, Users, UserCheck, Globe, MessageSquare, Eye, Clock, Zap } from 'lucide-react'
import { useAuth } from '../contexts/AuthContext.jsx'
import PhotoCard from '../components/common/PhotoCard'
import './Profile.css'

function SelfProfile({ darkMode }) {
  const { user, loading: authLoading, logout, authHeaders, authJsonHeaders, updateUser } = useAuth()
  const navigate = useNavigate()

  const [activeTab, setActiveTab] = useState('photos')
  const [photoFilter, setPhotoFilter] = useState('all')
  const [photos, setPhotos] = useState([])
  const [photosLoading, setPhotosLoading] = useState(true)
  const [posts, setPosts] = useState([])
  const [postsLoading, setPostsLoading] = useState(true)
  const [message, setMessage] = useState(null)

  const [followers, setFollowers] = useState([])
  const [following, setFollowing] = useState([])
  const [followersLoading, setFollowersLoading] = useState(false)
  const [followingLoading, setFollowingLoading] = useState(false)
  const [followCounts, setFollowCounts] = useState({ followers: 0, following: 0 })

  const [editOpen, setEditOpen] = useState(false)
  const [editForm, setEditForm] = useState({ name: '', bio: '', location: '' })
  const [editSaving, setEditSaving] = useState(false)

  const [savingTitleId, setSavingTitleId] = useState(null)
  const [batchSaving, setBatchSaving] = useState(false)

  const avatarInputRef = useRef(null)
  const [avatarLoading, setAvatarLoading] = useState(false)

  const [emailForm, setEmailForm] = useState({ email: '', code: '' })
  const [emailSending, setEmailSending] = useState(false)
  const [emailSaving, setEmailSaving] = useState(false)

  const [passwordForm, setPasswordForm] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' })
  const [passwordSaving, setPasswordSaving] = useState(false)

  const [deleteOpen, setDeleteOpen] = useState(false)
  const [deletePassword, setDeletePassword] = useState('')
  const [deleteSaving, setDeleteSaving] = useState(false)

  const showMsg = (text, type = 'info') => {
    setMessage({ text, type })
    setTimeout(() => setMessage(null), 3500)
  }

  const avatarUrl = (avatar) => {
    if (!avatar) return ''
    if (avatar.startsWith('http')) return avatar
    return avatar.startsWith('/uploads') ? avatar : `/uploads/${avatar}`
  }

  // 加载自己的照片
  async function loadMyPhotos() {
    setPhotosLoading(true)
    try {
      const res = await fetch('/api/user/photos', { headers: authHeaders() })
      if (res.ok) {
        const data = await res.json()
        if (data.success) setPhotos(data.photos || [])
      }
    } catch (e) {
      console.error('加载作品失败', e)
    } finally {
      setPhotosLoading(false)
    }
  }

  // 加载自己的论坛帖子
  async function loadMyPosts() {
    setPostsLoading(true)
    try {
      const res = await fetch('/api/user/forum-posts', { headers: authHeaders() })
      if (res.ok) {
        const data = await res.json()
        if (data.success) setPosts(data.posts || [])
      }
    } catch (e) {
      console.error('加载帖子失败', e)
    } finally {
      setPostsLoading(false)
    }
  }

  // 加载粉丝和关注列表
  async function loadFollows() {
    setFollowingLoading(true)
    fetch('/api/user/following', { headers: authJsonHeaders() })
      .then(r => r.json())
      .then(data => {
        if (data.success) {
          setFollowing(data.users || [])
          setFollowCounts(prev => ({ ...prev, following: (data.users || []).length }))
        }
      })
      .catch(() => {})
      .finally(() => setFollowingLoading(false))

    setFollowersLoading(true)
    fetch('/api/user/followers', { headers: authJsonHeaders() })
      .then(r => r.json())
      .then(data => {
        if (data.success) {
          setFollowers(data.users || [])
          setFollowCounts(prev => ({ ...prev, followers: (data.users || []).length }))
        }
      })
      .catch(() => {})
      .finally(() => setFollowersLoading(false))
  }

  // 登录用户变化时，初始化数据
  useEffect(() => {
    if (authLoading) return
    if (!user) return
    setEditForm({
      name: user.name || user.username || '',
      bio: user.bio || '',
      location: user.location || ''
    })
    loadMyPhotos()
    loadMyPosts()
    loadFollows()
  }, [user, authLoading])

  // 称号佩戴
  const setDisplayedTitles = async (titleIds) => {
    setBatchSaving(true)
    try {
      const res = await fetch('/api/user/displayed-titles', {
        method: 'PUT',
        headers: authJsonHeaders(),
        body: JSON.stringify({ title_ids: titleIds })
      })
      const data = await res.json()
      if (data.success && updateUser) {
        updateUser({ displayed_titles: data.displayed_titles })
      }
    } catch (e) {
      showMsg('操作失败，请重试', 'error')
    } finally {
      setBatchSaving(false)
    }
  }

  const toggleTitleWorn = async (titleId) => {
    const displayedTitles = parseTitles(user.displayed_titles)
    const wornIds = displayedTitles.map(t => t.id)
    const nextIds = wornIds.includes(titleId)
      ? wornIds.filter(id => id !== titleId)
      : [...wornIds, titleId]
    setSavingTitleId(titleId)
    try {
      const res = await fetch('/api/user/displayed-titles', {
        method: 'PUT',
        headers: authJsonHeaders(),
        body: JSON.stringify({ title_ids: nextIds })
      })
      const data = await res.json()
      if (data.success && updateUser) {
        updateUser({ displayed_titles: data.displayed_titles })
        showMsg(nextIds.includes(titleId) ? '已佩戴' : '已取消佩戴', 'success')
      }
    } catch (e) {
      showMsg('操作失败，请重试', 'error')
    } finally {
      setSavingTitleId(null)
    }
  }

  // 头像上传
  const handleAvatarPick = () => avatarInputRef.current?.click()

  const handleAvatarChange = async (e) => {
    const file = e.target.files && e.target.files[0]
    if (!file || !user) return
    if (!file.type.startsWith('image/')) {
      showMsg('请选择图片文件', 'error')
      return
    }
    setAvatarLoading(true)
    try {
      const formData = new FormData()
      formData.append('avatar', file)
      const res = await fetch('/api/user/avatar', {
        method: 'POST',
        headers: authHeaders(),
        body: formData
      })
      const data = await res.json()
      if (data.success) {
        updateUser({ avatar: data.avatar })
        showMsg('头像已更新', 'success')
      } else {
        showMsg(data.error || '上传失败', 'error')
      }
    } catch (err) {
      showMsg('网络错误，请检查后端服务', 'error')
    } finally {
      setAvatarLoading(false)
      if (avatarInputRef.current) avatarInputRef.current.value = ''
    }
  }

  // 编辑资料
  const handleEditSave = async () => {
    setEditSaving(true)
    try {
      const res = await fetch('/api/user/profile', {
        method: 'PUT',
        headers: authJsonHeaders(),
        body: JSON.stringify(editForm)
      })
      const data = await res.json()
      if (data.success) {
        updateUser({
          name: editForm.name || user.username,
          bio: editForm.bio,
          location: editForm.location
        })
        setEditOpen(false)
        showMsg('资料已更新', 'success')
      } else {
        showMsg(data.error || '保存失败', 'error')
      }
    } catch (err) {
      showMsg('网络错误', 'error')
    } finally {
      setEditSaving(false)
    }
  }

  const handleSendEmailCode = async () => {
    if (!emailForm.email) { showMsg('请填写新邮箱', 'error'); return }
    setEmailSending(true)
    try {
      const res = await fetch('/api/user/email/send-code', {
        method: 'POST',
        headers: authJsonHeaders(),
        body: JSON.stringify({ email: emailForm.email })
      })
      const data = await res.json()
      if (data.success) showMsg(data.message || '验证码已发送', 'success')
      else showMsg(data.error || '发送失败', 'error')
    } catch (err) {
      showMsg('网络错误', 'error')
    } finally {
      setEmailSending(false)
    }
  }

  const handleEmailSave = async () => {
    if (!emailForm.email || !emailForm.code) { showMsg('请填写邮箱和验证码', 'error'); return }
    setEmailSaving(true)
    try {
      const res = await fetch('/api/user/email', {
        method: 'PUT',
        headers: authJsonHeaders(),
        body: JSON.stringify(emailForm)
      })
      const data = await res.json()
      if (data.success) {
        updateUser({ email: data.email || emailForm.email })
        setEmailForm({ email: '', code: '' })
        showMsg('邮箱已更新', 'success')
      } else {
        showMsg(data.error || '验证失败', 'error')
      }
    } catch (err) {
      showMsg('网络错误', 'error')
    } finally {
      setEmailSaving(false)
    }
  }

  const handlePasswordSave = async () => {
    if (!passwordForm.currentPassword || !passwordForm.newPassword) {
      showMsg('请填写完整信息', 'error'); return
    }
    if (passwordForm.newPassword.length < 6) {
      showMsg('新密码至少6个字符', 'error'); return
    }
    if (passwordForm.newPassword !== passwordForm.confirmPassword) {
      showMsg('两次输入的新密码不一致', 'error'); return
    }
    setPasswordSaving(true)
    try {
      const res = await fetch('/api/user/password', {
        method: 'PUT',
        headers: authJsonHeaders(),
        body: JSON.stringify({
          currentPassword: passwordForm.currentPassword,
          newPassword: passwordForm.newPassword
        })
      })
      const data = await res.json()
      if (data.success) {
        setPasswordForm({ currentPassword: '', newPassword: '', confirmPassword: '' })
        showMsg('密码已更新', 'success')
      } else {
        showMsg(data.error || '更新失败', 'error')
      }
    } catch (err) {
      showMsg('网络错误', 'error')
    } finally {
      setPasswordSaving(false)
    }
  }

  const handleDeleteAccount = async () => {
    if (!deletePassword) { showMsg('请输入密码确认', 'error'); return }
    setDeleteSaving(true)
    try {
      const res = await fetch('/api/user/account', {
        method: 'DELETE',
        headers: authJsonHeaders(),
        body: JSON.stringify({ password: deletePassword })
      })
      const data = await res.json()
      if (data.success) {
        showMsg('账号已注销，再见！', 'success')
        setTimeout(() => {
          logout()
          window.location.href = '/login'
        }, 1500)
      } else {
        showMsg(data.error || '注销失败', 'error')
      }
    } catch (err) {
      showMsg('网络错误', 'error')
    } finally {
      setDeleteSaving(false)
    }
  }

  // 加载状态判断
  if (authLoading) {
    return (
      <div className={`profile-page ${darkMode ? 'dark' : 'light'}`}>
        <div className="profile-loading">
          <div className="spinner"></div>
          <p>正在加载...</p>
        </div>
      </div>
    )
  }

  if (!user) {
    return (
      <div className={`profile-page ${darkMode ? 'dark' : 'light'}`}>
        <div className="profile-loading">
          <p>请先登录后查看个人中心</p>
        </div>
      </div>
    )
  }

  const parseTitles = (raw) => {
    if (!Array.isArray(raw) || raw.length === 0) return []
    return raw.map(t =>
      typeof t === 'object' && t !== null ? t : { id: t, name: String(t), icon: '🎖️', bg_color: '#ede9fe', text_color: '#7c3aed', border_color: '#8b5cf6' }
    )
  }

  const displayName = user.name || user.username
  const allTitles = parseTitles(user.titles)
  const displayedTitles = parseTitles(user.displayed_titles)
  const wornTitles = displayedTitles
  const joinDate = user.created_at ? new Date(user.created_at).toISOString().slice(0, 10) : '2024-01-01'

  const stats = {
    photos: user.photo_count ?? photos.length,
    posts: posts.length,
    followers: followCounts.followers,
    following: followCounts.following,
    likes: user.total_likes || photos.reduce((s, p) => s + (p.likes || 0), 0)
  }

  const pendingPhotos = photos.filter(p => p.status === 'pending')
  const approvedPhotos = photos.filter(p => p.status === 'approved')
  const rejectedPhotos = photos.filter(p => p.status === 'rejected')

  const filteredPhotos = photoFilter === 'all' 
    ? photos 
    : photos.filter(p => p.status === photoFilter)

  const photoFilterTabs = [
    { id: 'all', label: '全部', count: photos.length },
    { id: 'approved', label: '已通过', count: approvedPhotos.length },
    { id: 'pending', label: '待审核', count: pendingPhotos.length },
    { id: 'rejected', label: '未通过', count: rejectedPhotos.length }
  ]

  const tabs = [
    { id: 'photos', label: '我的作品', icon: <FileImage size={18} />, count: stats.photos },
    { id: 'posts', label: '我的帖子', icon: <Globe size={18} />, count: stats.posts },
    { id: 'followers', label: '我的粉丝', icon: <Users size={18} />, count: stats.followers },
    { id: 'following', label: '我的关注', icon: <UserCheck size={18} />, count: stats.following },
    { id: 'settings', label: '账户设置', icon: <Settings size={18} /> }
  ]

  return (
    <div className={`profile-page ${darkMode ? 'dark' : 'light'}`}>
      {message && (
        <div className={`global-message ${message.type}`}>
          {message.type === 'success' && <Check size={18} />}
          {message.type === 'error' && <AlertTriangle size={18} />}
          <span>{message.text}</span>
        </div>
      )}

      <div className="profile-header">
        <div className="header-background"></div>
        <div className="profile-container">
          <motion.div
            className="profile-info"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
          >
            <div className="avatar-wrapper" onClick={handleAvatarPick} title="点击更换头像">
              {avatarLoading ? (
                <div className="avatar-loading"><div className="spinner small"></div></div>
              ) : (
                user.avatar ? (
                  <img src={avatarUrl(user.avatar)} alt={displayName} className="avatar" />
                ) : (
                  <div className="avatar avatar-default">
                    <User size={48} />
                  </div>
                )
              )}
              <button className="edit-avatar-btn" onClick={(e) => { e.stopPropagation(); handleAvatarPick() }}>
                <Camera size={16} />
              </button>
              <input
                type="file"
                ref={avatarInputRef}
                accept="image/*"
                style={{ display: 'none' }}
                onChange={handleAvatarChange}
              />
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
                        borderColor: t.border_color,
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
              <p className="username">@{user.username}</p>
              <p className="bio">{user.bio || '还没有个人简介，点击"编辑资料"介绍一下自己吧~'}</p>

              <div className="user-meta">
                {user.location && (
                  <span className="meta-item">
                    <MapPin size={14} />
                    {user.location}
                  </span>
                )}
                <span className="meta-item">
                  <Calendar size={14} />
                  加入于 {joinDate}
                </span>
                {user.email && (
                  <span className="meta-item">
                    <Mail size={14} />
                    {user.email}
                  </span>
                )}
              </div>
            </div>

            <button className="edit-profile-btn" onClick={() => setEditOpen(true)}>
              <Edit size={16} />
              编辑资料
            </button>
          </motion.div>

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
            <div className="stat-item clickable" onClick={() => setActiveTab('posts')} title="点击查看帖子">
              <div className="stat-value">{stats.posts}</div>
              <div className="stat-label">帖子</div>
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
                <TrendingUp size={18} color="#8b5cf6" /> 我的称号
                <span style={{ fontSize: '12px', color: '#9ca3af', fontWeight: 400, marginLeft: '4px' }}>
                  已获得 {allTitles.length} · 佩戴 {wornTitles.length}
                </span>
              </h3>
              {allTitles.length > 0 && (
                <div style={{ display: 'flex', gap: '8px' }}>
                  <button
                    onClick={() => setDisplayedTitles(allTitles.map(t => t.id))}
                    disabled={batchSaving}
                    style={{
                      padding: '5px 12px',
                      borderRadius: '8px',
                      border: '1px solid #8b5cf6',
                      background: 'transparent',
                      color: '#8b5cf6',
                      cursor: batchSaving ? 'wait' : 'pointer',
                      fontSize: '12px',
                      fontWeight: 500
                    }}
                  >
                    一键全部佩戴
                  </button>
                  <button
                    onClick={() => setDisplayedTitles([])}
                    disabled={batchSaving}
                    style={{
                      padding: '5px 12px',
                      borderRadius: '8px',
                      border: '1px solid #e5e7eb',
                      background: 'transparent',
                      color: darkMode ? '#d1d5db' : '#6b7280',
                      cursor: batchSaving ? 'wait' : 'pointer',
                      fontSize: '12px',
                      fontWeight: 500
                    }}
                  >
                    一键取消全部
                  </button>
                </div>
              )}
            </div>

            {allTitles.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '28px 20px', color: '#9ca3af' }}>
                <div style={{ fontSize: '42px', marginBottom: '8px' }}>🎖️</div>
                <p style={{ margin: '0 0 4px', fontSize: '14px' }}>还没有获得任何称号</p>
                <p style={{ margin: 0, fontSize: '12px', color: '#9ca3af' }}>
                  上传优质作品、积极参与社区互动，管理员可能授予你称号~
                </p>
              </div>
            ) : (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
                {allTitles.map((t, i) => {
                  const isWorn = wornTitles.some(w => w.id === t.id)
                  const isSaving = savingTitleId === t.id
                  const titleText = `${t.description || t.name} — 点击${isWorn ? '取消' : ''}佩戴`
                  const borderCol = isWorn ? t.border_color : (darkMode ? '#4b5563' : '#e5e7eb')
                  return (
                    <div
                      key={i}
                      onClick={() => !isSaving && toggleTitleWorn(t.id)}
                      title={titleText}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '6px',
                        padding: '8px 14px',
                        borderRadius: '14px',
                        fontSize: '14px',
                        fontWeight: 500,
                        background: isWorn ? t.bg_color : (darkMode ? '#374151' : '#f9fafb'),
                        color: isWorn ? t.text_color : (darkMode ? '#d1d5db' : '#6b7280'),
                        border: `1px solid ${borderCol}`,
                        cursor: isSaving ? 'wait' : 'pointer',
                        transition: 'all 0.18s ease',
                        boxShadow: isWorn ? `0 2px 8px ${borderCol}40` : 'none',
                        opacity: isSaving ? 0.6 : 1,
                        userSelect: 'none',
                        minWidth: '120px'
                      }}
                    >
                      <span style={{ fontSize: '16px' }}>{t.icon || '🎖️'}</span>
                      <span style={{ flex: 1 }}>{t.name}</span>
                      {isWorn ? (
                        <Check size={14} color={t.text_color} style={{ marginLeft: '6px' }} />
                      ) : (
                        <Plus size={14} style={{ marginLeft: '6px', opacity: 0.6 }} />
                      )}
                    </div>
                  )
                })}
              </div>
            )}

            <p style={{ margin: '12px 0 0', fontSize: '11px', color: '#9ca3af', textAlign: 'left' }}>
              💡 点击称号卡片即可"佩戴/取消佩戴"，佩戴的称号将显示在你的姓名旁
            </p>
          </motion.div>
        </div>
      </div>

      <div className="profile-content">
        <div className="profile-container">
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

          <motion.div
            className="tab-content"
            key={activeTab}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
          >
            {activeTab === 'photos' && (
              <>
                <div className="content-header">
                  <h2>我的作品</h2>
                  <div className="stats-summary">
                    <TrendingUp size={16} />
                    <span>共 {photos.length} 张作品</span>
                  </div>
                </div>
                
                {/* 子标签页 */}
                <div style={{ display: 'flex', gap: '8px', marginBottom: '20px', flexWrap: 'wrap' }}>
                  {photoFilterTabs.map(tab => (
                    <button
                      key={tab.id}
                      onClick={() => setPhotoFilter(tab.id)}
                      style={{
                        padding: '8px 16px',
                        borderRadius: '20px',
                        border: 'none',
                        cursor: 'pointer',
                        fontSize: '13px',
                        fontWeight: photoFilter === tab.id ? '600' : '400',
                        background: photoFilter === tab.id 
                          ? 'linear-gradient(135deg, #667eea, #764ba2)' 
                          : darkMode ? '#1e293b' : '#f3f4f6',
                        color: photoFilter === tab.id ? '#fff' : 'inherit'
                      }}
                    >
                      {tab.label}
                      {tab.count > 0 && (
                        <span style={{ marginLeft: '6px', opacity: 0.8 }}>({tab.count})</span>
                      )}
                    </button>
                  ))}
                </div>
                
                {photosLoading ? (
                  <div className="profile-loading"><div className="spinner"></div><p>加载作品中...</p></div>
                ) : filteredPhotos.length > 0 ? (
                  <div className="photos-grid">
                    {filteredPhotos.map((photo, index) => (
                      <motion.div
                        key={photo.id}
                        initial={{ opacity: 0, y: 20 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: index * 0.05 }}
                        style={{ position: 'relative' }}
                      >
                        {/* 状态标签 */}
                        {photo.status === 'pending' && (
                          <div style={{
                            position: 'absolute',
                            top: '12px',
                            left: '12px',
                            zIndex: 10,
                            padding: '4px 10px',
                            borderRadius: '20px',
                            background: 'rgba(245, 158, 11, 0.9)',
                            color: '#fff',
                            fontSize: '11px',
                            fontWeight: '600',
                            backdropFilter: 'blur(4px)'
                          }}>
                            <Clock size={12} style={{ display: 'inline', verticalAlign: 'middle', marginRight: '3px' }} />
                            待审核
                            {photo.queue_info && (
                              <span style={{ marginLeft: '4px' }}>
                                (第{photo.queue_info.position}位)
                              </span>
                            )}
                          </div>
                        )}
                        {photo.status === 'rejected' && (
                          <div style={{
                            position: 'absolute',
                            top: '12px',
                            left: '12px',
                            zIndex: 10,
                            padding: '4px 10px',
                            borderRadius: '20px',
                            background: 'rgba(239, 68, 68, 0.9)',
                            color: '#fff',
                            fontSize: '11px',
                            fontWeight: '600',
                            backdropFilter: 'blur(4px)'
                          }}>
                            未通过
                          </div>
                        )}
                        
                        <PhotoCard photo={{
                          ...photo,
                          photographer: user.name || user.username
                        }} darkMode={darkMode} />
                        {/* 拒绝理由 */}
                        {photo.status === 'rejected' && photo.reject_reason && (
                          <div style={{
                            marginTop: '8px',
                            padding: '8px 12px',
                            borderRadius: '8px',
                            background: darkMode ? 'rgba(239, 68, 68, 0.1)' : 'rgba(239, 68, 68, 0.05)',
                            fontSize: '12px',
                            color: '#ef4444',
                            borderLeft: '3px solid #ef4444'
                          }}>
                            <strong>拒绝理由：</strong>{photo.reject_reason}
                          </div>
                        )}
                      </motion.div>
                    ))}
                  </div>
                ) : (
                  <div className="empty-state">
                    <Image size={48} />
                    <p>
                      {photoFilter === 'pending' && '暂无待审核的作品'}
                      {photoFilter === 'approved' && '暂无已通过的作品'}
                      {photoFilter === 'rejected' && '暂无未通过的作品'}
                      {photoFilter === 'all' && '还没有上传作品，快去"上传照片"吧！'}
                    </p>
                  </div>
                )}
              </>
            )}

            {activeTab === 'posts' && (
              <>
                <div className="content-header">
                  <h2>我的帖子</h2>
                  <div className="stats-summary">
                    <MessageSquare size={16} />
                    <span>共 {posts.length} 篇帖子</span>
                  </div>
                </div>
                {postsLoading ? (
                  <div className="profile-loading"><div className="spinner"></div><p>加载帖子中...</p></div>
                ) : posts.length > 0 ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                    {posts.map((post, index) => (
                      <motion.div
                        key={post.id}
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: index * 0.03 }}
                        onClick={() => navigate(`/forum/${post.id}`)}
                        style={{
                          background: darkMode ? '#1e293b' : '#fff',
                          borderRadius: '12px',
                          padding: '16px 20px',
                          border: darkMode ? '1px solid #334155' : '1px solid #e5e7eb',
                          cursor: 'pointer',
                          transition: 'all 0.2s'
                        }}
                        onMouseEnter={e => e.currentTarget.style.transform = 'translateY(-2px)'}
                        onMouseLeave={e => e.currentTarget.style.transform = 'translateY(0)'}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px', flexWrap: 'wrap' }}>
                          <span style={{
                            fontSize: '12px', padding: '2px 10px', borderRadius: '12px',
                            background: (post.category_color || '#6366f1') + '20',
                            color: post.category_color || '#6366f1',
                            display: 'inline-flex', alignItems: 'center', gap: '4px'
                          }}>
                            {post.category_name}
                          </span>
                          {post.status === 'pending' && (
                            <span style={{ fontSize: '11px', padding: '2px 8px', borderRadius: '4px', background: '#fef3c7', color: '#d97706' }}>审核中</span>
                          )}
                          {post.is_pinned && (
                            <span style={{ fontSize: '11px', padding: '2px 8px', borderRadius: '4px', background: '#dbeafe', color: '#2563eb' }}>置顶</span>
                          )}
                          {post.is_essence && (
                            <span style={{ fontSize: '11px', padding: '2px 8px', borderRadius: '4px', background: '#fce7f3', color: '#db2777' }}>精华</span>
                          )}
                          <span style={{ fontSize: '12px', opacity: 0.5, marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: '4px' }}>
                            <Clock size={12} />
                            {new Date(post.created_at).toLocaleDateString('zh-CN', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                          </span>
                        </div>
                        <h3 style={{ margin: '0 0 6px', fontSize: '16px' }}>{post.title}</h3>
                        {post.content && (
                          <p style={{
                            margin: 0, fontSize: '13px', opacity: 0.6, lineHeight: 1.6,
                            display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden'
                          }}>
                            {String(post.content).replace(/<[^>]*>/g, '')}
                          </p>
                        )}
                        <div style={{ display: 'flex', gap: '16px', marginTop: '10px', fontSize: '12px', opacity: 0.5 }}>
                          <span style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                            <Eye size={12} /> {post.views || 0}
                          </span>
                          <span style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                            <MessageSquare size={12} /> {post.comment_count || 0}
                          </span>
                          <span style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                            <Heart size={12} /> {post.likes || 0}
                          </span>
                        </div>
                      </motion.div>
                    ))}
                  </div>
                ) : (
                  <div className="empty-state">
                    <Globe size={48} />
                    <p>还没有发布帖子，去论坛分享你的见解吧！</p>
                    <Link to="/forum/create" style={{ color: '#6366f1', textDecoration: 'none', marginTop: '8px', display: 'inline-block' }}>
                      发布第一篇帖子 →
                    </Link>
                  </div>
                )}
              </>
            )}

            {activeTab === 'followers' && (
              <>
                <div className="content-header">
                  <h2>我的粉丝</h2>
                  <div className="stats-summary">
                    <Users size={16} />
                    <span>共 {followers.length} 位粉丝</span>
                  </div>
                </div>
                {followersLoading ? (
                  <div className="profile-loading"><div className="spinner"></div><p>加载中...</p></div>
                ) : followers.length > 0 ? (
                  <div className="user-grid">
                    {followers.map(u => (
                      <div key={u.id} className="user-card">
                        <div className="user-card-avatar">
                          {u.avatar ? <img src={u.avatar} alt="" /> : <User size={28} />}
                        </div>
                        <div className="user-card-info">
                          <div className="user-card-name">{u.name || u.username}</div>
                          <div className="user-card-meta">{u.photo_count || 0} 作品 · {u.followers || 0} 粉丝</div>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="empty-state">
                    <Users size={48} />
                    <p>还没有粉丝，继续发布优质作品吸引粉丝吧！</p>
                  </div>
                )}
              </>
            )}

            {activeTab === 'following' && (
              <>
                <div className="content-header">
                  <h2>我的关注</h2>
                  <div className="stats-summary">
                    <UserCheck size={16} />
                    <span>共关注 {following.length} 位摄影师</span>
                  </div>
                </div>
                {followingLoading ? (
                  <div className="profile-loading"><div className="spinner"></div><p>加载中...</p></div>
                ) : following.length > 0 ? (
                  <div className="user-grid">
                    {following.map(u => (
                      <div key={u.id} className="user-card">
                        <div className="user-card-avatar">
                          {u.avatar ? <img src={u.avatar} alt="" /> : <User size={28} />}
                        </div>
                        <div className="user-card-info">
                          <div className="user-card-name">{u.name || u.username}</div>
                          <div className="user-card-meta">{u.photo_count || 0} 作品 · {u.followers || 0} 粉丝</div>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="empty-state">
                    <UserCheck size={48} />
                    <p>还没有关注任何人，去作品集发现优秀摄影师吧！</p>
                  </div>
                )}
              </>
            )}

            {activeTab === 'settings' && (
              <div className="settings-form">
                <h2>账户设置</h2>

                <div className="settings-section">
                  <h3><Mail size={18} /> 重新绑定邮箱</h3>
                  <p className="section-hint">当前邮箱：<strong>{user.email}</strong></p>
                  <div className="form-group">
                    <label>新邮箱</label>
                    <input
                      type="email"
                      placeholder="请输入新邮箱"
                      value={emailForm.email}
                      onChange={(e) => setEmailForm({ ...emailForm, email: e.target.value })}
                    />
                  </div>
                  <div className="form-group form-group-row">
                    <div style={{ flex: 1 }}>
                      <label>验证码</label>
                      <input
                        type="text"
                        placeholder="6位验证码"
                        value={emailForm.code}
                        onChange={(e) => setEmailForm({ ...emailForm, code: e.target.value })}
                      />
                    </div>
                    <button
                      className="secondary-btn"
                      onClick={handleSendEmailCode}
                      disabled={emailSending}
                    >
                      {emailSending ? '发送中...' : '发送验证码'}
                    </button>
                  </div>
                  <button className="save-btn" onClick={handleEmailSave} disabled={emailSaving}>
                    {emailSaving ? '验证中...' : '确认更改邮箱'}
                  </button>
                </div>

                <div className="settings-section">
                  <h3><Lock size={18} /> 更改密码</h3>
                  <div className="form-group">
                    <label>当前密码</label>
                    <input
                      type="password"
                      placeholder="请输入当前密码"
                      value={passwordForm.currentPassword}
                      onChange={(e) => setPasswordForm({ ...passwordForm, currentPassword: e.target.value })}
                    />
                  </div>
                  <div className="form-group">
                    <label>新密码（至少6个字符）</label>
                    <input
                      type="password"
                      placeholder="请输入新密码"
                      value={passwordForm.newPassword}
                      onChange={(e) => setPasswordForm({ ...passwordForm, newPassword: e.target.value })}
                    />
                  </div>
                  <div className="form-group">
                    <label>确认新密码</label>
                    <input
                      type="password"
                      placeholder="再次输入新密码"
                      value={passwordForm.confirmPassword}
                      onChange={(e) => setPasswordForm({ ...passwordForm, confirmPassword: e.target.value })}
                    />
                  </div>
                  <button className="save-btn" onClick={handlePasswordSave} disabled={passwordSaving}>
                    {passwordSaving ? '保存中...' : '更新密码'}
                  </button>
                </div>

                <div className="settings-section danger-section">
                  <h3><AlertTriangle size={18} /> 注销账号</h3>
                  <p className="section-hint warning">
                    ⚠️ 账号注销后无法恢复，所有作品和数据将被冻结，请谨慎操作！
                  </p>
                  <button
                    className="danger-btn"
                    onClick={() => setDeleteOpen(true)}
                  >
                    注销当前账号
                  </button>
                </div>
              </div>
            )}
          </motion.div>
        </div>
      </div>

      {editOpen && (
        <div className="modal-overlay" onClick={() => setEditOpen(false)}>
          <motion.div
            className="modal-content"
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-header">
              <h2>编辑资料</h2>
              <button className="modal-close" onClick={() => setEditOpen(false)}><X size={20} /></button>
            </div>
            <div className="modal-body">
              <div className="form-group">
                <label>昵称</label>
                <input
                  type="text"
                  placeholder="你的显示名称"
                  value={editForm.name}
                  onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                />
              </div>
              <div className="form-group">
                <label>个人简介</label>
                <textarea
                  rows={3}
                  placeholder="一句话介绍自己..."
                  value={editForm.bio}
                  onChange={(e) => setEditForm({ ...editForm, bio: e.target.value })}
                />
              </div>
              <div className="form-group">
                <label>所在地</label>
                <input
                  type="text"
                  placeholder="如：北京 / 上海"
                  value={editForm.location}
                  onChange={(e) => setEditForm({ ...editForm, location: e.target.value })}
                />
              </div>
            </div>
            <div className="modal-footer">
              <button className="secondary-btn" onClick={() => setEditOpen(false)}>取消</button>
              <button className="save-btn" onClick={handleEditSave} disabled={editSaving}>
                {editSaving ? '保存中...' : '保存'}
              </button>
            </div>
          </motion.div>
        </div>
      )}

      {deleteOpen && (
        <div className="modal-overlay" onClick={() => setDeleteOpen(false)}>
          <motion.div
            className="modal-content danger-modal"
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-header">
              <h2>确认注销账号</h2>
              <button className="modal-close" onClick={() => setDeleteOpen(false)}><X size={20} /></button>
            </div>
            <div className="modal-body">
              <div className="warning-box">
                <AlertTriangle size={28} />
                <div>
                  <p><strong>此操作不可撤销！</strong></p>
                  <p>注销后账号将被冻结，作品将无法再编辑，数据保留但不可登录。</p>
                </div>
              </div>
              <div className="form-group">
                <label>请输入密码以确认</label>
                <input
                  type="password"
                  placeholder="当前登录密码"
                  value={deletePassword}
                  onChange={(e) => setDeletePassword(e.target.value)}
                />
              </div>
            </div>
            <div className="modal-footer">
              <button className="secondary-btn" onClick={() => { setDeleteOpen(false); setDeletePassword('') }}>取消</button>
              <button className="danger-btn" onClick={handleDeleteAccount} disabled={deleteSaving}>
                {deleteSaving ? '处理中...' : '确认注销'}
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </div>
  )
}

export default SelfProfile
