const getToken = () => localStorage.getItem('transphotos_token') || ''

/**
 * 与 /api/ai/chat 建立 SSE 连接，逐字回调。
 * onDelta(chunk) 文本增量；onCitations(list) 引用卡片；onMeta(info) 起始元信息
 */
export async function streamChat({ messages, photoId, onDelta, onCitations, onMeta, onQueue, onDone, onError, signal }) {
  const token = getToken()
  if (!token) throw new Error('请先登录后再使用 AI 助手')

  const res = await fetch('/api/ai/chat', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${token}`
    },
    body: JSON.stringify({ messages, photoId }),
    signal
  })

  if (!res.ok) {
    let message = `请求失败（${res.status}）`
    try {
      const data = await res.json()
      if (data?.error) message = data.error
    } catch {}
    throw new Error(message)
  }

  const reader = res.body.getReader()
  const decoder = new TextDecoder('utf-8')
  let buffer = ''
  let full = ''
  let citations = []

  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })

    let sepIndex
    while ((sepIndex = buffer.indexOf('\n\n')) !== -1) {
      const rawEvent = buffer.slice(0, sepIndex)
      buffer = buffer.slice(sepIndex + 2)

      let eventName = 'message'
      const dataLines = []
      rawEvent.split('\n').forEach(line => {
        if (line.startsWith('event:')) eventName = line.slice(6).trim()
        else if (line.startsWith('data:')) dataLines.push(line.slice(5).trim())
      })
      if (!dataLines.length) continue

      let payload
      try { payload = JSON.parse(dataLines.join('\n')) } catch { continue }

      if (eventName === 'delta' && payload.t) {
        full += payload.t
        if (onDelta) onDelta(payload.t)
      } else if (eventName === 'citations' && Array.isArray(payload)) {
        citations = payload
        if (onCitations) onCitations(payload)
      } else if (eventName === 'queue') {
        if (onQueue) onQueue(payload)
      } else if (eventName === 'meta') {
        if (onMeta) onMeta(payload)
      } else if (eventName === 'done') {
        if (onDone) onDone(payload)
      } else if (eventName === 'error') {
        if (onError) onError(payload.message)
        throw new Error(payload.message || 'AI 服务异常')
      }
    }
  }

  return { text: full, citations }
}
