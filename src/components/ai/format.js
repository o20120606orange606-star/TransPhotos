// 排队文案：把后端返回的队列信息转成给用户看的提示
export const formatEta = (ms) => {
  const sec = Math.max(0, Math.round((Number(ms) || 0) / 1000))
  if (sec < 60) return `${sec} 秒`
  const m = Math.floor(sec / 60)
  const s = sec % 60
  return s ? `${m} 分 ${s} 秒` : `${m} 分钟`
}

export const queueText = (q) => {
  if (!q || q.position <= 0) return ''
  if (q.ahead <= 0) return '排队中，马上轮到你…'
  return `排队中，前面还有 ${q.ahead} 人，预计等待 ${formatEta(q.etaMs)}`
}
