// 联网搜索后端：统一输出 { title, url, snippet }
const TIMEOUT_MS = 15000

export const SEARCH_BACKENDS = {
  glm: {
    name: 'GLM 自带联网（智谱）',
    keyRequired: false,
    reuseModelConfig: true,
    hint: '复用上方服务商的 Base URL 与 Key 调智谱联网接口，无需额外申请',
    url: 'https://open.bigmodel.cn'
  },
  bocha: {
    name: '博查 Bocha',
    keyRequired: true,
    hint: '国内直连，中文搜索结果质量好',
    url: 'https://open.bochaai.com'
  },
  tavily: {
    name: 'Tavily',
    keyRequired: true,
    hint: '海外服务，注册即送免费额度，适合 AI 检索',
    url: 'https://tavily.com'
  },
  serper: {
    name: 'Serper（Google）',
    keyRequired: true,
    hint: '返回 Google 结果，中文与英文都覆盖',
    url: 'https://serper.dev'
  },
  duckduckgo: {
    name: 'DuckDuckGo（免密钥）',
    keyRequired: false,
    hint: '无需申请密钥，但服务器需能访问境外网络，结果可能不完整',
    url: 'https://duckduckgo.com'
  }
}

const decodeEntities = (s) => String(s || '')
  .replace(/&amp;/g, '&')
  .replace(/&lt;/g, '<')
  .replace(/&gt;/g, '>')
  .replace(/&quot;/g, '"')
  .replace(/&#x27;|&#39;/g, "'")
  .replace(/&nbsp;/g, ' ')

const stripHtml = (html) => decodeEntities(String(html || '').replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim()

const clip = (text, len) => {
  const s = String(text || '').trim()
  return s.length > len ? s.slice(0, len) + '…' : s
}

const fetchWithTimeout = async (url, options) => {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)
  try {
    return await fetch(url, { ...options, signal: controller.signal })
  } finally {
    clearTimeout(timer)
  }
}

const readJson = async (res) => {
  const raw = await res.text()
  if (!res.ok) throw new Error(`HTTP ${res.status}：${raw.slice(0, 160)}`)
  try {
    return JSON.parse(raw)
  } catch {
    throw new Error(`返回内容不是 JSON：${raw.slice(0, 120)}`)
  }
}

// 智谱 GLM 自带联网：复用当前服务商的 Base URL 与 Key，调 /web_search 端点
async function searchGlm({ query, limit, config }) {
  const baseUrl = String(config?.baseUrl || '').replace(/\/+$/, '')
  const apiKey = String(config?.apiKey || '').trim()
  if (!baseUrl || !apiKey) throw new Error('需要先在上方配置服务商 Base URL 与 API Key')

  const res = await fetchWithTimeout(`${baseUrl}/web_search`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`
    },
    body: JSON.stringify({
      search_engine: 'search_std',
      search_query: query,
      count: Math.min(20, Math.max(1, limit)),
      content_size: 'medium',
      search_recency_filter: 'noLimit'
    })
  })
  const json = await readJson(res)
  const list = json.search_result || json.data?.search_result || []
  const items = (Array.isArray(list) ? list : []).map(r => ({
    title: r.title || r.link || '未命名结果',
    url: r.link || r.url || '',
    snippet: clip(r.content || r.snippet, 400)
  }))
  return { answer: '', items }
}

async function searchTavily({ query, apiKey, limit }) {
  const res = await fetchWithTimeout('https://api.tavily.com/search', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      api_key: apiKey,
      query,
      max_results: limit,
      search_depth: 'basic',
      include_answer: true
    })
  })
  const json = await readJson(res)
  const items = (json.results || []).map(r => ({
    title: r.title || r.url || '未命名结果',
    url: r.url || '',
    snippet: clip(r.content, 400)
  }))
  return { answer: json.answer || '', items }
}

async function searchBocha({ query, apiKey, limit }) {
  const res = await fetchWithTimeout('https://api.bochaai.com/v1/web-search', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`
    },
    body: JSON.stringify({ query, count: limit, summary: true, freshness: 'noLimit' })
  })
  const json = await readJson(res)
  if (json.code && json.code !== 200) {
    throw new Error(json.msg || json.message || `博查返回错误码 ${json.code}`)
  }
  const pages = json.data?.webPages?.value || json.data?.webPages || []
  const items = (Array.isArray(pages) ? pages : []).map(r => ({
    title: r.name || r.title || r.url || '未命名结果',
    url: r.url || '',
    snippet: clip(r.summary || r.snippet || '', 400)
  }))
  return { answer: '', items }
}

