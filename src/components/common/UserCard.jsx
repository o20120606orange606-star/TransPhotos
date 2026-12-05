import { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { motion } from 'framer-motion'
import { User, FileImage, Users, Heart, MapPin, ArrowRight, Plus, Check } from 'lucide-react'
import { useAuth } from '../../contexts/AuthContext.jsx'
import './UserCard.css'

function UserCard({ user, darkMode }) {
  const { user: currentUser, authJsonHeaders, isBanned, openBanModal } = useAuth()
  const [isFollowing, setIsFollowing] = useState(false)
  const [loading, setLoading] = useState(false)
  const [showLoginHint, setShowLoginHint] = useState(false)

  // 获取关注状态
  useEffect(() => {
    if (!currentUser || !user || user.id === currentUser.id || isBanned) {
      setIsFollowing(false)
      return
    }
    fetch(`/api/users/${user.id}/follow-status`, { headers: authJsonHeaders() })
      .then(r => r.json())
      .then(data => {
        if (data && data.success) {
          setIsFollowing(data.is_following || false)
        }
      })
      .catch(() => {})
  }, [currentUser, user])

  const avatarUrl = (avatar) => {
    if (!avatar) return ''
    if (avatar.startsWith('http')) return avatar
    return avatar.startsWith('/uploads') ? avatar : `/uploads/${avatar}`
  }

  if (!user) return null

  const displayName = user.name || user.username || '匿名用户'
  const hasAvatar = user.avatar && avatarUrl(user.avatar)
  const isSelf = currentUser && currentUser.id === user.id

  const handleFollow = async (e) => {
    e.preventDefault()
    e.stopPropagation()

    if (isBanned) {
      openBanModal()
      return
    }

    if (!currentUser) {
      setShowLoginHint(true)
      setTimeout(() => setShowLoginHint(false), 2500)
      return
    }

    if (isSelf) return

    setLoading(true)
    try {
      const res = await fetch(`/api/users/${user.id}/follow`, {
        method: 'POST',
        headers: authJsonHeaders()
      })
      const data = await res.json()
      if (data && data.success) {
        setIsFollowing(data.is_following)
      }
    } catch (e) {
    } finally {
      setLoading(false)
    }
  }

  return (
    <motion.div
      className={`user-card ${darkMode ? 'dark' : 'light'}`}
      whileHover={{ y: -4, scale: 1.02 }}
      transition={{ duration: 0.25 }}
    >
      <Link to={`/profile/${user.id}`} className="user-card-link">
        <div className="user-card-inner">
          <div className="user-card-header">
            <div className="user-card-avatar-wrapper">
              {hasAvatar ? (
                <img
                  src={avatarUrl(user.avatar)}
                  alt={displayName}
                  className="user-card-avatar"
                />
              ) : (
                <div className="user-card-avatar user-card-avatar-default">
                  <User size={32} />
                </div>
              )}
            </div>

            <div className="user-card-info">
              <div className="user-card-name-row">
                <h3 className="user-card-name">{displayName}</h3>
              </div>
              <p className="user-card-username">@{user.username}</p>
              {(user.bio || user.location) && (
                <p className="user-card-bio">
                  {user.bio || (
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                      <MapPin size={12} /> {user.location}
                    </span>
                  )}
                </p>
              )}
            </div>

            {/* 关注按钮放在卡片右侧 */}
            <div className="user-card-action">
              {!isSelf && (
                <button
                  className={`follow-btn ${isFollowing ? 'followed' : ''}`}
                  disabled={loading}
                  onClick={(e) => handleFollow(e)}
                >
                  {loading ? (
                    <span className="follow-btn-text">处理中...</span>
                  ) : isFollowing ? (
                    <>
                      <Check size={16} />
                      <span className="follow-btn-text">已关注</span>
                    </>
                  ) : (
                    <>
                      <Plus size={16} />
                      <span className="follow-btn-text">关注</span>
                    </>
                  )}
                </button>
              )}
            </div>
          </div>

          <div className="user-card-stats">
            <div className="user-card-stat">
              <div className="user-card-stat-value">
                <FileImage size={14} />
                <span>{user.photo_count ?? 0}</span>
              </div>
              <div className="user-card-stat-label">作品</div>
            </div>
            <div className="user-card-stat">
              <div className="user-card-stat-value">
                <Users size={14} />
                <span>{user.followers ?? 0}</span>
              </div>
              <div className="user-card-stat-label">粉丝</div>
            </div>
            <div className="user-card-stat">
              <div className="user-card-stat-value">
                <Heart size={14} />
                <span>{user.total_likes ?? 0}</span>
              </div>
              <div className="user-card-stat-label">获赞</div>
            </div>
          </div>

          {showLoginHint && (
            <div className="login-hint">请先登录后再关注</div>
          )}
        </div>
      </Link>
    </motion.div>
  )
}

export default UserCard
