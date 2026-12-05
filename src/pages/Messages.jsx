import { useState, useEffect, useRef, useCallback } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { motion, AnimatePresence } from 'framer-motion'
import { Bell, Mail, Send, Search, Check, CheckCheck, User, Plus, X, Users, ArrowLeft } from 'lucide-react'
import { useAuth } from '../contexts/AuthContext.jsx'
import './Messages.css'

function formatTime(dateStr) {
  const d = new Date(dateStr)
  const now = new Date()
  const diff = now - d
  if (diff < 60000) return '刚刚'
  if (diff < 3600000) return `${Math.floor(diff / 60000)}分钟前`
  if (diff < 86400000) return `${Math.floor(diff / 3600000)}小时前`
  const yesterday = new Date(now)
  yesterday.setDate(yesterday.getDate() - 1)
  if (d.toDateString() === yesterday.toDateString()) {
    return `昨天`
  }
  if (diff < 604800000) return `${Math.floor(diff / 86400000)}天前`
  return `${d.getMonth() + 1}/${d.getDate()}`
}

function formatMessageTime(dateStr) {
  const d = new Date(dateStr)
  return `${d.getHours().toString().padStart(2, '0')}:${d.getMinutes().toString().padStart(2, '0')}`
}

function formatDateDivider(dateStr) {
  const d = new Date(dateStr)
  const now = new Date()
  const yesterday = new Date(now)
  yesterday.setDate(yesterday.getDate() - 1)
  if (d.toDateString() === now.toDateString()) return '今天'
  if (d.toDateString() === yesterday.toDateString()) return '昨天'
  return `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}`
}

function getAvatarPath(avatar) {
  if (!avatar) return null
  if (avatar.startsWith('http')) return avatar
  if (avatar.startsWith('/uploads')) return avatar
  return `/uploads/${avatar}`
}

const NOTIFICATION_TYPE_MAP = {
  like_photo: { icon: '❤️', color: '#ef4444', link: (n) => `/photo/${n.related_id}` },
  comment_photo: { icon: '💬', color: '#3b82f6', link: (n) => `/photo/${n.related_id}` },
  reply_comment: { icon: '↩️', color: '#8b5cf6', link: (n) => `/forum/${n.related_id}` },
  forum_mention: { icon: '📣', color: '#f97316', link: (n) => `/forum/${n.related_id}` },
  like_post: { icon: '❤️', color: '#ef4444', link: (n) => `/forum/${n.related_id}` },
  comment_post: { icon: '💬', color: '#3b82f6', link: (n) => `/forum/${n.related_id}` },
  like_comment: { icon: '❤️', color: '#ef4444', link: (n) => `/forum/${n.related_id}` },
  follow: { icon: '👤', color: '#10b981', link: (n) => n.sender_id ? `/profile/${n.sender_id}` : null },
  system: { icon: '🔔', color: '#f59e0b', link: () => null },
  admin_message: { icon: '📢', color: '#f59e0b', link: () => null }
}

function UserAvatar({ avatar, name, size = 40 }) {
  return (
    <div className="user-avatar-wrapper" style={{ width: size, height: size }}>
      {avatar ? (
        <img
          src={getAvatarPath(avatar)}
          alt={name}
          onError={(e) => { e.target.style.display = 'none'; e.target.nextSibling.style.display = 'flex' }}
        />
      ) : null}
      <div className="avatar-placeholder" style={{ display: avatar ? 'none' : 'flex', width: size, height: size, fontSize: size * 0.45 }}>
        <User size={size * 0.5} />
      </div>
    </div>
  )
}