async function searchSerper({ query, apiKey, limit }) {
  const res = await fetchWithTimeout('https://google.serper.dev/search', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-API-KEY': apiKey
    },
    body: JSON.stringify({ q: query, num: limit, hl: 'zh-cn' })
  })
  const json = await readJson(res)
  const items = (json.organic || []).map(r => ({
    title: r.title || r.link || '未命名结果',
    url: r.link || '',
    snippet: clip(r.snippet, 400)
  }))
  const answer = json.answerBox?.answer || json.answerBox?.snippet || ''
  return { answer, items }
}

const decodeDdgUrl = (href) => {
  let url = String(href || '')
  if (url.startsWith('//')) url = 'https:' + url
  const m = url.match(/[?&]uddg=([^&]+)/)
  if (m) {
    try { return decodeURIComponent(m[1]) } catch { /* 保留原链接 */ }
  }
  return decodeEntities(url)
}

async function searchDuckDuckGo({ query, limit }) {
  const res = await fetchWithTimeout(
    `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}&kl=cn-zh`,
    {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0 Safari/537.36',
        'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8'
      }
    }
  )
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  const html = await res.text()

  const items = []
  const linkRe = /<a[^>]+class="[^"]*result__a[^"]*"[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g
  let m
  while ((m = linkRe.exec(html)) && items.length < limit * 2) {
    items.push({ url: decodeDdgUrl(m[1]), title: stripHtml(m[2]), snippet: '' })
  }

  const snippetRe = /<a[^>]+class="[^"]*result__snippet[^"]*"[^>]*>([\s\S]*?)<\/a>/g
  let i = 0
  while ((m = snippetRe.exec(html)) && i < items.length) {
    items[i].snippet = clip(stripHtml(m[1]), 400)
    i++
  }

  return { answer: '', items: items.slice(0, limit) }
}

const RUNNERS = {
  glm: searchGlm,
  bocha: searchBocha,
  tavily: searchTavily,
  serper: searchSerper,
  duckduckgo: searchDuckDuckGo
}

/**
 * 执行一次联网搜索，永不抛错。
 * 返回 { ok, provider, providerName, answer, items, error }
 */
export async function runWebSearch({ config, query, limit = 5 }) {
  const q = String(query || '').trim().slice(0, 300)
  if (!q) return { ok: false, error: '搜索关键词为空' }

  const providerId = Object.prototype.hasOwnProperty.call(RUNNERS, config?.searchProvider)
    ? config.searchProvider
    : 'bocha'
  const meta = SEARCH_BACKENDS[providerId]
  const apiKey = String(config?.searchApiKey || '').trim()

  if (meta.keyRequired && !apiKey) {
    return { ok: false, provider: providerId, providerName: meta.name, error: `未配置 ${meta.name} 的 API Key` }
  }

  const count = Math.min(8, Math.max(1, Math.round(Number(limit) || 5)))

  try {
    const out = await RUNNERS[providerId]({ query: q, apiKey, limit: count, config })
    return {
      ok: true,
      provider: providerId,
      providerName: meta.name,
      answer: clip(out.answer, 600),
      items: (out.items || []).filter(it => it.title && it.url).slice(0, count)
    }
  } catch (err) {
    return {
      ok: false,
      provider: providerId,
      providerName: meta.name,
      error: err.name === 'AbortError' ? '搜索请求超时（15 秒）' : err.message
    }
  }
}
