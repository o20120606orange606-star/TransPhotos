import { useState, useRef, useEffect } from 'react'
import { Sparkles, ChevronDown, ChevronUp, Send, Loader2 } from 'lucide-react'
import { streamChat } from './aiClient.js'
import { queueText } from './format.js'
import MarkdownText from './MarkdownText.jsx'
import './ai.css'

const PRESETS = ['这张照片拍了什么？', '分析构图与光线', '拍摄参数怎么样？', '站内还有同类照片吗？']

export default function PhotoAskAi({ photo, darkMode }) {
  const [enabled, setEnabled] = useState(false)
  const [open, setOpen] = useState(false)
  const [input, setInput] = useState('')
  const [answer, setAnswer] = useState('')
  const [streaming, setStreaming] = useState(false)
  const [error, setError] = useState('')
  const [history, setHistory] = useState([])
  const [queueInfo, setQueueInfo] = useState(null)
  const abortRef = useRef(null)

  useEffect(() => {
    let cancelled = false
    fetch('/api/ai/status', { headers: { Authorization: `Bearer ${localStorage.getItem('transphotos_token') || ''}` } })
      .then(r => r.json())
      .then(data => {
        if (!cancelled && data?.success && data.enabled) setEnabled(true)
      })
      .catch(() => {})
    return () => { cancelled = true }
  }, [])

  useEffect(() => () => { if (abortRef.current) abortRef.current.abort() }, [])

  const ask = async (text) => {
    const question = String(text || '').trim()
    if (!question || streaming || !photo) return

    setError('')
    setInput('')
    setAnswer('')
    setQueueInfo(null)
    setStreaming(true)

    const msgs = [...history, { role: 'user', content: question }]
    setHistory(msgs)

    const controller = new AbortController()
    abortRef.current = controller
    let received = ''

    try {
      await streamChat({
        messages: msgs,
        photoId: photo.id,
        signal: controller.signal,
        onDelta: (chunk) => {
          received += chunk
          setAnswer(received)
        },
        onQueue: (info) => setQueueInfo(info)
      })
      setHistory(prev => [...prev, { role: 'assistant', content: received }])
      if (!received) setAnswer('（没有返回内容，换个问法试试）')
    } catch (err) {
      if (err.name !== 'AbortError') setError(err.message || 'AI 服务异常')
    } finally {
      setStreaming(false)
      setQueueInfo(null)
      abortRef.current = null
    }
  }

  if (!enabled || !photo) return null

  return (
    <div className="ai-photo-entry">
      <button className="ai-photo-toggle" onClick={() => setOpen(v => !v)}>
        <Sparkles size={16} color="#667eea" />
        问 AI 这张照片
        <span style={{ marginLeft: 'auto', display: 'flex' }}>
          {open ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
        </span>
      </button>

      {open && (
        <div className="ai-photo-body">
          <div className="ai-photo-actions">
            {PRESETS.map(p => (
              <button key={p} className="ai-photo-chip" onClick={() => ask(p)} disabled={streaming}>{p}</button>
            ))}
          </div>

          {error && <div className="ai-error" style={{ margin: 0 }}>{error}</div>}

          {(answer || streaming) && (
            <div className="ai-photo-answer">
              {answer && <MarkdownText content={answer} />}
              {streaming && answer && <span className="ai-caret" />}
              {streaming && !answer && (
                queueText(queueInfo)
                  ? <span className="ai-queue-tip">{queueText(queueInfo)}</span>
                  : <span className="ai-thinking">正在思考…</span>
              )}
            </div>
          )}

          <div className="ai-photo-actions">
            <input
              className="ai-input"
              style={{ flex: 1, minWidth: 180 }}
              placeholder="围绕这张照片提问…"
              value={input}
              onChange={e => setInput(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); ask(input) } }}
              disabled={streaming}
            />
            <button className="ai-send" onClick={() => ask(input)} disabled={streaming || !input.trim()} aria-label="发送">
              {streaming ? <Loader2 size={18} className="ai-spin" /> : <Send size={18} />}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
