const fs = require('fs');
const path = require('path');
const filePath = path.join(__dirname, 'index.js');
let content = fs.readFileSync(filePath, 'utf8');

// ========== 修改 1: 用户删除 => 软删除 ==========
const userDeleteOld = "app.delete('/api/photos/:id', authMiddleware, (req, res) => {\n  const photo = photos.find(p => p.id === parseFloat(req.params.id))\n  if (!photo) return res.status(404).json({ error: '照片不存在' })\n  if (photo.user_id !== req.user.id && req.user.role !== 'superadmin') return res.status(403).json({ error: '无权限' })\n  photos = photos.filter(p => p.id !== parseFloat(req.params.id))\n  saveData()\n  res.json({ success: true })\n})";
const userDeleteNew = "app.delete('/api/photos/:id', authMiddleware, (req, res) => {\n  const photo = photos.find(p => p.id === parseFloat(req.params.id))\n  if (!photo) return res.status(404).json({ error: '照片不存在' })\n  if (photo.user_id !== req.user.id && req.user.role !== 'superadmin') return res.status(403).json({ error: '无权限' })\n  photo.status = 'deleted'\n  photo.deleted_at = new Date().toISOString()\n  photo.deleted_by = req.user.id\n  saveData()\n  res.json({ success: true, message: '照片已移至回收站,7 天内可恢复' })\n})";
if (content.includes(userDeleteOld)) {
  content = content.replace(userDeleteOld, userDeleteNew);
  console.log('[修改 1] 用户删除改为软删除: 成功');
} else {
  console.log('[修改 1] 未找到原代码，跳过');
}

// ========== 修改 2a: 第一处管理员删除 (line ~1090) ==========
const adminDelete1Old = "app.delete('/api/admin/photos/:id', authMiddleware, adminMiddleware, (req, res) => {\n  photos = photos.filter(p => p.id !== parseFloat(req.params.id)); saveData(); res.json({ success: true })\n})";
const adminDelete1New = "app.delete('/api/admin/photos/:id', authMiddleware, adminMiddleware, (req, res) => {\n  const photo = photos.find(p => p.id === parseFloat(req.params.id))\n  if (!photo) return res.status(404).json({ error: '照片不存在' })\n  photo.status = 'deleted'\n  photo.deleted_at = new Date().toISOString()\n  photo.deleted_by = req.user.id\n  saveData()\n  res.json({ success: true, message: '照片已移至回收站,7 天内可恢复' })\n})";
if (content.includes(adminDelete1Old)) {
  content = content.replace(adminDelete1Old, adminDelete1New);
  console.log('[修改 2a] 第一处管理员删除改为软删除: 成功');
} else {
  console.log('[修改 2a] 未找到原代码，跳过');
}

// ========== 修改 2b: 第二处管理员删除 (line ~1667) ==========
const adminDelete2Old = "app.delete('/api/admin/photos/:id', authMiddleware, adminMiddleware, (req, res) => {\n  const id = parseFloat(req.params.id)\n  const photo = photos.find(p => p.id === id)\n  if (!photo) return res.status(404).json({ error: '照片不存在' })\n  photos = photos.filter(p => p.id !== id)\n  // 同时删除相关评论\n  comments = comments.filter(c => c.photo_id !== id)\n  saveData()\n  res.json({ success: true })\n})";
const adminDelete2New = "app.delete('/api/admin/photos/:id', authMiddleware, adminMiddleware, (req, res) => {\n  const id = parseFloat(req.params.id)\n  const photo = photos.find(p => p.id === id)\n  if (!photo) return res.status(404).json({ error: '照片不存在' })\n  photo.status = 'deleted'\n  photo.deleted_at = new Date().toISOString()\n  photo.deleted_by = req.user.id\n  saveData()\n  res.json({ success: true, message: '照片已移至回收站,7 天内可恢复' })\n})";
if (content.includes(adminDelete2Old)) {
  content = content.replace(adminDelete2Old, adminDelete2New);
  console.log('[修改 2b] 第二处管理员删除改为软删除: 成功');
} else {
  console.log('[修改 2b] 未找到原代码，跳过');
}

