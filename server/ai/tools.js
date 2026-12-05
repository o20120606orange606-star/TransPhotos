import { runWebSearch } from './search.js'

const norm = (v) => String(v ?? '').toLowerCase().trim()
const stripHtml = (html) => String(html || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim()
const clip = (text, len) => {
  const s = String(text || '').trim()
  return s.length > len ? s.slice(0, len) + '…' : s
}

// 与前端展示保持一致的照片详情地址
const photoUrl = (id) => `/photo/${id}`

const photoCitation = (p, snapshot) => {
  const owner = (snapshot.users || []).find(u => u.id === p.user_id)
  return {
    type: 'photo',
    id: p.id,
    title: p.title || '未命名照片',
    thumb: p.thumbnail_path || p.image_path || '',
    photographer: owner?.username || p.username || '',
    url: photoUrl(p.id)
  }
}

const buildPhotoBrief = (p) => {
  const parts = []
  parts.push(`编号 ${p.id}`)
  if (p.title) parts.push(`标题：${p.title}`)
  if (p.registration) parts.push(`注册号：${p.registration}`)
  if (p.aircraft_type) parts.push(`机型：${p.aircraft_type}`)
  if (p.airline) parts.push(`航空公司：${p.airline}`)
  if (p.location) parts.push(`地点：${p.location}`)
  if (p.camera || p.lens) parts.push(`器材：${[p.camera, p.lens].filter(Boolean).join(' / ')}`)
  if (p.date) parts.push(`日期：${p.date}`)
  return parts.join('｜') + `｜链接：${photoUrl(p.id)}`
}

export const TOOL_DEFINITIONS = [
  {
    type: 'function',
    function: {
      name: 'search_photos',
      description: '按关键词、分类、注册号、机型、航空公司搜站内已通过审核的照片。回答关于"有没有某类照片"的问题时使用。',
      parameters: {
        type: 'object',
        properties: {
          keyword: { type: 'string', description: '关键词，可匹配标题、注册号、机型、地点、摄影师等' },
          category: { type: 'string', description: '分类名称，如 汽车 / 火车/地铁 / 飞机' },
          limit: { type: 'number', description: '返回条数，1-10，默认 5' }
        },
        required: []
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'get_photo',
      description: '按照片编号读取单张照片的完整元数据（标题、描述、拍摄参数、分类、摄影师、点赞浏览数）。',
      parameters: {
        type: 'object',
        properties: { photo_id: { type: 'string', description: '照片编号' } },
        required: ['photo_id']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'search_airports',
      description: '查询站内机场资料库（机场代码、名称、城市、区域、简介）。回答机场相关问题必须用这个工具。',
      parameters: {
        type: 'object',
        properties: {
          keyword: { type: 'string', description: '机场代码、名称或城市，如 PEK / 首都 / 上海' },
          limit: { type: 'number', description: '返回条数，1-5，默认 3' }
        },
        required: ['keyword']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'search_databases',
      description: '查询站内交通工具数据库目录及每个库收录的条目数量，可按关键词过滤。',
      parameters: {
        type: 'object',
        properties: { keyword: { type: 'string', description: '数据库名称关键词，留空则返回全部' } },
        required: []
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'get_site_stats',
      description: '获取站点规模统计：照片总数、已通过数量、用户数、机场资料数、数据库数、规则数、分类数。',
      parameters: { type: 'object', properties: {}, required: [] }
    }
  },
  {
    type: 'function',
    function: {
      name: 'search_rules',
      description: '检索站内规则/公告类内容（上传规则、审核标准等）。回答"有什么要求/规则"时必须用这个工具。',
      parameters: {
        type: 'object',
        properties: { keyword: { type: 'string', description: '规则关键词，留空返回最近的规则' } },
        required: []
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'get_my_tickets',
      description: '查询当前登录用户自己提交的工单及其处理状态。只能查本人，不能查他人。',
      parameters: { type: 'object', properties: {}, required: [] }
    }
  },
  {
    type: 'function',
    function: {
      name: 'get_upload_guide',
      description: '获取本站上传流程与限制说明（支持格式、大小限制、单次数量、审核流程）。',
      parameters: { type: 'object', properties: {}, required: [] }
    }
  }
]

// 联网搜索工具：仅在后台开启后才会下发，避免模型无端调用
const WEB_SEARCH_TOOL = {
  type: 'function',
  function: {
    name: 'web_search',
    description: '联网搜索公开网页信息。站内工具查不到、或问题涉及站外实时信息（航空新闻、机型资料、机场动态、政策法规等）时使用。',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: '搜索关键词，尽量具体，如「A350 最大航程 座位数」' },
        limit: { type: 'number', description: '返回条数，1-8，默认 5' }
      },
      required: ['query']
    }
  }
}

const executeSearchPhotos = (args, ctx) => {
  const snapshot = ctx.snapshot()
  const keyword = norm(args.keyword)
  const categoryName = norm(args.category)
  const limit = Math.min(10, Math.max(1, Math.round(Number(args.limit) || 5)))

  let list = (snapshot.photos || []).filter(p => p.status === 'approved')

  if (categoryName) {
    const cat = (snapshot.categories || []).find(c => norm(c.name) === categoryName || norm(c.name).includes(categoryName))
    if (cat) list = list.filter(p => p.category_id === cat.id || p.subcategory_id === cat.id)
  }

  if (keyword) {
    list = list.filter(p => {
      const owner = (snapshot.users || []).find(u => u.id === p.user_id)
      const customFields = p.custom_fields && typeof p.custom_fields === 'object'
        ? Object.values(p.custom_fields).filter(Boolean).join(' ')
        : ''
      const haystack = [
        p.title, p.description, p.registration, p.aircraft_type, p.airline,
        p.location, p.camera, p.lens, p.vehicle_type, customFields,
        owner?.username, p.username
      ].map(norm).join(' ')
      return haystack.includes(keyword)
    })
  }

  const top = list.slice(0, limit)
  if (!top.length) {
    return { text: '站内没有找到符合条件的已通过照片。', citations: [] }
  }
  return {
    text: `共找到 ${list.length} 张符合条件的照片，展示前 ${top.length} 张：\n` + top.map(buildPhotoBrief).join('\n'),
    citations: top.map(p => photoCitation(p, snapshot))
  }
}

const executeGetPhoto = (args, ctx) => {
  const snapshot = ctx.snapshot()
  const target = String(args.photo_id ?? '').trim()
  const photo = (snapshot.photos || []).find(p => String(p.id) === target)
  if (!photo) return { text: `没有找到编号为 ${target} 的照片。`, citations: [] }

  const owner = (snapshot.users || []).find(u => u.id === photo.user_id)
  const cat = (snapshot.categories || []).find(c => c.id === photo.category_id)
  const lines = [
    `标题：${photo.title || '未命名'}`,
    `描述：${photo.description || '（无）'}`,
    `分类：${cat?.name || '未分类'}`,
    `摄影师：${owner?.username || photo.username || '未知'}`,
    `注册号：${photo.registration || '（未填写）'}`,
    `机型：${photo.aircraft_type || '（未填写）'}`,
    `航空公司：${photo.airline || '（未填写）'}`,
    `地点：${photo.location || '（未填写）'}`,
    `拍摄器材：${[photo.camera, photo.lens].filter(Boolean).join(' / ') || '（未填写）'}`,
    `拍摄参数：${photo.settings || '（未填写）'}`,
    `日期：${photo.date || '（未填写）'}`,
    `点赞 ${photo.likes || 0}｜浏览 ${photo.views || 0}`,
    `链接：${photoUrl(photo.id)}`
  ]
  return { text: lines.join('\n'), citations: [photoCitation(photo, snapshot)] }
}

const executeSearchAirports = (args, ctx) => {
  const snapshot = ctx.snapshot()
  const keyword = norm(args.keyword)
  const limit = Math.min(5, Math.max(1, Math.round(Number(args.limit) || 3)))
  if (!keyword) return { text: '请提供机场代码、名称或城市。', citations: [] }

  const list = (snapshot.airports || []).filter(a =>
    [a.code, a.name, a.city, a.region, a.country].map(norm).join(' ').includes(keyword)
  ).slice(0, limit)

  if (!list.length) return { text: `站内机场资料库没有匹配「${args.keyword}」的记录。`, citations: [] }

  return {
    text: list.map(a => `${a.code} ${a.name}（${a.city}，${a.country}）：${clip(a.description, 120)}`).join('\n'),
    citations: []
  }
}

const executeSearchDatabases = (args, ctx) => {
  const snapshot = ctx.snapshot()
  const keyword = norm(args.keyword)
  const dbs = (snapshot.databases || [])
  const entries = snapshot.dbEntries || []
  let list = dbs
  if (keyword) list = dbs.filter(d => norm(d.name).includes(keyword) || norm(d.description).includes(keyword))
  if (!list.length) return { text: '站内暂时没有匹配的数据库。', citations: [] }

  const lines = list.slice(0, 8).map(d => {
    const count = entries.filter(e => e.database_id === d.id).length
    return `《${d.name}》收录 ${count} 条${d.description ? '：' + clip(d.description, 60) : ''}`
  })
  return { text: `站内共有 ${dbs.length} 个数据库：\n` + lines.join('\n'), citations: [] }
}

const executeGetSiteStats = (args, ctx) => {
  const s = ctx.snapshot()
  const photos = s.photos || []
  const approved = photos.filter(p => p.status === 'approved').length
  return {
    text: [
      `照片总数：${photos.length}（已通过 ${approved}）`,
      `注册用户：${(s.users || []).length}`,
      `机场资料：${(s.airports || []).length} 条`,
      `交通工具数据库：${(s.databases || []).length} 个`,
      `规则条目：${(s.rules || []).length} 条`,
      `分类：${(s.categories || []).length} 个`
    ].join('\n'),
    citations: []
  }
}

const executeSearchRules = (args, ctx) => {
  const snapshot = ctx.snapshot()
  const keyword = norm(args.keyword)
  let list = snapshot.rules || []
  if (keyword) list = list.filter(r => norm(r.title + ' ' + stripHtml(r.content) + ' ' + r.category).includes(keyword))
  if (!list.length) return { text: '站内没有找到匹配的规则条目。', citations: [] }

  const lines = list.slice(0, 3).map(r =>
    `《${r.title || '未命名规则'}》${r.category ? '(' + r.category + ')' : ''}：${clip(stripHtml(r.content), 260)}`
  )
  return { text: `共 ${list.length} 条相关规则：\n` + lines.join('\n'), citations: [] }
}

const executeGetMyTickets = (args, ctx) => {
  const snapshot = ctx.snapshot()
  const userId = ctx.user?.id
  if (!userId) return { text: '未识别到登录用户，无法查询工单。', citations: [] }

  // 强制按当前登录用户过滤，模型无法指定他人
  const mine = (snapshot.tickets || []).filter(t => t.user_id === userId)
  if (!mine.length) return { text: '你还没有提交过工单。', citations: [] }

  const sorted = mine.slice().sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')))
  const lines = sorted.slice(0, 5).map(t => {
    const statusMap = { open: '待处理', pending: '处理中', replied: '已回复', closed: '已关闭' }
    return `${t.ticket_no || ('#' + t.id)}《${t.title || '无标题'}》：${statusMap[t.status] || t.status}${t.updated_at ? '（更新于 ' + String(t.updated_at).slice(0, 10) + '）' : ''}`
  })
  return { text: `你共有 ${mine.length} 个工单，最近 ${lines.length} 个：\n` + lines.join('\n'), citations: [] }
}

const executeGetUploadGuide = (args, ctx) => {
  const snapshot = ctx.snapshot()
  const upload = snapshot.siteConfig?.upload || {}
  const maxImage = upload.maxImageSizeMB || 20
  const maxVideo = upload.maxVideoSizeMB || 500
  const maxFiles = upload.maxFilesPerUpload || 10

  return {
    text: [
      '本站上传流程：',
      '1. 登录后进入「上传」页面，选择媒体类型（照片或视频）。',
      '2. 按提示填写标题、分类（汽车 / 火车地铁 / 飞机）及分类自定义字段，如注册号、机型、车次等。',
      '3. 可设置水印；上传后照片进入审核队列，审核通过才会在图库公开展示。',
      `限制：单张照片不超过 ${maxImage}MB，视频不超过 ${maxVideo}MB，单次最多 ${maxFiles} 个文件。`,
      '审核进度可通过「工单」或联系管理员咨询。'
    ].join('\n'),
    citations: []
  }
}

const executeWebSearch = async (args, ctx) => {
  const config = ctx.config || {}
  if (!config.webSearchEnabled) {
    return { text: '联网搜索当前未开启，请用站内工具能查到的信息回答。', citations: [] }
  }

  const query = String(args.query || '').trim()
  if (!query) return { text: '请提供搜索关键词。', citations: [] }

  const limit = Math.min(8, Math.max(1, Math.round(Number(args.limit) || 5)))
  const result = await runWebSearch({ config, query, limit })

  if (!result.ok) {
    return { text: `联网搜索失败（${result.providerName || '未知服务'}）：${result.error}。请如实说明无法获取联网结果，不要编造。`, citations: [] }
  }
  if (!result.items.length) {
    return { text: `联网搜索「${query}」没有返回有效结果。`, citations: [] }
  }

  const lines = result.items.map((it, i) =>
    `${i + 1}. ${it.title}｜${clip(it.snippet, 200)}｜${it.url}`
  )
  const head = result.answer
    ? `搜索「${query}」摘要：${result.answer}\n（来源：${result.providerName}）`
    : `搜索「${query}」共 ${result.items.length} 条结果（来源：${result.providerName}）：`

  return {
    text: head + '\n' + lines.join('\n'),
    citations: result.items.map(it => ({
      type: 'web',
      id: it.url,
      title: clip(it.title, 80),
      url: it.url
    }))
  }
}

const EXECUTORS = {
  search_photos: executeSearchPhotos,
  get_photo: executeGetPhoto,
  search_airports: executeSearchAirports,
  search_databases: executeSearchDatabases,
  get_site_stats: executeGetSiteStats,
  search_rules: executeSearchRules,
  get_my_tickets: executeGetMyTickets,
  get_upload_guide: executeGetUploadGuide,
  web_search: executeWebSearch
}

export function getToolDefinitions(config) {
  if (config?.webSearchEnabled) return [...TOOL_DEFINITIONS, WEB_SEARCH_TOOL]
  return TOOL_DEFINITIONS
}

// 返回 { text, citations }，永不抛错，避免工具异常打断对话（支持异步执行器）
export async function executeTool(name, rawArgs, ctx) {
  const fn = EXECUTORS[name]
  if (!fn) return { text: `未知工具：${name}`, citations: [] }

  let args = {}
  if (typeof rawArgs === 'string' && rawArgs.trim()) {
    try { args = JSON.parse(rawArgs) } catch { args = {} }
  } else if (rawArgs && typeof rawArgs === 'object') {
    args = rawArgs
  }

  try {
    const out = await fn(args, ctx)
    return out && typeof out === 'object' ? out : { text: String(out || ''), citations: [] }
  } catch (err) {
    console.error(`[AI] 工具 ${name} 执行失败:`, err.message)
    return { text: `工具 ${name} 执行失败，请改用其他方式回答或告知用户稍后再试。`, citations: [] }
  }
}