function NotificationsView({ darkMode, authHeaders, isAdmin, authJsonHeaders }) {
  const [notifications, setNotifications] = useState([])
  const [loading, setLoading] = useState(true)
  const [showAdminSend, setShowAdminSend] = useState(false)
  const navigate = useNavigate()

  const loadNotifications = useCallback(async () => {
    setLoading(true)
    try {
      const res = await fetch('/api/notifications?page_size=50', { headers: authHeaders() })
      const data = await res.json()
      if (data.success) setNotifications(data.notifications || [])
    } catch (e) {
      console.error('加载通知失败', e)
    } finally {
      setLoading(false)
    }
  }, [authHeaders])

  useEffect(() => { loadNotifications() }, [loadNotifications])

  useEffect(() => {
    const interval = setInterval(loadNotifications, 15000)
    return () => clearInterval(interval)
  }, [loadNotifications])

  const markAsRead = async (id) => {
    try {
      await fetch(`/api/notifications/${id}/read`, { method: 'POST', headers: authHeaders() })
      setNotifications(prev => prev.map(n => n.id === id ? { ...n, is_read: true } : n))
    } catch {}
  }

  const markAllRead = async () => {
    try {
      await fetch('/api/notifications/read-all', { method: 'POST', headers: authHeaders() })
      setNotifications(prev => prev.map(n => ({ ...n, is_read: true })))
    } catch {}
  }

  const handleClick = (notif) => {
    if (!notif.is_read) markAsRead(notif.id)
    const typeInfo = NOTIFICATION_TYPE_MAP[notif.type] || NOTIFICATION_TYPE_MAP.system
    const link = typeInfo.link(notif)
    if (link) navigate(link)
  }

  const unreadCount = notifications.filter(n => !n.is_read).length

  return (
    <div className="notifications-view">
      <div className="conv-list-header">
        <h2><Bell size={18} /> 系统通知</h2>
        <div style={{ display: 'flex', gap: '8px' }}>
          {isAdmin && (
            <button className="action-btn" onClick={() => setShowAdminSend(true)} title="发送系统通知">
              <Plus size={16} /> 发通知
            </button>
          )}
          {unreadCount > 0 && (
            <button className="action-btn" onClick={markAllRead}>
              <CheckCheck size={16} /> 全部已读
            </button>
          )}
        </div>
      </div>
      <div className="conv-scroll-area">
        {loading ? (
          <div className="center-loading"><div className="spinner"></div></div>
        ) : notifications.length === 0 ? (
          <div className="empty-state">
            <Bell size={48} />
            <p>暂无通知</p>
          </div>
        ) : (
          notifications.map(n => {
            const typeInfo = NOTIFICATION_TYPE_MAP[n.type] || NOTIFICATION_TYPE_MAP.system
            return (
              <div
                key={n.id}
                className={`conv-list-item ${!n.is_read ? 'unread' : ''}`}
                onClick={() => handleClick(n)}
              >
                <div className="notif-icon-wrap" style={{ background: typeInfo.color + '20', color: typeInfo.color }}>
                  {typeInfo.icon}
                </div>
                <div className="conv-item-info">
                  <div className="conv-item-name">
                    {n.sender_name || '系统消息'}
                    {n.type === 'system' || n.type === 'admin_message' ? '' : ''}
                  </div>
                  <div className="conv-item-preview">{n.content}</div>
                </div>
                <div className="conv-item-meta">
                  <div className="conv-item-time">{formatTime(n.created_at)}</div>
                  {!n.is_read && <div className="unread-dot-small" />}
                </div>
              </div>
            )
          })
        )}
      </div>
      {showAdminSend && (
        <AdminSendNotificationModal
          darkMode={darkMode}
          authHeaders={authHeaders}
          authJsonHeaders={authJsonHeaders}
          onClose={() => setShowAdminSend(false)}
          onSent={() => { setShowAdminSend(false); loadNotifications() }}
        />
      )}
    </div>
  )
}

