import { useState, useEffect, useRef } from 'react'
import { useParams } from 'react-router-dom'
import { motion } from 'framer-motion'
import { User, FileImage, Heart, Settings, Camera, Calendar, MapPin, Edit, TrendingUp, X, Mail, Lock, AlertTriangle, Check, Image, Plus, Users, UserCheck, MessageCircle, Eye, ThumbsUp } from 'lucide-react'
import { useAuth } from '../contexts/AuthContext.jsx'
import PhotoCard from '../components/common/PhotoCard'
import './Profile.css'

function Profile({ darkMode }) {
  const { id } = useParams()
  const { user, loading: authLoading, logout, authHeaders, authJsonHeaders, updateUser } = useAuth()

  // 统一的"当前展示用户"相关状态
  const [profileUserData, setProfileUserData] = useState(null)  // 最终展示的用户数据
  const [profileLoading, setProfileLoading] = useState(true)  // 统一的加载状态
  const [profileNotFound, setProfileNotFound] = useState(false)  // 用户不存在
  const [isOwn, setIsOwn] = useState(!id)  // 是否是自己的页面
  const [isFollowing, setIsFollowing] = useState(false)  // 对他人页面的关注状态

  const [activeTab, setActiveTab] = useState('photos')
  const [photos, setPhotos] = useState([])
  const [photosLoading, setPhotosLoading] = useState(true)
  const [forumPosts, setForumPosts] = useState([])
  const [forumPostsLoading, setForumPostsLoading] = useState(true)
  const [message, setMessage] = useState(null)

  // 粉丝/关注列表
  const [followers, setFollowers] = useState([])
  const [following, setFollowing] = useState([])
  const [followersLoading, setFollowersLoading] = useState(false)
  const [followingLoading, setFollowingLoading] = useState(false)
  const [followCounts, setFollowCounts] = useState({ followers: 0, following: 0 })

  // 编辑资料弹窗
  const [editOpen, setEditOpen] = useState(false)
  const [editForm, setEditForm] = useState({ name: '', bio: '', location: '' })
  const [editSaving, setEditSaving] = useState(false)

  // 称号佩戴管理
  const [savingTitleId, setSavingTitleId] = useState(null)
  const [batchSaving, setBatchSaving] = useState(false)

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

  // 切换单个称号的佩戴状态（只基于 displayed_titles，不做 fallback）
  const toggleTitleWorn = async (titleId) => {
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
  const avatarInputRef = useRef(null)
  const [avatarLoading, setAvatarLoading] = useState(false)

  // 设置页：更改邮箱
  const [emailForm, setEmailForm] = useState({ email: '', code: '' })
  const [emailSending, setEmailSending] = useState(false)
  const [emailSaving, setEmailSaving] = useState(false)

  // 设置页：更改密码
  const [passwordForm, setPasswordForm] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' })
  const [passwordSaving, setPasswordSaving] = useState(false)

  // 设置页：注销账号
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [deletePassword, setDeletePassword] = useState('')
  const [deleteSaving, setDeleteSaving] = useState(false)

  // 核心加载逻辑：统一管理自己的页面和他人页面
  useEffect(() => {
    if (authLoading) return  // 等待 auth 加载完成

    // 等待 auth 完成后再判断是否是自己的页面
    const isOwnPage = !id || (user && id && Number(user.id) === Number(id))
    setIsOwn(isOwnPage)

    if (isOwnPage) {
      // 自己的页面：直接使用当前登录用户
      if (user) {
        setProfileUserData(user)
        setProfileLoading(false)
        setProfileNotFound(false)
        // 加载自己的照片
        loadMyPhotos()
        // 加载自己的论坛帖子
        loadMyForumPosts()
        // 加载粉丝和关注列表
        loadFollows()
        setEditForm({
          name: user.name || user.username || '',
          bio: user.bio || '',
          location: user.location || ''
        })
      } else {
        // 未登录访问自己页面
        setProfileLoading(false)
        setProfileNotFound(true)
      }
    } else {
      // 他人页面：从后端加载用户资料
      setProfileLoading(true)
      setProfileNotFound(false)

      // 加载用户基本信息
      fetch(`/api/users/${id}`)
        .then(r => r.json())
        .then(data => {
          if (data.success && data.user) {
            setProfileUserData(data.user)
            setEditForm({
              name: data.user.name || data.user.username || '',
              bio: data.user.bio || '',
              location: data.user.location || ''
            })
            // 加载该用户的照片
            loadTargetPhotos(id)
            // 加载该用户的论坛帖子
            loadTargetForumPosts(id)
            // 如果已登录，检查关注状态
            if (user) {
              fetch(`/api/users/${id}/follow-status`, { headers: authJsonHeaders() })
                .then(r2 => r2.json())
                .then(d2 => { if (d2.success) setIsFollowing(d2.is_following) })
                .catch(() => {})
            }
          } else {
            setProfileNotFound(true)
            setProfileUserData(null)
          }
        })
        .catch(() => {
          setProfileNotFound(true)
          setProfileUserData(null)
        })
        .finally(() => setProfileLoading(false))
    }
  }, [user, id, authLoading])  // 只有 authLoading、user、id 变化时重新加载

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

  // 加载他人的照片
  async function loadTargetPhotos(targetId) {
    setPhotosLoading(true)
    try {
      const res = await fetch(`/api/users/${targetId}/photos`)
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

  // 加载我的论坛帖子
  async function loadMyForumPosts() {
    setForumPostsLoading(true)
    try {
      const res = await fetch('/api/forum/my/posts', { headers: authHeaders() })
      if (res.ok) {
        const data = await res.json()
        if (data.success) setForumPosts(data.posts || [])
      }
    } catch (e) {
      console.error('加载帖子失败', e)
    } finally {
      setForumPostsLoading(false)
    }
  }

  // 加载他人的论坛帖子
  async function loadTargetForumPosts(targetId) {
    setForumPostsLoading(true)
    try {
      const res = await fetch(`/api/users/${targetId}/forum-posts`)
      if (res.ok) {
        const data = await res.json()
        if (data.success) setForumPosts(data.posts || [])
      }
    } catch (e) {
      console.error('加载帖子失败', e)
    } finally {
      setForumPostsLoading(false)
    }
  }

  // 加载粉丝和关注列表（仅自己的页面）
  async function loadFollows() {
    // 关注列表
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

    // 粉丝列表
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

  // 关注/取消关注（他人页面使用）
  const handleToggleFollow = async () => {
    if (!user) { showMsg('请先登录后操作', 'error'); return }
    if (!id) return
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
    }
  }

  const showMsg = (text, type = 'info') => {
    setMessage({ text, type })
    setTimeout(() => setMessage(null), 3500)
  }

  const avatarUrl = (avatar) => {
    if (!avatar) return ''
    if (avatar.startsWith('http')) return avatar
    return avatar.startsWith('/uploads') ? avatar : `/uploads/${avatar}`
  }

  // 头像上传处理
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

  // 编辑资料保存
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

  // === 统一加载状态判断 ===
  // 优先级：auth加载中 → profile加载中 → 用户不存在 → 显示内容

  // auth 加载中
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

  // 资料加载中
  if (profileLoading) {
    return (
      <div className={`profile-page ${darkMode ? 'dark' : 'light'}`}>
        <div className="profile-loading">
          <div className="spinner"></div>
          <p>正在加载用户资料...</p>
        </div>
      </div>
    )
  }

  // 用户不存在或未登录
  if (profileNotFound || !profileUserData) {
    return (
      <div className={`profile-page ${darkMode ? 'dark' : 'light'}`}>
        <div className="profile-loading">
          <p>{id && !isOwn ? '该用户不存在' : '请先登录后查看个人中心'}</p>
        </div>
      </div>
    )
  }

  // 准备展示的用户数据
  const profileUser = profileUserData
  const displayName = profileUser.name || profileUser.username
  const parseTitles = (raw) => {
    if (!Array.isArray(raw) || raw.length === 0) return []
    return raw.map(t =>
      typeof t === 'object' && t !== null ? t : { id: t, name: String(t), icon: '🎖️', bg_color: '#ede9fe', text_color: '#7c3aed', border_color: '#8b5cf6' }
    )
  }
  const allTitles = parseTitles(profileUser.titles)
  const displayedTitles = parseTitles(profileUser.displayed_titles)
  const wornTitles = displayedTitles
  const joinDate = profileUser.created_at ? new Date(profileUser.created_at).toISOString().slice(0, 10) : '2024-01-01'

  const stats = {
    photos: profileUser.photo_count ?? photos.length,
    followers: isOwn ? followCounts.followers : (profileUser.followers ?? 0),
    following: isOwn ? followCounts.following : (profileUser.following ?? 0),
    likes: profileUser.total_likes || photos.reduce((s, p) => s + (p.likes || 0), 0),
    posts: profileUser.forum_post_count ?? forumPosts.length
  }

  const tabs = [
    { id: 'photos', label: isOwn ? '我的作品' : 'TA的作品', icon: <FileImage size={18} />, count: stats.photos },
    { id: 'posts', label: isOwn ? '我的帖子' : 'TA的帖子', icon: <MessageCircle size={18} />, count: stats.posts },
    { id: 'followers', label: isOwn ? '我的粉丝' : 'TA的粉丝', icon: <Users size={18} />, count: stats.followers },
    { id: 'following', label: isOwn ? '我的关注' : 'TA的关注', icon: <UserCheck size={18} />, count: stats.following }
  ]
  if (isOwn) {
    tabs.push({ id: 'settings', label: '账户设置', icon: <Settings size={18} /> })
  }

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
          <motion.div
            className="profile-info"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
          >
            <div className={`avatar-wrapper ${isOwn ? '' : 'avatar-readonly'}`} onClick={isOwn ? handleAvatarPick : undefined} title={isOwn ? '点击更换头像' : ''}>
              {avatarLoading && isOwn ? (
                <div className="avatar-loading"><div className="spinner small"></div></div>
              ) : (
                profileUser.avatar ? (
                  <img src={avatarUrl(profileUser.avatar)} alt={displayName} className="avatar" />
                ) : (
                  <div className="avatar avatar-default">
                    <User size={48} />
                  </div>
                )
              )}
              {isOwn && (
                <>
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
                </>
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
              <p className="username">@{profileUser.username}</p>
              <p className="bio">{profileUser.bio || (isOwn ? '还没有个人简介，点击"编辑资料"介绍一下自己吧~' : '该用户还没有个人简介')}</p>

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
                {isOwn && profileUser.email && (
                  <span className="meta-item">
                    <Mail size={14} />
                    {profileUser.email}
                  </span>
                )}
              </div>
            </div>

            {isOwn ? (
              <button className="edit-profile-btn" onClick={() => setEditOpen(true)}>
                <Edit size={16} />
                编辑资料
              </button>
            ) : (
              <button className={`edit-profile-btn ${isFollowing ? 'following' : ''}`} onClick={handleToggleFollow}>
                {isFollowing ? '✓ 已关注' : '+ 关注'}
              </button>
            )}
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

          {/* ========== 称号 ========== */}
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
                <TrendingUp size={18} color="#8b5cf6" /> {isOwn ? '我的称号' : 'TA的称号'}
                <span style={{ fontSize: '12px', color: '#9ca3af', fontWeight: 400, marginLeft: '4px' }}>
                  已获得 {allTitles.length} · 佩戴 {wornTitles.length}
                </span>
              </h3>
              {isOwn && allTitles.length > 0 && (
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
                  const titleText = isOwn ? `${t.description || t.name} — 点击${isWorn ? '取消' : ''}佩戴` : (t.description || t.name)
                  const borderCol = isWorn ? t.border_color : (darkMode ? '#4b5563' : '#e5e7eb')
                  return (
                    <div
                      key={i}
                      onClick={() => isOwn && !isSaving && toggleTitleWorn(t.id)}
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
                        cursor: isOwn ? (isSaving ? 'wait' : 'pointer') : 'default',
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
            {/* ============ 我的作品 ============ */}
            {activeTab === 'photos' && (
              <>
                <div className="content-header">
                  <h2>{isOwn ? '我的作品' : 'TA的作品'}</h2>
                  <div className="stats-summary">
                    <TrendingUp size={16} />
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
                          image: photo.image && photo.image.startsWith('http') ? photo.image :
                                 photo.image ? `/uploads/${photo.image.replace(/^\/uploads\//, '')}` : '',
                          username: profileUser.username
                        }} darkMode={darkMode} />
                      </motion.div>
                    ))}
                  </div>
                ) : (
                  <div className="empty-state">
                    <Image size={48} />
                    <p>{isOwn ? '还没有上传作品，快去"上传照片"吧！' : '该用户还没有上传作品'}</p>
                  </div>
                )}
              </>
            )}

            {/* ============ 我的帖子 ============ */}
            {activeTab === 'posts' && (
              <>
                <div className="content-header">
                  <h2>{isOwn ? '我的帖子' : 'TA的帖子'}</h2>
                  <div className="stats-summary">
                    <MessageCircle size={16} />
                    <span>共 {forumPosts.length} 篇帖子</span>
                  </div>
                </div>
                {forumPostsLoading ? (
                  <div className="profile-loading"><div className="spinner"></div><p>加载帖子中...</p></div>
                ) : forumPosts.length > 0 ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                    {forumPosts.map((post, index) => (
                      <motion.a
                        key={post.id}
                        href={`/forum/${post.id}`}
                        initial={{ opacity: 0, y: 20 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: index * 0.05 }}
                        style={{
                          display: 'block',
                          padding: '20px',
                          borderRadius: '12px',
                          background: darkMode ? '#1e293b' : '#fff',
                          border: `1px solid ${darkMode ? '#334155' : '#e2e8f0'}`,
                          textDecoration: 'none',
                          color: 'inherit',
                          transition: 'all 0.2s'
                        }}
                        onMouseEnter={(e) => { e.currentTarget.style.transform = 'translateY(-2px)'; e.currentTarget.style.boxShadow = '0 8px 25px rgba(0,0,0,0.1)' }}
                        onMouseLeave={(e) => { e.currentTarget.style.transform = 'translateY(0)'; e.currentTarget.style.boxShadow = 'none' }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '12px', flexWrap: 'wrap', gap: '8px' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                            <span style={{
                              padding: '3px 10px',
                              borderRadius: '12px',
                              fontSize: '12px',
                              background: (post.category_color || '#6366f1') + '20',
                              color: post.category_color || '#6366f1',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '4px'
                            }}>
                              {post.category_name || '其他'}
                            </span>
                            {post.status === 'pending' && (
                              <span style={{ padding: '2px 8px', borderRadius: '8px', fontSize: '11px', background: '#fef3c7', color: '#d97706' }}>审核中</span>
                            )}
                            {post.status === 'rejected' && (
                              <span style={{ padding: '2px 8px', borderRadius: '8px', fontSize: '11px', background: '#fee2e2', color: '#dc2626' }}>已拒绝</span>
                            )}
                          </div>
                          <span style={{ fontSize: '12px', color: darkMode ? '#94a3b8' : '#64748b' }}>
                            {new Date(post.created_at).toLocaleDateString('zh-CN', { year: 'numeric', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                          </span>
                        </div>
                        <h3 style={{ margin: '0 0 8px', fontSize: '17px', fontWeight: 600, color: darkMode ? '#f1f5f9' : '#1e293b' }}>
                          {post.title}
                        </h3>
                        <p style={{
                          margin: '0 0 14px',
                          fontSize: '14px',
                          color: darkMode ? '#94a3b8' : '#64748b',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          display: '-webkit-box',
                          WebkitLineClamp: 2,
                          WebkitBoxOrient: 'vertical',
                          lineHeight: '1.6'
                        }}>
                          {post.content ? post.content.replace(/<[^>]*>/g, '') : ''}
                        </p>
                        <div style={{ display: 'flex', gap: '18px', fontSize: '13px', color: darkMode ? '#64748b' : '#94a3b8' }}>
                          <span style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                            <Eye size={14} /> {post.views || 0}
                          </span>
                          <span style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                            <MessageCircle size={14} /> {post.replies_count || 0}
                          </span>
                          <span style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                            <ThumbsUp size={14} /> {post.likes || 0}
                          </span>
                        </div>
                      </motion.a>
                    ))}
                  </div>
                ) : (
                  <div className="empty-state">
                    <MessageCircle size={48} />
                    <p>{isOwn ? '还没有发布帖子，去论坛分享你的想法吧！' : '该用户还没有发布帖子'}</p>
                    {isOwn && (
                      <a href="/forum/create" style={{
                        display: 'inline-block',
                        marginTop: '12px',
                        padding: '8px 20px',
                        borderRadius: '8px',
                        background: '#6366f1',
                        color: '#fff',
                        textDecoration: 'none',
                        fontSize: '14px'
                      }}>发布帖子</a>
                    )}
                  </div>
                )}
              </>
            )}

            {/* ============ 我的粉丝 ============ */}
            {activeTab === 'followers' && (
              <>
                <div className="content-header">
                  <h2>{isOwn ? '我的粉丝' : 'TA的粉丝'}</h2>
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
                    <p>{isOwn ? '还没有粉丝，继续发布优质作品吸引粉丝吧！' : '该用户还没有粉丝'}</p>
                  </div>
                )}
              </>
            )}

            {/* ============ 我的关注 ============ */}
            {activeTab === 'following' && (
              <>
                <div className="content-header">
                  <h2>{isOwn ? '我的关注' : 'TA的关注'}</h2>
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
                    <p>{isOwn ? '还没有关注任何人，去作品集发现优秀摄影师吧！' : '该用户还没有关注任何人'}</p>
                  </div>
                )}
              </>
            )}

            {/* ============ 账户设置 ============ */}
            {activeTab === 'settings' && (
              <div className="settings-form">
                <h2>账户设置</h2>

                {/* 更改邮箱 */}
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

                {/* 更改密码 */}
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

                {/* 注销账号 */}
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

      {/* ============ 编辑资料弹窗 ============ */}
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

      {/* ============ 注销账号弹窗 ============ */}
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

export default Profile
