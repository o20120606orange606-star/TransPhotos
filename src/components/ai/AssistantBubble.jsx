import { useState, useEffect, useRef, useCallback } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { Sparkles, X, Send, Loader2, RotateCcw, User as UserIcon, Image as ImageIcon, Globe } from 'lucide-react'
import { useAuth } from '../../contexts/AuthContext.jsx'
import { streamChat } from './aiClient.js'
import { queueText } from './format.js'
import MarkdownText from './MarkdownText.jsx'
import './ai.css'

const SUGGESTIONS = [
  '站里现在有多少照片？',
  '有没有 A350 的照片？',
  'PEK 是哪个机场？',
  '上传照片有什么要求？'
]

export default function AssistantBubble({ darkMode }) {
  const { user, loading } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()

  const [status, setStatus] = useState({ enabled: false, welcome: '', quota: null })
  const [open, setOpen] = useState(false)
  const [messages, setMessages] = useState([])
  const [input, setInput] = useState('')
  const [streaming, setStreaming] = useState(false)
  const [error, setError] = useState('')
  const [queueInfo, setQueueInfo] = useState(null)

  const abortRef = useRef(null)
  const listRef = useRef(null)
  const inputRef = useRef(null)

  // 系统页、后台管理页与未登录不展示
  const hidden = !user || location.pathname.startsWith('/system') || location.pathname.startsWith('/admin')

  useEffect(() => {
    if (!user) return
    let cancelled = false
    fetch('/api/ai/status', { headers: { Authorization: `Bearer ${localStorage.getItem('transphotos_token') || ''}` } })
      .then(r => r.json())
      .then(data => {
        if (cancelled || !data?.success) return
        setStatus({ enabled: data.enabled, welcome: data.welcome || '', quota: data.quota })
      })
      .catch(() => {})
    return () => { cancelled = true }
  }, [user])

  // 关闭时中断进行中的请求
  useEffect(() => {
    return () => { if (abortRef.current) abortRef.current.abort() }
  }, [])

  useEffect(() => {
    if (listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight
  }, [messages, streaming])

  useEffect(() => {
    if (open && inputRef.current) {
      setTimeout(() => inputRef.current?.focus(), 120)
    }
  }, [open])

  // 输入框随内容自适应高度
  useEffect(() => {
    const el = inputRef.current
    if (!el) return
    el.style.height = 'auto'
    const needed = el.scrollHeight
    el.style.height = `${Math.min(needed + 2, 112)}px`
    el.style.overflowY = needed > 110 ? 'auto' : 'hidden'
  }, [input, open])

  const send = useCallback(async (text) => {
    const question = String(text || '').trim()
    if (!question || streaming) return

    setError('')
    setInput('')
    setQueueInfo(null)

    const history = [...messages, { role: 'user', content: question }]
    setMessages([...history, { role: 'assistant', content: '', pending: true }])
    setStreaming(true)

    const controller = new AbortController()
    abortRef.current = controller

    try {
      await streamChat({
        messages: history.map(m => ({ role: m.role, content: m.content })),
        signal: controller.signal,
        onDelta: (chunk) => {
          setMessages(prev => {
            const next = [...prev]
            const last = next[next.length - 1]
            if (last && last.role === 'assistant') {
              next[next.length - 1] = { ...last, content: last.content + chunk, pending: false }
            }
            return next
          })
        },
        onCitations: (citations) => {
          setMessages(prev => {
            const next = [...prev]
            const last = next[next.length - 1]
            if (last && last.role === 'assistant') next[next.length - 1] = { ...last, citations }
            return next
          })
        },
        onQueue: (info) => setQueueInfo(info),
        onDone: (info) => {
          if (typeof info?.remaining === 'number') {
            setStatus(prev => ({ ...prev, quota: { ...(prev.quota || {}), remaining: info.remaining } }))
          }
        }
      })
      setMessages(prev => {
        const next = [...prev]
        const last = next[next.length - 1]
        if (last && last.role === 'assistant') {
          next[next.length - 1] = { ...last, pending: false, content: last.content || '（没有返回内容，请换个问法试试）' }
        }
        return next
      })
    } catch (err) {
      if (err.name === 'AbortError') {
        setMessages(prev => prev.filter((m, i) => !(i === prev.length - 1 && m.role === 'assistant' && !m.content)))
      } else {
        setError(err.message || 'AI 服务异常')
        setMessages(prev => {
          const next = [...prev]
          const last = next[next.length - 1]
          if (last && last.role === 'assistant' && !last.content) next.pop()
          return next
        })
      }
    } finally {
      setStreaming(false)
      setQueueInfo(null)
      abortRef.current = null
    }
  }, [messages, streaming])

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      send(input)
    }
  }

  const reset = () => {
    if (abortRef.current) abortRef.current.abort()
    setMessages([])
    setError('')
    setStreaming(false)
  }

  if (hidden || loading || !status.enabled) return null

  const remaining = status.quota?.remaining
  const quotaText = remaining === -1 ? '不限次' : `今日剩余 ${remaining ?? '-'} 次`

  return (
    <>
      {open && (
        <div className={`ai-panel ${darkMode ? 'dark' : ''}`} role="dialog" aria-label="AI 助手">
          <div className="ai-panel-header">
            <Sparkles size={18} color="#667eea" />
            <h3>站内 AI 助手</h3>
            <span className="ai-quota">{quotaText}</span>
            <button className="ai-icon-btn" onClick={reset} title="清空对话" aria-label="清空对话">
              <RotateCcw size={16} />
            </button>
            <button className="ai-icon-btn" onClick={() => setOpen(false)} title="收起" aria-label="收起">
              <X size={18} />
            </button>
          </div>

          {error && <div className="ai-error">{error}</div>}

          <div className="ai-messages" ref={listRef}>
            {messages.length === 0 ? (
              <div className="ai-empty">
                <Sparkles size={30} color="#a5b4fc" />
                <div>{status.welcome || '有什么可以帮你？'}</div>
                <div className="ai-suggestions">
                  {SUGGESTIONS.map(s => (
                    <button key={s} className="ai-suggestion" onClick={() => send(s)}>{s}</button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((m, i) => (
                <div key={i} className={`ai-msg ${m.role}`}>
                  <div className="ai-avatar">
                    {m.role === 'user' ? <UserIcon size={15} /> : <Sparkles size={15} />}
                  </div>
                  <div className="ai-msg-body">
                    <div className="ai-bubble">
                      {m.role === 'assistant' && m.content
                        ? <MarkdownText content={m.content} />
                        : m.content}
                      {m.pending && m.content && <span className="ai-caret" />}
                      {!m.content && m.pending && (
                        queueText(queueInfo)
                          ? <span className="ai-thinking ai-queue-tip">{queueText(queueInfo)}</span>
                          : <span className="ai-thinking">正在思考…</span>
                      )}
                    </div>
                    {m.citations?.length > 0 && (
                      <div className="ai-citations">
                        {m.citations.map(c => (
                          <a
                            key={`${c.type}-${c.id}`}
                            className="ai-cite-card"
                            href={c.url}
                            target={c.type === 'web' ? '_blank' : undefined}
                            rel={c.type === 'web' ? 'noopener noreferrer' : undefined}
                            onClick={(e) => {
                              if (c.type === 'web') {
                                e.preventDefault()
                                window.open(c.url, '_blank', 'noopener,noreferrer')
                                return
                              }
                              e.preventDefault()
                              setOpen(false)
                              navigate(c.url)
                            }}
                          >
                            {c.thumb
                              ? <img className="ai-cite-thumb" src={c.thumb} alt={c.title} />
                              : c.type === 'web'
                                ? <Globe size={20} color="#667eea" />
                                : <ImageIcon size={20} color="#667eea" />}
                            <span className="ai-cite-title">{c.title}</span>
                          </a>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="ai-input-area">
            <textarea
              ref={inputRef}
              className="ai-input"
              placeholder="发消息给站内助手…"
              value={input}
              rows={1}
              onChange={e => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              disabled={streaming}
            />
            <button className="ai-send" onClick={() => send(input)} disabled={streaming || !input.trim()} aria-label="发送">
              {streaming ? <Loader2 size={18} className="ai-spin" /> : <Send size={18} />}
            </button>
          </div>
        </div>
      )}

      <button className="ai-fab" onClick={() => setOpen(v => !v)} aria-label="打开 AI 助手" title="AI 助手">
        {open ? <X size={22} /> : <Sparkles size={24} />}
      </button>
    </>
  )
}