function AdminSendNotificationModal({ darkMode, authHeaders, authJsonHeaders, onClose, onSent }) {
  const [title, setTitle] = useState('')
  const [content, setContent] = useState('')
  const [targetType, setTargetType] = useState('all')
  const [targetUserId, setTargetUserId] = useState('')
  const [searchKeyword, setSearchKeyword] = useState('')
  const [searchResults, setSearchResults] = useState([])
  const [sending, setSending] = useState(false)

  const searchUsers = async (keyword) => {
    if (!keyword.trim()) { setSearchResults([]); return }
    try {
      const res = await fetch(`/api/users/search?q=${encodeURIComponent(keyword)}&limit=10`)
      const data = await res.json()
      if (data.success) setSearchResults(data.users || [])
    } catch {}
  }

  const handleSend = async () => {
    if (!content.trim()) return
    setSending(true)
    try {
      const body = { target_type: targetType, content: content.trim() }
      if (targetType === 'single' && targetUserId) {
        body.user_id = parseInt(targetUserId)
      }
      const res = await fetch('/api/admin/notifications/send', {
        method: 'POST',
        headers: authJsonHeaders(),
        body: JSON.stringify(body)
      })
      const data = await res.json()
      if (data.success) {
        onSent && onSent()
      }
    } catch (e) {
      console.error('发送失败', e)
    } finally {
      setSending(false)
    }
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className={`modal-content ${darkMode ? 'dark' : 'light'}`} onClick={e => e.stopPropagation()}>
        <div className="modal-header">
          <h3>📢 发送系统通知</h3>
          <button className="modal-close" onClick={onClose}><X size={18} /></button>
        </div>
        <div className="modal-body">
          <div className="form-group">
            <label>发送对象</label>
            <div className="radio-group">
              <label className="radio-label">
                <input type="radio" checked={targetType === 'all'} onChange={() => setTargetType('all')} />
                <span>全体用户</span>
              </label>
              <label className="radio-label">
                <input type="radio" checked={targetType === 'single'} onChange={() => setTargetType('single')} />
                <span>指定用户</span>
              </label>
            </div>
          </div>
          {targetType === 'single' && (
            <div className="form-group">
              <label>搜索用户</label>
              <input
                type="text"
                placeholder="输入用户名或昵称搜索"
                value={searchKeyword}
                onChange={e => { setSearchKeyword(e.target.value); searchUsers(e.target.value) }}
                className="search-input"
              />
              {searchResults.length > 0 && (
                <div className="user-search-results">
                  {searchResults.map(u => (
                    <div
                      key={u.id}
                      className={`user-search-item ${parseInt(targetUserId) === u.id ? 'selected' : ''}`}
                      onClick={() => { setTargetUserId(u.id); setSearchKeyword(u.name); setSearchResults([]) }}
                    >
                      <UserAvatar avatar={u.avatar} name={u.name} size={32} />
                      <span>{u.name}</span>
                      <span className="user-search-username">@{u.username}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
          <div className="form-group">
            <label>通知内容</label>
            <textarea
              placeholder="输入通知内容..."
              value={content}
              onChange={e => setContent(e.target.value)}
              rows={4}
              className="content-textarea"
            />
          </div>
        </div>
        <div className="modal-footer">
          <button className="btn-cancel" onClick={onClose}>取消</button>
          <button
            className="btn-send"
            onClick={handleSend}
            disabled={!content.trim() || sending || (targetType === 'single' && !targetUserId)}
          >
            {sending ? '发送中...' : '发送通知'}
          </button>
        </div>
      </div>
    </div>
  )
}

function ChatView({ conversation, authHeaders, authJsonHeaders, isAdmin, onBack }) {
  const [messages, setMessages] = useState([])
  const [inputText, setInputText] = useState('')
  const [sending, setSending] = useState(false)
  const [loading, setLoading] = useState(false)
  const chatMessagesRef = useRef(null)
  const { user } = useAuth()

  const loadMessages = useCallback(async () => {
    if (!conversation) return
    setLoading(true)
    try {
      const res = await fetch(`/api/messages/${conversation.user_id}`, { headers: authHeaders() })
      const data = await res.json()
      if (data.success) setMessages(data.messages || [])
    } catch {}
    finally { setLoading(false) }
  }, [conversation, authHeaders])

  useEffect(() => {
    loadMessages()
  }, [loadMessages])

  useEffect(() => {
    if (!conversation) return
    const interval = setInterval(loadMessages, 5000)
    return () => clearInterval(interval)
  }, [conversation, loadMessages])

  useEffect(() => {
    if (chatMessagesRef.current) {
      chatMessagesRef.current.scrollTop = chatMessagesRef.current.scrollHeight
    }
  }, [messages])

  const sendMessage = async () => {
    if (!inputText.trim() || sending || !conversation) return
    const text = inputText.trim()
    setInputText('')
    setSending(true)
    try {
      const res = await fetch('/api/messages/send', {
        method: 'POST',
        headers: authJsonHeaders(),
        body: JSON.stringify({ receiver_id: conversation.user_id, content: text })
      })
      const data = await res.json()
      if (data.success) {
        setMessages(prev => [...prev, data.message])
      }
    } catch (e) {
      console.error('发送失败', e)
    } finally {
      setSending(false)
    }
  }

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      sendMessage()
    }
  }

  if (!conversation) {
    return (
      <div className="chat-placeholder">
        <Mail size={64} />
        <h3>选择一个聊天</h3>
        <p>从左侧列表选择联系人开始聊天，或使用搜索框查找用户</p>
      </div>
    )
  }

  return (
    <div className="chat-view">
      <div className="chat-header">
        {onBack && (
          <button className="chat-back-btn" onClick={onBack}>
            <ArrowLeft size={20} />
          </button>
        )}
        <UserAvatar avatar={conversation.avatar} name={conversation.name} size={36} />
        <div className="chat-header-info">
          <span className="chat-username">{conversation.name}</span>
        </div>
      </div>
      <div className="chat-messages" ref={chatMessagesRef}>
        {loading && messages.length === 0 ? (
          <div className="center-loading"><div className="spinner"></div></div>
        ) : messages.length === 0 ? (
          <div className="chat-empty">
            <p>开始和 {conversation.name} 聊天吧</p>
            <p className="chat-empty-hint">发送第一条消息</p>
          </div>
        ) : (
          messages.map((m, i) => {
            const isMine = m.sender_id === user.id
            const showDateDivider = i === 0 ||
              formatDateDivider(m.created_at) !== formatDateDivider(messages[i-1].created_at)
            return (
              <div key={m.id}>
                {showDateDivider && (
                  <div className="date-divider">{formatDateDivider(m.created_at)}</div>
                )}
                <div className={`msg-row ${isMine ? 'mine' : 'other'}`}>
                  {!isMine && <UserAvatar avatar={conversation.avatar} name={conversation.name} size={32} />}
                  <div className="msg-bubble-wrapper">
                    <div className={`msg-bubble ${isMine ? 'mine' : 'other'}`}>
                      {m.content}
                    </div>
                    <div className={`msg-time-status ${isMine ? 'mine' : 'other'}`}>
                      {formatMessageTime(m.created_at)}
                      {isMine && (m.is_read ? <CheckCheck size={12} className="read-icon" /> : <Check size={12} />)}
                    </div>
                  </div>
                </div>
              </div>
            )
          })
        )}
      </div>
      <div className="chat-input-area">
        <input
          type="text"
          placeholder="输入消息..."
          value={inputText}
          onChange={e => setInputText(e.target.value)}
          onKeyDown={handleKeyDown}
          disabled={sending}
        />
        <button className="send-btn" onClick={sendMessage} disabled={!inputText.trim() || sending}>
          <Send size={18} />
        </button>
      </div>
    </div>
  )
}

function ConversationsView({ darkMode, authHeaders, authJsonHeaders, initialUserId, onUnreadCountChange }) {
  const [conversations, setConversations] = useState([])
  const [loading, setLoading] = useState(true)
  const [selectedUserId, setSelectedUserId] = useState(null)
  const [targetUser, setTargetUser] = useState(null)
  const [searchKeyword, setSearchKeyword] = useState('')
  const [searchResults, setSearchResults] = useState([])
  const [searching, setSearching] = useState(false)
  const searchTimerRef = useRef(null)
  const { user } = useAuth()

  const loadConversations = useCallback(async () => {
    try {
      const res = await fetch('/api/messages/conversations', { headers: authHeaders() })
      const data = await res.json()
      if (data.success) {
        setConversations(data.conversations || [])
        const totalUnread = (data.conversations || []).reduce((s, c) => s + (c.unread_count || 0), 0)
        onUnreadCountChange && onUnreadCountChange(totalUnread)
      }
    } catch (e) {
      console.error('加载会话失败', e)
    } finally {
      setLoading(false)
    }
  }, [authHeaders, onUnreadCountChange])

  useEffect(() => { loadConversations() }, [loadConversations])

  useEffect(() => {
    const interval = setInterval(loadConversations, 5000)
    return () => clearInterval(interval)
  }, [loadConversations])

  useEffect(() => {
    if (initialUserId) {
      setSelectedUserId(parseInt(initialUserId))
    }
  }, [initialUserId])

  useEffect(() => {
    if (!selectedUserId) {
      setTargetUser(null)
      return
    }
    const existingConv = conversations.find(c => c.user_id === selectedUserId)
    if (existingConv) {
      setTargetUser({
        id: existingConv.user_id,
        username: existingConv.username,
        name: existingConv.name,
        avatar: existingConv.avatar
      })
      return
    }
    const existingSearch = searchResults.find(u => u.id === selectedUserId)
    if (existingSearch) {
      setTargetUser(existingSearch)
      return
    }
    let cancelled = false
    async function fetchUser() {
      try {
        const res = await fetch(`/api/users/${selectedUserId}`)
        const data = await res.json()
        if (cancelled) return
        if (data.success && data.user) {
          setTargetUser(data.user)
        }
      } catch {}
    }
    fetchUser()
    return () => { cancelled = true }
  }, [selectedUserId, conversations, searchResults])

  const searchUsers = async (keyword) => {
    if (!keyword.trim()) { setSearchResults([]); return }
    setSearching(true)
    try {
      const res = await fetch(`/api/users/search?q=${encodeURIComponent(keyword)}&limit=10`)
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const data = await res.json()
      if (data.success) {
        const filtered = (data.users || []).filter(u => user && u.id !== user.id)
        setSearchResults(filtered)
      } else {
        setSearchResults([])
      }
    } catch (e) {
      console.error('搜索用户失败:', e)
      setSearchResults([])
    }
    finally { setSearching(false) }
  }

  const handleSearchChange = (e) => {
    const val = e.target.value
    setSearchKeyword(val)
    if (searchTimerRef.current) clearTimeout(searchTimerRef.current)
    if (val.trim()) {
      searchTimerRef.current = setTimeout(() => {
        searchUsers(val)
      }, 500)
    } else {
      setSearchResults([])
    }
  }

  const selectUser = (u) => {
    setSelectedUserId(u.id)
    setTargetUser(u)
    setSearchKeyword('')
    setSearchResults([])
  }

  const [isMobile, setIsMobile] = useState(window.innerWidth <= 768)

  useEffect(() => {
    const handleResize = () => setIsMobile(window.innerWidth <= 768)
    window.addEventListener('resize', handleResize)
    return () => window.removeEventListener('resize', handleResize)
  }, [])

  const handleBack = () => {
    setSelectedUserId(null)
    setTargetUser(null)
  }

  const selectedConversation = targetUser ? {
    user_id: targetUser.id,
    username: targetUser.username,
    name: targetUser.name || targetUser.username,
    avatar: targetUser.avatar
  } : null

  const displayConvs = searchKeyword.trim()
    ? conversations.filter(c => c.name.toLowerCase().includes(searchKeyword.toLowerCase()) || c.username.toLowerCase().includes(searchKeyword.toLowerCase()))
    : conversations

  const showChat = !!selectedConversation

  return (
    <div className={`conversations-view ${showChat && isMobile ? 'showing-chat' : ''}`}>
      <div className="conv-list-sidebar">
        <div className="conv-list-header">
          <h2><Mail size={18} /> 私信</h2>
        </div>
        <div className="search-box">
          <Search size={16} className="search-icon" />
          <input
            type="text"
            placeholder="搜索用户..."
            value={searchKeyword}
            onChange={handleSearchChange}
          />
        </div>
        {searchKeyword.trim() && (
          <div className="search-dropdown">
            {searching && searchResults.length === 0 && (
              <div className="search-empty">搜索中...</div>
            )}
            {!searching && searchResults.length === 0 && (
              <div className="search-empty">未找到用户</div>
            )}
            {searchResults.map(u => (
              <div key={u.id} className="search-user-item" onClick={() => selectUser(u)}>
                <UserAvatar avatar={u.avatar} name={u.name} size={36} />
                <div className="search-user-info">
                  <div className="search-user-name">{u.name}</div>
                  <div className="search-user-username">@{u.username}</div>
                </div>
              </div>
            ))}
          </div>
        )}
        <div className="conv-scroll-area">
          {loading ? (
            <div className="center-loading"><div className="spinner"></div></div>
          ) : displayConvs.length === 0 && !searchKeyword.trim() ? (
            <div className="empty-state">
              <Users size={40} />
              <p>暂无会话</p>
              <p className="empty-hint">搜索用户开始聊天</p>
            </div>
          ) : displayConvs.length === 0 ? (
            <div className="empty-state">
              <Search size={32} />
              <p>没有找到匹配的会话</p>
            </div>
          ) : (
            displayConvs.map(c => (
              <div
                key={c.user_id}
                className={`conv-list-item ${selectedUserId === c.user_id ? 'active' : ''} ${c.unread_count > 0 ? 'unread' : ''}`}
                onClick={() => setSelectedUserId(c.user_id)}
              >
                <UserAvatar avatar={c.avatar} name={c.name} size={44} />
                <div className="conv-item-info">
                  <div className="conv-item-name">{c.name}</div>
                  <div className="conv-item-preview">
                    {c.last_message.content.length > 25 ? c.last_message.content.slice(0, 25) + '...' : c.last_message.content}
                  </div>
                </div>
                <div className="conv-item-meta">
                  <div className="conv-item-time">{formatTime(c.last_message.created_at)}</div>
                  {c.unread_count > 0 && <div className="conv-badge">{c.unread_count > 99 ? '99+' : c.unread_count}</div>}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
      <div className="chat-area">
        <ChatView
          conversation={selectedConversation}
          authHeaders={authHeaders}
          authJsonHeaders={authJsonHeaders}
          onBack={isMobile && showChat ? handleBack : null}
        />
      </div>
    </div>
  )
}

export default function Messages({ darkMode }) {
  const [searchParams] = useSearchParams()
  const [activeTab, setActiveTab] = useState(searchParams.get('tab') || 'messages')
  const [msgUnread, setMsgUnread] = useState(0)
  const { user, loading: authLoading, authHeaders, authJsonHeaders, isAdmin } = useAuth()
  const navigate = useNavigate()

  useEffect(() => {
    if (!authLoading && !user) navigate('/login')
  }, [user, authLoading, navigate])

  const initialUserId = activeTab === 'messages' ? searchParams.get('userId') : null

  if (authLoading || !user) return <div className="page-loading"><div className="spinner"></div></div>

  return (
    <div className={`messages-page ${darkMode ? 'dark' : 'light'}`}>
      <div className="messages-container">
        <div className="messages-sidebar">
          <div className="sidebar-tabs">
            <button
              className={`sidebar-tab ${activeTab === 'notifications' ? 'active' : ''}`}
              onClick={() => setActiveTab('notifications')}
            >
              <Bell size={18} />
              <span>通知</span>
            </button>
            <button
              className={`sidebar-tab ${activeTab === 'messages' ? 'active' : ''}`}
              onClick={() => setActiveTab('messages')}
            >
              <Mail size={18} />
              <span>私信</span>
              {msgUnread > 0 && <span className="tab-badge">{msgUnread > 99 ? '99+' : msgUnread}</span>}
            </button>
          </div>
        </div>
        <div className="messages-content">
          <AnimatePresence mode="wait">
            {activeTab === 'notifications' ? (
              <motion.div key="notif" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="full-height">
                <NotificationsView darkMode={darkMode} authHeaders={authHeaders} isAdmin={isAdmin} authJsonHeaders={authJsonHeaders} />
              </motion.div>
            ) : (
              <motion.div key="msg" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="full-height">
                <ConversationsView
                  darkMode={darkMode}
                  authHeaders={authHeaders}
                  authJsonHeaders={authJsonHeaders}
                  initialUserId={initialUserId}
                  onUnreadCountChange={setMsgUnread}
                />
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </div>
  )
}
