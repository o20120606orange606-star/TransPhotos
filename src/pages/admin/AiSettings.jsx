import { useState, useEffect, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  ArrowLeft, Loader2, AlertCircle, Bot, Save, RotateCcw, Plug, Activity,
  RefreshCw, ChevronDown, Check, MessageSquare, Coins, Users, Gauge, Globe
} from 'lucide-react'
import { useAuth } from '../../contexts/AuthContext.jsx'
import './AiSettings.css'

const DEFAULTS = {
  enabled: false,
  baseUrl: 'https://api.deepseek.com/v1',
  apiKey: '',
  model: 'deepseek-chat',
  temperature: 0.3,
  maxTokens: 800,
  toolsEnabled: true,
  visionEnabled: false,
  visionModel: '',
  webSearchEnabled: false,
  searchProvider: 'tavily',
  searchApiKey: '',
  dailyPerUser: 20,
  dailyTotalTokens: 300000,
  maxConcurrency: 2,
  maxQueueSize: 20,
  queueTimeoutSec: 90,
  welcome: '',
  systemPromptExtra: ''
}

// 简约下拉：自绘菜单，适配明亮 / 深色 / 液态玻璃三种主题
function Select({ value, options, onChange, disabled, placeholder = '请选择' }) {
  const [open, setOpen] = useState(false)
  const ref = useRef(null)

  useEffect(() => {
    if (!open) return
    const onDocClick = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false) }
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', onDocClick)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDocClick)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  const current = options.find(o => o.value === value)

  return (
    <div className={`ai-select${open ? ' is-open' : ''}`} ref={ref}>
      <button type="button" className="ai-select-trigger" disabled={disabled}
        onClick={() => !disabled && setOpen(v => !v)}>
        <span className={current ? '' : 'is-placeholder'}>{current?.label || placeholder}</span>
        <ChevronDown size={15} className="ai-select-chevron" />
      </button>
      {open && (
        <div className="ai-select-menu" role="listbox">
          {options.map(o => (
            <button key={o.value} type="button" role="option" aria-selected={o.value === value}
              className={`ai-select-option${o.value === value ? ' is-active' : ''}`}
              onClick={() => { onChange(o.value); setOpen(false) }}>
              <span>{o.label}</span>
              {o.value === value && <Check size={14} />}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

// 可输入 + 可下拉的模型选择器
function ComboBox({ value, options, onChange, disabled, placeholder }) {
  const [open, setOpen] = useState(false)
  const ref = useRef(null)

  useEffect(() => {
    if (!open) return
    const onDocClick = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false) }
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', onDocClick)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDocClick)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  return (
    <div className={`ai-combo${open ? ' is-open' : ''}`} ref={ref}>
      <input className="ai-combo-input" value={value} disabled={disabled} placeholder={placeholder}
        onChange={e => onChange(e.target.value)} />
      <button type="button" className="ai-combo-arrow" disabled={disabled || options.length === 0}
        onClick={() => setOpen(v => !v)} aria-label="展开模型列表">
        <ChevronDown size={15} />
      </button>
      {open && options.length > 0 && (
        <div className="ai-select-menu ai-combo-menu" role="listbox">
          {options.map(m => (
            <button key={m} type="button" role="option" aria-selected={m === value}
              className={`ai-select-option${m === value ? ' is-active' : ''}`}
              onClick={() => { onChange(m); setOpen(false) }}>
              <span>{m}</span>
              {m === value && <Check size={14} />}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

// 后端未返回列表时的兜底，避免下拉空白
const SEARCH_FALLBACK = [
  { id: 'glm', name: 'GLM 自带联网（智谱）', hint: '复用上方服务商的 Base URL 与 Key 调智谱联网接口，无需额外申请' },
  { id: 'bocha', name: '博查 Bocha', hint: '国内直连，中文搜索结果质量好' },
  { id: 'tavily', name: 'Tavily', hint: '海外服务，注册即送免费额度，适合 AI 检索' },
  { id: 'serper', name: 'Serper（Google）', hint: '返回 Google 结果，中文与英文都覆盖' },
  { id: 'duckduckgo', name: 'DuckDuckGo（免密钥）', hint: '无需申请密钥，但服务器需能访问境外网络，结果可能不完整' }
]

function Toggle({ checked, onChange, disabled }) {
  return (
    <button type="button" role="switch" aria-checked={checked} disabled={disabled}
      className={`ai-switch${checked ? ' is-on' : ''}`} onClick={() => onChange(!checked)}>
      <span className="ai-switch-knob" />
    </button>
  )
}

function AiSettings() {
  const navigate = useNavigate()
  const { user } = useAuth()
  const token = localStorage.getItem('transphotos_token')
  const isSuperAdmin = user?.role === 'superadmin'

  const [config, setConfig] = useState(null)
  const [usage, setUsage] = useState(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [saving, setSaving] = useState(false)
  const [testing, setTesting] = useState(false)
  const [message, setMessage] = useState('')
  const [messageType, setMessageType] = useState('success')
  const [apiKeyInput, setApiKeyInput] = useState('')
  const [providers, setProviders] = useState([])
  const [searchProviders, setSearchProviders] = useState([])
  const [remoteModels, setRemoteModels] = useState([])
  const [fetchingModels, setFetchingModels] = useState(false)
  const [modelHint, setModelHint] = useState(null)
  const [searchKeyInput, setSearchKeyInput] = useState('')
  const [testingSearch, setTestingSearch] = useState(false)
  const [searchHint, setSearchHint] = useState(null)
  const [queueStats, setQueueStats] = useState(null)

  useEffect(() => {
    let cancelled = false
    fetch('/api/admin/ai-config', { headers: { Authorization: `Bearer ${token}` } })
      .then(res => res.json().catch(() => ({})))
      .then(data => {
        if (cancelled) return
        if (data && data.success && data.config) {
          setConfig({ ...DEFAULTS, ...data.config })
          setUsage(data.usage || null)
        } else {
          setLoadError(data?.error === '未登录' || data?.error === '登录已过期' ? '登录状态已过期，请重新登录后再试' : `配置加载失败：${data?.error || '服务器返回异常'}`)
        }
        setLoading(false)
      })
      .catch(() => {
        if (cancelled) return
        setLoadError('网络异常，无法加载 AI 配置，请刷新页面重试')
        setLoading(false)
      })
    return () => { cancelled = true }
  }, [token])

  useEffect(() => {
    fetch('/api/admin/ai-providers', { headers: { Authorization: `Bearer ${token}` } })
      .then(res => res.json().catch(() => ({})))
      .then(data => {
        if (data?.success && Array.isArray(data.providers)) setProviders(data.providers)
        if (data?.success && Array.isArray(data.searchProviders)) setSearchProviders(data.searchProviders)
      })
      .catch(() => {})
  }, [token])

  // 实时轮询并发占用与排队情况
  useEffect(() => {
    let cancelled = false
    const load = () => {
      fetch('/api/admin/ai-queue', { headers: { Authorization: `Bearer ${token}` } })
        .then(res => res.json().catch(() => ({})))
        .then(data => { if (!cancelled && data?.success) setQueueStats(data.queue) })
        .catch(() => {})
    }
    load()
    const timer = setInterval(load, 5000)
    return () => { cancelled = true; clearInterval(timer) }
  }, [token])

  const update = (key, value) => setConfig(c => ({ ...c, [key]: value }))

  const normalizeUrl = (u) => String(u || '').trim().replace(/\/+$/, '')
  const matchedProvider = providers.find(p => p.baseUrl && normalizeUrl(p.baseUrl) === normalizeUrl(config?.baseUrl))
  const providerId = matchedProvider?.id || (config ? 'custom' : '')

  // 候选模型 = 服务商预设 + 从 /models 拉取到的列表
  const modelOptions = [...new Set([...(matchedProvider?.models || []), ...remoteModels])]
  const searchOptions = searchProviders.length ? searchProviders : SEARCH_FALLBACK
  const currentSearch = searchOptions.find(p => p.id === config?.searchProvider)

  const handleProviderChange = (id) => {
    const p = providers.find(x => x.id === id)
    if (!p) return
    if (p.baseUrl) update('baseUrl', p.baseUrl)
    if (p.models?.length) update('model', p.models[0])
    setRemoteModels([])
  }

  const handleFetchModels = () => {
    if (!config) return
    setFetchingModels(true)
    setModelHint(null)
    fetch('/api/admin/ai-models', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ baseUrl: config.baseUrl, apiKey: apiKeyInput.trim() || undefined })
    })
      .then(res => res.json().catch(() => ({})))
      .then(data => {
        if (data?.success) {
          setRemoteModels(data.models || [])
          if (!config.model && data.models?.length) update('model', data.models[0])
          setModelHint({ type: 'success', text: `已获取 ${data.models.length} 个模型，点右侧箭头选择` })
        } else {
          setModelHint({ type: 'error', text: data?.error || '拉取模型列表失败' })
        }
        setFetchingModels(false)
        setTimeout(() => setModelHint(null), 8000)
      })
      .catch(() => {
        setModelHint({ type: 'error', text: '拉取模型列表失败，请检查网络' })
        setFetchingModels(false)
      })
  }

  const handleTestSearch = () => {
    if (!config) return
    setTestingSearch(true)
    setSearchHint(null)
    fetch('/api/admin/ai-search-test', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        searchProvider: config.searchProvider,
        searchApiKey: searchKeyInput.trim() || undefined
      })
    })
      .then(res => res.json().catch(() => ({})))
      .then(data => {
        if (data?.success) {
          const first = data.sample?.[0]?.title
          setSearchHint({ type: 'success', text: `连接正常，${data.providerName} 返回 ${data.count} 条${first ? `，例如：${first}` : ''}` })
        } else {
          setSearchHint({ type: 'error', text: data?.error || '测试失败' })
        }
        setTestingSearch(false)
      })
      .catch(() => {
        setSearchHint({ type: 'error', text: '测试请求失败，请检查网络' })
        setTestingSearch(false)
      })
  }

  const handleSave = () => {
    if (!isSuperAdmin || !config) return
    setSaving(true)
    setMessage('')
    const payload = { ...config }
    if (apiKeyInput.trim()) payload.apiKey = apiKeyInput.trim()
    else delete payload.apiKey
    if (searchKeyInput.trim()) payload.searchApiKey = searchKeyInput.trim()
    else delete payload.searchApiKey

    fetch('/api/admin/ai-config', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    })
      .then(res => res.json().catch(() => ({})))
      .then(data => {
        if (data?.success) {
          setConfig({ ...DEFAULTS, ...data.config })
          setApiKeyInput('')
          setSearchKeyInput('')
          setMessage('AI 配置已保存，立即生效')
          setMessageType('success')
        } else {
          setMessage(data?.error === '需要超级管理员权限' ? '保存失败：仅超级管理员可修改 AI 配置' : (data?.error || '保存失败，请重试'))
          setMessageType('error')
        }
        setSaving(false)
        setTimeout(() => setMessage(''), 4000)
      })
      .catch(() => {
        setMessage('网络错误，请重试')
        setMessageType('error')
        setSaving(false)
      })
  }

  const handleTest = () => {
    setTesting(true)
    setMessage('')
    fetch('/api/admin/ai-test', { method: 'POST', headers: { Authorization: `Bearer ${token}` } })
      .then(res => res.json().catch(() => ({})))
      .then(data => {
        setMessage(data?.message || '测试结束')
        setMessageType(data?.success ? 'success' : 'error')
        setTesting(false)
        setTimeout(() => setMessage(''), 6000)
      })
      .catch(() => {
        setMessage('测试请求失败')
        setMessageType('error')
        setTesting(false)
      })
  }

  if (loading) {
    return (
      <div className="ai-admin ai-admin-loading">
        <Loader2 size={30} className="ai-admin-spin" />
      </div>
    )
  }

  if (!config) {
    return (
      <div className="ai-admin ai-admin-empty">
        <AlertCircle size={36} />
        <h1>AI 配置加载失败</h1>
        <p>{loadError || '配置加载失败'}</p>
        <button type="button" className="ai-btn ai-btn-primary" onClick={() => window.location.reload()}>重新加载</button>
      </div>
    )
  }

  const stats = [
    { key: '请求次数', value: usage?.totalCount ?? 0, icon: MessageSquare, tone: 'indigo' },
    { key: '消耗 Token', value: usage?.totalTokens ?? 0, icon: Coins, tone: 'violet' },
    { key: '活跃用户', value: usage?.activeUsers ?? 0, icon: Users, tone: 'cyan' },
    { key: '每日人均上限', value: config.dailyPerUser, icon: Gauge, tone: 'amber' }
  ]

  return (
    <div className="ai-admin">
      <div className="ai-admin-header">
        <div className="ai-admin-heading">
          <div className="ai-admin-logo"><Bot size={22} /></div>
          <div>
            <h1>AI 助手配置</h1>
            <p>接入任意 OpenAI 兼容服务，配置站内问答助手与用量额度</p>
          </div>
        </div>
        <button type="button" className="ai-btn ai-btn-ghost" onClick={() => navigate('/admin')}>
          <ArrowLeft size={16} /> 返回后台
        </button>
      </div>

      {!isSuperAdmin && (
        <div className="ai-notice is-warn">
          <AlertCircle size={15} /> 当前账号为只读模式，仅超级管理员可修改 AI 配置
        </div>
      )}

      {message && (
        <div className={`ai-notice ${messageType === 'success' ? 'is-success' : 'is-error'}`}>
          {messageType === 'success' ? <Save size={15} /> : <AlertCircle size={15} />} {message}
        </div>
      )}

      {usage && (
        <section className="ai-card">
          <div className="ai-card-head">
            <div className="ai-card-title">
              <Activity size={15} /> 今日用量
              <span className="ai-card-sub">{usage.date}</span>
            </div>
          </div>
          <div className="ai-stat-grid">
            {stats.map(s => {
              const Icon = s.icon
              return (
                <div className="ai-stat" key={s.key}>
                  <div className={`ai-stat-icon tone-${s.tone}`}><Icon size={15} /></div>
                  <div>
                    <div className="ai-stat-value">{s.value}</div>
                    <div className="ai-stat-label">{s.key}</div>
                  </div>
                </div>
              )
            })}
          </div>
          {usage.recentDays?.length > 0 && (
            <div className="ai-chart-wrap">
              <div className="ai-chart">
                {usage.recentDays.map(d => {
                  const max = Math.max(...usage.recentDays.map(x => x.requests), 1)
                  const h = Math.max(4, Math.round((d.requests / max) * 54))
                  return (
                    <div className="ai-chart-col" key={d.date} title={`${d.date}：${d.requests} 次 / ${d.tokens} tokens`}>
                      <span className="ai-chart-count">{d.requests}</span>
                      <div className="ai-chart-bar" style={{ height: h }} />
                      <span className="ai-chart-date">{d.date.slice(5)}</span>
                    </div>
                  )
                })}
              </div>
            </div>
          )}
        </section>
      )}

      <div className="ai-grid">
        <section className="ai-card">
          <div className="ai-card-head">
            <div className="ai-card-title"><Plug size={15} /> 服务接入</div>
            <Toggle checked={config.enabled} disabled={!isSuperAdmin} onChange={v => update('enabled', v)} />
          </div>

          <div className="ai-row">
            <label>服务商</label>
            <div className="ai-row-control">
              <Select
                value={providerId}
                disabled={!isSuperAdmin}
                onChange={handleProviderChange}
                options={providers.map(p => ({ value: p.id, label: p.name }))}
                placeholder="加载中…"
              />
              {matchedProvider?.note && <span className="ai-inline-hint">{matchedProvider.note}</span>}
            </div>
          </div>

          <div className="ai-row">
            <label>Base URL</label>
            <div className="ai-row-control">
              <input className="ai-field-input" value={config.baseUrl} disabled={!isSuperAdmin}
                onChange={e => update('baseUrl', e.target.value)} placeholder="https://api.deepseek.com/v1" />
            </div>
          </div>

          <div className="ai-row">
            <label>API Key</label>
            <div className="ai-row-control">
              <input className="ai-field-input" type="password" value={apiKeyInput} disabled={!isSuperAdmin}
                onChange={e => setApiKeyInput(e.target.value)}
                placeholder={config.hasApiKey ? `已配置 ${config.apiKeyMask}，留空不修改` : '填入 API Key'} />
            </div>
          </div>

          <div className="ai-row">
            <label>模型名称</label>
            <div className="ai-row-control">
              <div className="ai-model-line">
                <ComboBox value={config.model} options={modelOptions} disabled={!isSuperAdmin}
                  onChange={v => update('model', v)} placeholder="选择或输入模型 ID" />
                <button type="button" className="ai-btn ai-btn-soft ai-btn-sm"
                  onClick={handleFetchModels} disabled={fetchingModels || !isSuperAdmin}>
                  {fetchingModels
                    ? <Loader2 size={13} className="ai-admin-spin" />
                    : <RefreshCw size={13} />}
                  {fetchingModels ? '拉取中' : '拉取模型'}
                </button>
              </div>
              {modelHint && (
                <span className={`ai-inline-msg is-${modelHint.type}`}>{modelHint.text}</span>
              )}
            </div>
          </div>

          <div className="ai-row">
            <label>工具调用</label>
            <div className="ai-row-control ai-row-inline">
              <Toggle checked={config.toolsEnabled} disabled={!isSuperAdmin} onChange={v => update('toolsEnabled', v)} />
              <span className="ai-inline-hint">允许助手查询站内照片、机场与规则</span>
            </div>
          </div>

          <p className="ai-card-foot">选择服务商会自动填好 Base URL 与常用模型；密钥只保存在服务器端，不会回传浏览器。若服务不支持 function calling，会自动降级为纯问答。</p>
        </section>

        <section className="ai-card">
          <div className="ai-card-head">
            <div className="ai-card-title"><Gauge size={15} /> 生成与额度</div>
          </div>

          <div className="ai-row">
            <label>温度 <span className="ai-label-value">{Number(config.temperature).toFixed(2)}</span></label>
            <div className="ai-row-control">
              <input type="range" min="0" max="1.5" step="0.05" className="ai-range"
                value={config.temperature} disabled={!isSuperAdmin}
                onChange={e => update('temperature', parseFloat(e.target.value))} />
              <div className="ai-range-scale"><span>严谨 0</span><span>发散 1.5</span></div>
            </div>
          </div>

          <div className="ai-row">
            <label>单次输出上限</label>
            <div className="ai-row-control">
              <input className="ai-field-input ai-input-num" type="number" value={config.maxTokens} disabled={!isSuperAdmin}
                onChange={e => update('maxTokens', parseInt(e.target.value) || 0)} />
              <span className="ai-unit">Token</span>
            </div>
          </div>

          <div className="ai-row">
            <label>每用户每日次数</label>
            <div className="ai-row-control">
              <input className="ai-field-input ai-input-num" type="number" value={config.dailyPerUser} disabled={!isSuperAdmin}
                onChange={e => update('dailyPerUser', parseInt(e.target.value) || 0)} />
              <span className="ai-unit">次 / 天</span>
            </div>
          </div>

          <div className="ai-row">
            <label>全站每日 Token</label>
            <div className="ai-row-control">
              <input className="ai-field-input ai-input-num" type="number" value={config.dailyTotalTokens} disabled={!isSuperAdmin}
                onChange={e => update('dailyTotalTokens', parseInt(e.target.value) || 0)} />
              <span className="ai-unit">预算</span>
            </div>
          </div>

          <div className="ai-row">
            <label>同时处理数</label>
            <div className="ai-row-control">
              <input className="ai-field-input ai-input-num" type="number" min="1" max="20" value={config.maxConcurrency} disabled={!isSuperAdmin}
                onChange={e => update('maxConcurrency', parseInt(e.target.value) || 1)} />
              <span className="ai-unit">个并发</span>
            </div>
          </div>

          <div className="ai-row">
            <label>排队上限</label>
            <div className="ai-row-control">
              <input className="ai-field-input ai-input-num" type="number" min="0" max="200" value={config.maxQueueSize} disabled={!isSuperAdmin}
                onChange={e => update('maxQueueSize', parseInt(e.target.value) || 0)} />
              <span className="ai-unit">人</span>
            </div>
          </div>

          <div className="ai-row">
            <label>排队超时</label>
            <div className="ai-row-control">
              <input className="ai-field-input ai-input-num" type="number" min="5" max="600" value={config.queueTimeoutSec} disabled={!isSuperAdmin}
                onChange={e => update('queueTimeoutSec', parseInt(e.target.value) || 5)} />
              <span className="ai-unit">秒</span>
            </div>
          </div>

          <div className="ai-queue-live">
            <span className={`ai-queue-dot${queueStats?.active > 0 ? ' is-busy' : ''}`} />
            正在处理 <b>{queueStats?.active ?? 0}</b> / {queueStats?.concurrency ?? config.maxConcurrency}
            <span className="ai-queue-sep">·</span>
            排队 <b>{queueStats?.waiting ?? 0}</b> 人
            {queueStats?.avgSeconds > 0 && (
              <>
                <span className="ai-queue-sep">·</span>
                平均耗时 {queueStats.avgSeconds} 秒
              </>
            )}
          </div>

          <p className="ai-card-foot">
            次数填 0 表示不限次，Token 预算填 0 表示不限制。超出预算会自动拒绝请求，防止费用失控。<br />
            并发数按你的 API 平台限制填写；超出的用户自动排队并看到前面人数与预计等待时间。排队上限填 0 表示不排队、忙时直接提示稍后再试。
          </p>
        </section>

        <section className="ai-card">
          <div className="ai-card-head">
            <div className="ai-card-title"><Globe size={15} /> 增强能力</div>
          </div>

          <div className="ai-row">
            <label>联网搜索</label>
            <div className="ai-row-control ai-row-inline">
              <Toggle checked={config.webSearchEnabled} disabled={!isSuperAdmin}
                onChange={v => update('webSearchEnabled', v)} />
              <span className="ai-inline-hint">允许助手搜索站外实时信息并给出链接</span>
            </div>
          </div>

          {config.webSearchEnabled && (
            <>
              <div className="ai-row">
                <label>搜索服务</label>
                <div className="ai-row-control">
                  <Select
                    value={config.searchProvider}
                    disabled={!isSuperAdmin}
                    onChange={v => { update('searchProvider', v); setSearchHint(null) }}
                    options={searchOptions.map(p => ({ value: p.id, label: p.name }))}
                    placeholder="加载中…"
                  />
                  {currentSearch?.hint && (
                    <span className="ai-inline-hint">{currentSearch.hint}</span>
                  )}
                </div>
              </div>

              {config.searchProvider !== 'glm' && (
                <div className="ai-row">
                  <label>搜索 Key</label>
                  <div className="ai-row-control">
                    <div className="ai-model-line">
                      <input className="ai-field-input" type="password" value={searchKeyInput} disabled={!isSuperAdmin}
                        onChange={e => setSearchKeyInput(e.target.value)}
                        placeholder={config.hasSearchApiKey ? `已配置 ${config.searchApiKeyMask}，留空不修改` : '填入搜索服务的 API Key'} />
                      <button type="button" className="ai-btn ai-btn-soft ai-btn-sm"
                        onClick={handleTestSearch} disabled={testingSearch || !isSuperAdmin}>
                        {testingSearch ? <Loader2 size={13} className="ai-admin-spin" /> : <Plug size={13} />}
                        {testingSearch ? '测试中' : '测试搜索'}
                      </button>
                    </div>
                    {config.searchProvider === 'duckduckgo' && (
                      <span className="ai-inline-hint">DuckDuckGo 无需 Key，直接点「测试搜索」验证服务器能否访问</span>
                    )}
                    {searchHint && <span className={`ai-inline-msg is-${searchHint.type}`}>{searchHint.text}</span>}
                  </div>
                </div>
              )}

              {config.searchProvider === 'glm' && (
                <div className="ai-row">
                  <label>联网接口</label>
                  <div className="ai-row-control">
                    <div className="ai-model-line">
                      <button type="button" className="ai-btn ai-btn-soft ai-btn-sm"
                        onClick={handleTestSearch} disabled={testingSearch || !isSuperAdmin}>
                        {testingSearch ? <Loader2 size={13} className="ai-admin-spin" /> : <Plug size={13} />}
                        {testingSearch ? '测试中' : '测试搜索'}
                      </button>
                      {searchHint && <span className={`ai-inline-msg is-${searchHint.type}`}>{searchHint.text}</span>}
                    </div>
                    <span className="ai-inline-hint">
                      无需填 Key，会复用上方服务商的 Base URL 与 Key 调用 /web_search；若中转平台不支持该端点，测试会返回 404，此时改用博查或 Tavily。
                    </span>
                  </div>
                </div>
              )}
            </>
          )}

          <div className="ai-row">
            <label>图像理解</label>
            <div className="ai-row-control ai-row-inline">
              <Toggle checked={config.visionEnabled} disabled={!isSuperAdmin}
                onChange={v => update('visionEnabled', v)} />
              <span className="ai-inline-hint">把照片画面直接交给模型分析</span>
            </div>
          </div>

          {config.visionEnabled && (
            <>
              <div className="ai-row">
                <label>视觉模型</label>
                <div className="ai-row-control">
                  <ComboBox value={config.visionModel} options={modelOptions} disabled={!isSuperAdmin}
                    onChange={v => update('visionModel', v)} placeholder="留空则沿用主模型" />
                  <span className="ai-inline-hint">只用于带照片的提问，不影响普通问答</span>
                </div>
              </div>

              <p className="ai-inline-hint ai-vision-hint">
                模型需要支持图片输入，例如 qwen-vl-plus / glm-4v-flash / gpt-4o / moonshot-v1-vision。
                主模型（如 deepseek-chat）不支持视觉时，请在这里单独填一个视觉模型；留空且主模型也不支持图片，带照片的提问会直接报错。
              </p>
            </>
          )}

          <p className="ai-card-foot">联网搜索需要单独申请搜索服务；图像理解会先把照片压缩到 1280px 再上传，不消耗原图带宽。</p>
        </section>
      </div>

      <section className="ai-card">
        <div className="ai-card-head">
          <div className="ai-card-title"><MessageSquare size={15} /> 对话设定</div>
        </div>

        <div className="ai-field">
          <label>欢迎语</label>
          <textarea className="ai-textarea" rows={2} value={config.welcome} disabled={!isSuperAdmin}
            onChange={e => update('welcome', e.target.value)} />
        </div>

        <div className="ai-field">
          <label>补充系统提示词 <span className="ai-label-hint">追加在内置规则之后</span></label>
          <textarea className="ai-textarea" rows={3} value={config.systemPromptExtra} disabled={!isSuperAdmin}
            onChange={e => update('systemPromptExtra', e.target.value)}
            placeholder="例如：请优先推荐站内精选作品；回答时附带拍摄建议。" />
        </div>
      </section>

      {isSuperAdmin && (
        <div className="ai-actions">
          <button type="button" className="ai-btn ai-btn-primary" onClick={handleSave} disabled={saving}>
            {saving ? <Loader2 size={16} className="ai-admin-spin" /> : <Save size={16} />}
            {saving ? '保存中…' : '保存配置'}
          </button>
          <button type="button" className="ai-btn ai-btn-ghost" onClick={handleTest} disabled={testing}>
            {testing ? <Loader2 size={16} className="ai-admin-spin" /> : <Plug size={16} />} 测试连接
          </button>
          <button type="button" className="ai-btn ai-btn-ghost"
            onClick={() => {
              setConfig({
                ...DEFAULTS,
                apiKeyMask: config.apiKeyMask,
                hasApiKey: config.hasApiKey,
                searchApiKeyMask: config.searchApiKeyMask,
                hasSearchApiKey: config.hasSearchApiKey
              })
              setApiKeyInput('')
              setSearchKeyInput('')
            }}>
            <RotateCcw size={16} /> 恢复默认
          </button>
        </div>
      )}
    </div>
  )
}

export default AiSettings
