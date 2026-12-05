import { estimateTokens } from './usage.js'

const TOOL_RETRY_HINT = /tool|function|unsupported|not support/i
const MAX_ROUNDS = 3

class ProviderError extends Error {
  constructor(message, status, body) {
    super(message)
    this.status = status
    this.body = body
  }
}

// 解析 OpenAI 兼容的 SSE 流，同时累积普通文本与工具调用增量
async function streamOnce({ config, messages, tools, onDelta, signal }) {
  const controller = new AbortController()
  const onAbort = () => controller.abort()
  if (signal) {
    if (signal.aborted) controller.abort()
    else signal.addEventListener('abort', onAbort, { once: true })
  }
  const timeout = setTimeout(() => controller.abort(), 60000)

  const body = {
    model: config.model,
    messages,
    stream: true,
    temperature: config.temperature,
    max_tokens: config.maxTokens
  }
  if (tools && tools.length) {
    body.tools = tools
    body.tool_choice = 'auto'
  }

  let response
  try {
    response = await fetch(`${config.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${config.apiKey}`
      },
      body: JSON.stringify(body),
      signal: controller.signal
    })
  } catch (err) {
    clearTimeout(timeout)
    if (signal) signal.removeEventListener('abort', onAbort)
    if (err.name === 'AbortError') {
      const e = new Error('AI 请求超时或被中断')
      e.aborted = true
      throw e
    }
    throw new ProviderError(`无法连接 AI 服务：${err.message}`, 0, '')
  }

  if (!response.ok) {
    let text = ''
    try { text = await response.text() } catch {}
    clearTimeout(timeout)
    if (signal) signal.removeEventListener('abort', onAbort)
    throw new ProviderError(`AI 服务返回 ${response.status}：${String(text).slice(0, 300)}`, response.status, text)
  }

  let content = ''
  let usage = null
  const toolCalls = new Map()

  const mergeToolCallDelta = (deltas) => {
    deltas.forEach((d, i) => {
      const index = typeof d.index === 'number' ? d.index : i
      if (!toolCalls.has(index)) toolCalls.set(index, { id: '', name: '', arguments: '' })
      const acc = toolCalls.get(index)
      if (d.id) acc.id = d.id
      if (d.function?.name) acc.name += d.function.name
      if (d.function?.arguments) acc.arguments += d.function.arguments
    })
  }

  const handlePayload = (payload) => {
    if (payload.usage) usage = payload.usage
    const choice = payload.choices?.[0]
    if (!choice) return
    const delta = choice.delta || {}
    if (delta.content) {
      content += delta.content
      if (onDelta) onDelta(delta.content)
    }
    if (Array.isArray(delta.tool_calls) && delta.tool_calls.length) {
      mergeToolCallDelta(delta.tool_calls)
    }
    // 部分中转服务只在非增量字段里给工具调用
    if (Array.isArray(choice.message?.tool_calls) && choice.message.tool_calls.length) {
      mergeToolCallDelta(choice.message.tool_calls.map(tc => ({
        index: tc.index,
        id: tc.id,
        function: tc.function
      })))
    }
  }

  const reader = response.body.getReader()
  const decoder = new TextDecoder('utf-8')
  let buffer = ''

  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })

      let newlineIndex
      while ((newlineIndex = buffer.indexOf('\n')) !== -1) {
        const line = buffer.slice(0, newlineIndex).trim()
        buffer = buffer.slice(newlineIndex + 1)
        if (!line || line.startsWith(':')) continue
        if (!line.startsWith('data:')) continue
        const data = line.slice(5).trim()
        if (!data || data === '[DONE]') continue
        try {
          handlePayload(JSON.parse(data))
        } catch {
          // 忽略无法解析的分片
        }
      }
    }
  } catch (err) {
    if (err.name === 'AbortError') {
      const e = new Error('AI 请求超时或被中断')
      e.aborted = true
      throw e
    }
    throw new ProviderError(`读取 AI 响应失败：${err.message}`, 0, '')
  } finally {
    clearTimeout(timeout)
    if (signal) signal.removeEventListener('abort', onAbort)
  }

  return {
    content,
    toolCalls: Array.from(toolCalls.values()).filter(tc => tc.name),
    usage
  }
}

/**
 * 跑完整的多轮对话：首轮可能触发工具调用，执行后继续请求直到产出文本。
 * onDelta 会实时把文本增量推给调用方。
 */
export async function runChat({ config, messages, tools, executeTool, toolCtx, onDelta, signal }) {
  const citations = []
  const usedTools = []
  let text = ''
  let tokens = 0
  const working = messages.slice()

  for (let round = 0; round < MAX_ROUNDS; round++) {
    const allowTools = config.toolsEnabled && Array.isArray(tools) && tools.length > 0 && round < MAX_ROUNDS - 1

    let result
    try {
      result = await streamOnce({ config, messages: working, tools: allowTools ? tools : null, onDelta, signal })
    } catch (err) {
      // 服务商不支持 function calling 时，自动降级为纯问答
      if (allowTools && err.status === 400 && TOOL_RETRY_HINT.test(String(err.body || err.message))) {
        result = await streamOnce({ config, messages: working, tools: null, onDelta, signal })
      } else {
        throw err
      }
    }

    text += result.content || ''
    tokens += result.usage?.total_tokens || 0

    if (!result.toolCalls.length) break

    working.push({
      role: 'assistant',
      content: result.content || null,
      tool_calls: result.toolCalls.map((tc, i) => ({
        id: tc.id || `call_${round}_${i}`,
        type: 'function',
        function: { name: tc.name, arguments: tc.arguments || '{}' }
      }))
    })

    for (const [i, tc] of result.toolCalls.entries()) {
      const callId = tc.id || `call_${round}_${i}`
      const outcome = await executeTool(tc.name, tc.arguments, toolCtx || {})
      usedTools.push(tc.name)
      if (outcome.citations?.length) {
        outcome.citations.forEach(c => {
          if (!citations.some(x => x.type === c.type && String(x.id) === String(c.id))) citations.push(c)
        })
      }
      working.push({
        role: 'tool',
        tool_call_id: callId,
        content: String(outcome.text || '').slice(0, 4000)
      })
    }
  }

  if (!tokens) {
    const promptChars = working.map(m => (typeof m.content === 'string' ? m.content : '')).join('').length
    tokens = estimateTokens('x'.repeat(promptChars) + text)
  }

  return { text, citations, usedTools, tokens }
}

export async function testConnection(config) {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 20000)
  try {
    const res = await fetch(`${config.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${config.apiKey}`
      },
      body: JSON.stringify({
        model: config.model,
        messages: [{ role: 'user', content: '回复"ok"两个字符即可' }],
        max_tokens: 16,
        stream: false
      }),
      signal: controller.signal
    })
    const raw = await res.text()
    if (!res.ok) {
      return { ok: false, message: `连接失败（HTTP ${res.status}）：${raw.slice(0, 200)}` }
    }
    let reply = ''
    try {
      reply = JSON.parse(raw)?.choices?.[0]?.message?.content || ''
    } catch {}
    return { ok: true, message: `连接成功，模型回复：${String(reply).slice(0, 80) || '(空)'}` }
  } catch (err) {
    return { ok: false, message: `连接异常：${err.message}` }
  } finally {
    clearTimeout(timeout)
  }
}