// ========== 修改 3: 在第一处管理员删除后面 插入回收站 API ==========
const recycleBinApi = "\n\n// 清理超过 7 天的照片(辅助函数)\nfunction purgeExpiredPhotos() {\n  const sevenDaysAgo = Date.now() - 7 * 24 * 60 * 60 * 1000\n  const beforeCount = photos.length\n  photos = photos.filter(p => {\n    if (p.status === 'deleted' && p.deleted_at && new Date(p.deleted_at).getTime() < sevenDaysAgo) {\n      if (p.image_path) {\n        try {\n          const absPath = path.join(__dirname, '..', p.image_path)\n          if (fs.existsSync(absPath)) fs.unlinkSync(absPath)\n        } catch (e) {}\n      }\n      return false\n    }\n    return true\n  })\n  const purged = beforeCount - photos.length\n  if (purged > 0) saveData()\n  return purged\n}\n\n// 获取回收站\napp.get('/api/admin/recycle-bin', authMiddleware, adminMiddleware, (req, res) => {\n  const purged = purgeExpiredPhotos()\n  const deletedPhotos = photos.filter(p => p.status === 'deleted')\n  const result = deletedPhotos.map(p => {\n    const deletedAt = p.deleted_at ? new Date(p.deleted_at) : new Date()\n    const expireAt = new Date(deletedAt.getTime() + 7 * 24 * 60 * 60 * 1000)\n    const remainingHours = Math.max(0, Math.floor((expireAt.getTime() - Date.now()) / (1000 * 60 * 60)))\n    return {\n      id: p.id,\n      title: p.title || '(无标题)',\n      image_path: p.image_path || p.thumb_url || '',\n      user_id: p.user_id,\n      author_name: users.find(u => u.id === p.user_id)?.username || '未知',\n      deleted_at: p.deleted_at,\n      expires_at: expireAt.toISOString(),\n      remaining_hours: remainingHours\n    }\n  })\n  res.json({ success: true, recycle_bin: result, recently_purged: purged })\n})\n\n// 恢复照片\napp.post('/api/admin/photos/:id/restore', authMiddleware, adminMiddleware, (req, res) => {\n  const photo = photos.find(p => p.id === parseFloat(req.params.id))\n  if (!photo) return res.status(404).json({ error: '照片不存在' })\n  if (photo.status !== 'deleted') return res.status(400).json({ error: '该照片不在回收站中' })\n  photo.status = 'approved'\n  photo.restored_at = new Date().toISOString()\n  delete photo.deleted_at\n  delete photo.deleted_by\n  saveData()\n  res.json({ success: true, message: '照片已恢复' })\n})\n\n// 永久删除(立即删除,不可恢复)\napp.delete('/api/admin/photos/:id/permanent', authMiddleware, adminMiddleware, (req, res) => {\n  const photo = photos.find(p => p.id === parseFloat(req.params.id))\n  if (!photo) return res.status(404).json({ error: '照片不存在' })\n  if (photo.image_path) {\n    try {\n      const absPath = path.join(__dirname, '..', photo.image_path)\n      if (fs.existsSync(absPath)) fs.unlinkSync(absPath)\n    } catch (e) {}\n  }\n  photos = photos.filter(p => p.id !== parseFloat(req.params.id))\n  saveData()\n  res.json({ success: true, message: '照片已永久删除' })\n})\n\n// 清空回收站(永久删除所有)\napp.delete('/api/admin/recycle-bin/empty', authMiddleware, superAdminMiddleware, (req, res) => {\n  let removed = 0\n  photos = photos.filter(p => {\n    if (p.status === 'deleted') {\n      if (p.image_path) {\n        try {\n          const absPath = path.join(__dirname, '..', p.image_path)\n          if (fs.existsSync(absPath)) fs.unlinkSync(absPath)\n        } catch (e) {}\n      }\n      removed++\n      return false\n    }\n    return true\n  })\n  saveData()\n  res.json({ success: true, removed_count: removed })\n})\n";

if (content.includes(adminDelete1New) && !content.includes("'/api/admin/recycle-bin'")) {
  content = content.replace(adminDelete1New, adminDelete1New + recycleBinApi);
  console.log('[修改 3] 回收站 API 插入成功');
} else {
  console.log('[修改 3] 未找到插入标记或已存在，跳过');
}

// ========== 修改 4a: GET /api/photos 过滤 deleted ==========
const listOld = "  let approved = photos.filter(p => p.status === 'approved')";
const listNew = "  let approved = photos.filter(p => p.status === 'approved' && p.status !== 'deleted')";
if (content.includes(listOld) && !content.includes(listNew)) {
  content = content.replace(listOld, listNew);
  console.log('[修改 4a] GET /api/photos 过滤 deleted: 成功');
} else {
  console.log('[修改 4a] 跳过');
}

// ========== 修改 4b: GET /api/photos/:id 过滤 deleted ==========
const detailOld = "app.get('/api/photos/:id', optionalAuthMiddleware, (req, res) => {\n  const photo = photos.find(p => p.id === parseFloat(req.params.id))\n  if (!photo) return res.status(404).json({ error: '照片不存在' })";
const detailNew = "app.get('/api/photos/:id', optionalAuthMiddleware, (req, res) => {\n  const photo = photos.find(p => p.id === parseFloat(req.params.id))\n  if (!photo || photo.status === 'deleted') return res.status(404).json({ error: '照片不存在' })";
if (content.includes(detailOld)) {
  content = content.replace(detailOld, detailNew);
  console.log('[修改 4b] GET /api/photos/:id 过滤 deleted: 成功');
} else {
  console.log('[修改 4b] 未找到原代码，跳过');
}

fs.writeFileSync(filePath, content, 'utf8');
console.log('\n所有修改已写入 index.js');
