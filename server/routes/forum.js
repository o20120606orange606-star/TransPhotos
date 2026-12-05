import express from 'express'

/**
 * 论坛系统路由（重构版）
 * 由 index.js 注入共享数据与工具函数，避免论坛代码继续膨胀主文件。
 */
export function createForumRouter(ctx) {
  const {
    getPosts,
    setPosts,
    getComments,
    setComments,
    getUsers,
    getCategories,
    saveData,
    authMiddleware,
    adminMiddleware,
    requirePermission,
    hasPermission,
    uploadForum,
    createNotification,
    fuzzyMatch,
    verifyToken
  } = ctx

  const router = express.Router()

  const CATEGORY_ICON_EMOJI = {
    car: '🚗', train: '🚄', plane: '✈️', ship: '🚢', bike: '🏍️',
    truck: '🚛', bus: '🚌', sun: '🌅', moon: '🌙', tag: '🏷️'
  }

  const POSTS_FILE = 'forum_posts.json'
  const COMMENTS_FILE = 'forum_comments.json'

  // ---------- 基础工具 ----------

  function plainText(html) {
    return String(html || '')
      .replace(/<br\s*\/?>/gi, ' ')
      .replace(/<\/(p|div|h[1-6]|li|blockquote|tr|section)>/gi, ' ')
      .replace(/<[^>]*>/g, '')
      .replace(/&nbsp;/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
  }

  function makeExcerpt(html, maxLen = 140) {
    const text = plainText(html)
    return text.length > maxLen ? text.slice(0, maxLen) + '…' : text
  }

  function displayName(user) {
    return user ? (user.nickname || user.name || user.username || '用户') : '未知用户'
  }

  function optionalUserId(req) {
    const token = req.headers.authorization?.replace('Bearer ', '')
    if (!token) return null
    try {
      const decoded = verifyToken(token)
      return decoded?.id ?? null
    } catch {
      return null
    }
  }

  function normalizeTags(input) {
    let raw = input
    if (typeof raw === 'string') {
      try {
        const parsed = JSON.parse(raw)
        raw = Array.isArray(parsed) ? parsed : raw.split(/[,，\s]+/)
      } catch {
        raw = raw.split(/[,，\s]+/)
      }
    }
    if (!Array.isArray(raw)) return []
    const seen = new Set()
    const tags = []
    raw.forEach(t => {
      const tag = String(t || '').replace(/^#+/, '').trim().slice(0, 16)
      if (tag && !seen.has(tag.toLowerCase())) {
        seen.add(tag.toLowerCase())
        tags.push(tag)
      }
    })
    return tags.slice(0, 5)
  }

  function ensurePostShape(post) {
    if (!Array.isArray(post.tags)) post.tags = []
    if (!Array.isArray(post.liked_by)) {
      // 兼容旧数据：仅保存了 likes 数字，没有点赞用户列表
      post.legacy_likes = post.likes || 0
      post.liked_by = []
    }
    if (!Array.isArray(post.bookmarked_by)) post.bookmarked_by = []
    if (!Array.isArray(post.attachments)) post.attachments = []
    if (post.is_pinned === undefined) post.is_pinned = false
    if (post.is_essence === undefined) post.is_essence = false
    if (post.is_locked === undefined) post.is_locked = false
  }

  function getPostComments(postId, currentUserId = null) {
    return getComments()
      .filter(c => c.post_id === postId && c.status !== 'rejected' && c.status !== 'pending')
      .sort((a, b) => new Date(a.created_at) - new Date(b.created_at))
      .map((c, index) => enrichComment(c, index + 1, currentUserId))
  }

  function enrichComment(comment, floor, currentUserId = null) {
    const users = getUsers()
    const author = users.find(u => u.id === comment.user_id)
    const parent = comment.parent_id ? getComments().find(c => c.id === comment.parent_id) : null
    const parentAuthor = parent ? users.find(u => u.id === parent.user_id) : null
    const likedBy = Array.isArray(comment.liked_by) ? comment.liked_by : []
    return {
      ...comment,
      floor,
      author_name: displayName(author),
      author_avatar: author?.avatar,
      author_title: author?.title,
      author_role: author?.role,
      reply_to_name: parentAuthor ? displayName(parentAuthor) : '',
      likes: likedBy.length + (comment.legacy_likes || 0),
      is_liked: currentUserId ? likedBy.includes(currentUserId) : false
    }
  }

  function enrichPost(post, currentUserId = null) {
    ensurePostShape(post)
    const users = getUsers()
    const categories = getCategories()
    const author = users.find(u => u.id === post.user_id)
    const cat = categories.find(c => c.id === post.category_id)
    const postComments = getComments().filter(c => c.post_id === post.id && (c.status === 'approved' || !c.status))
    const likedBy = post.liked_by
    const bookmarkedBy = post.bookmarked_by
    const lastComment = postComments.length
      ? postComments.slice().sort((a, b) => new Date(b.created_at) - new Date(a.created_at))[0]
      : null
    const lastReplyUser = lastComment ? users.find(u => u.id === lastComment.user_id) : null
    return {
      ...post,
      author_name: displayName(author),
      author_avatar: author?.avatar,
      author_title: author?.title,
      author_role: author?.role,
      category_name: cat?.name || '其他',
      category_icon: cat?.icon || 'tag',
      category_emoji: CATEGORY_ICON_EMOJI[cat?.icon] || '📝',
      category_color: cat?.color || '#f97316',
      comment_count: postComments.length,
      cover: post.attachments?.[0]?.url || '',
      excerpt: makeExcerpt(post.content),
      likes: likedBy.length + (post.legacy_likes || 0),
      is_liked: currentUserId ? likedBy.includes(currentUserId) : false,
      is_bookmarked: currentUserId ? bookmarkedBy.includes(currentUserId) : false,
      bookmark_count: bookmarkedBy.length,
      last_reply_at: lastComment?.created_at || post.created_at,
      last_reply_name: lastReplyUser ? displayName(lastReplyUser) : ''
    }
  }

  function buildCategoryList() {
    const posts = getPosts().filter(p => p.status === 'approved')
    return getCategories()
      .filter(c => !c.parent_id)
      .sort((a, b) => (a.sort_order || a.id) - (b.sort_order || b.id))
      .map(c => ({
        id: c.id,
        key: String(c.id),
        name: c.name,
        icon: c.icon,
        emoji: CATEGORY_ICON_EMOJI[c.icon] || '📝',
        color: c.color || '#f97316',
        description: c.description || '',
        post_count: posts.filter(p => p.category_id === c.id).length
      }))
  }

  function notifyMentions(content, sender, post, extraUserIds = []) {
    const users = getUsers()
    const names = new Set()
    const regex = /@([\p{L}\p{N}_-]{1,20})/gu
    let m
    while ((m = regex.exec(plainText(content))) !== null) names.add(m[1].toLowerCase())
    if (names.size === 0) return
    const notified = new Set(extraUserIds)
    users.forEach(u => {
      const candidates = [u.nickname, u.name, u.username].filter(Boolean).map(s => String(s).toLowerCase())
      if (candidates.some(n => names.has(n)) && u.id !== sender.id && !notified.has(u.id)) {
        notified.add(u.id)
        createNotification(u.id, 'forum_mention', sender.id, `${displayName(sender)} 在帖子「${post.title}」中提到了你`, post.id)
      }
    })
  }

  // ---------- 公共接口 ----------

  // 分类（含帖子数）
  router.get('/forum/categories', (req, res) => {
    res.json({ success: true, categories: buildCategoryList() })
  })

  // 论坛概览统计
  router.get('/forum/stats', (req, res) => {
    const posts = getPosts().filter(p => p.status === 'approved')
    const comments = getComments().filter(c => c.status === 'approved' || !c.status)
    const today = new Date()
    today.setHours(0, 0, 0, 0)
    const weekAgo = Date.now() - 7 * 24 * 3600 * 1000
    const todayPosts = posts.filter(p => new Date(p.created_at) >= today).length
    const weekPosts = posts.filter(p => new Date(p.created_at).getTime() >= weekAgo).length
    res.json({
      success: true,
      stats: {
        posts: posts.length,
        comments: comments.length,
        members: getUsers().length,
        today_posts: todayPosts,
        week_posts: weekPosts
      }
    })
  })

  // 热门标签
  router.get('/forum/tags', (req, res) => {
    const limit = Math.min(parseInt(req.query.limit) || 14, 30)
    const counter = new Map()
    getPosts().filter(p => p.status === 'approved').forEach(p => {
      (Array.isArray(p.tags) ? p.tags : []).forEach(tag => {
        const key = String(tag).trim()
        if (!key) return
        counter.set(key, (counter.get(key) || 0) + 1)
      })
    })
    const tags = Array.from(counter.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, limit)
    res.json({ success: true, tags })
  })

  // 活跃创作者
  router.get('/forum/active-authors', (req, res) => {
    const days = parseInt(req.query.days) || 30
    const since = Date.now() - days * 24 * 3600 * 1000
    const counter = new Map()
    getPosts()
      .filter(p => p.status === 'approved' && new Date(p.created_at).getTime() >= since)
      .forEach(p => counter.set(p.user_id, (counter.get(p.user_id) || 0) + 1))
    const users = getUsers()
    const authors = Array.from(counter.entries())
      .map(([userId, count]) => {
        const u = users.find(x => x.id === userId)
        return {
          id: userId,
          name: displayName(u),
          avatar: u?.avatar,
          title: u?.title,
          post_count: count
        }
      })
      .sort((a, b) => b.post_count - a.post_count)
      .slice(0, 5)
    res.json({ success: true, authors })
  })

  // 帖子列表
  router.get('/forum/posts', (req, res) => {
    const { category, tag, page = 1, page_size = 15, sort = 'latest', search = '', search_field = 'all', author_id } = req.query
    const currentUserId = optionalUserId(req)
    const pageNum = Math.max(parseInt(page) || 1, 1)
    const pageSize = Math.min(Math.max(parseInt(page_size) || 15, 1), 50)

    let posts = getPosts().filter(p => p.status === 'approved')

    if (category && category !== 'all') {
      const catId = parseInt(category)
      if (!isNaN(catId)) posts = posts.filter(p => p.category_id === catId)
    }

    if (tag) {
      const t = String(tag).toLowerCase()
      posts = posts.filter(p => (Array.isArray(p.tags) ? p.tags : []).some(x => String(x).toLowerCase() === t))
    }

    if (author_id) {
      const aid = parseInt(author_id)
      if (!isNaN(aid)) posts = posts.filter(p => p.user_id === aid)
    }

    if (sort === 'essence') {
      posts = posts.filter(p => p.is_essence)
    }

    if (sort === 'unanswered') {
      const commentCount = new Map()
      getComments().forEach(c => {
        if (c.status === 'approved' || !c.status) commentCount.set(c.post_id, (commentCount.get(c.post_id) || 0) + 1)
      })
      posts = posts.filter(p => !commentCount.get(p.id))
    }

    if (search && String(search).trim()) {
      const keyword = String(search).trim()
      const users = getUsers()
      const scored = posts.map(p => {
        const author = users.find(u => u.id === p.user_id)
        const authorName = displayName(author)
        let score = 0
        if (search_field === 'title') {
          score = fuzzyMatch(p.title || '', keyword)
        } else if (search_field === 'author') {
          score = fuzzyMatch(authorName, keyword)
        } else if (search_field === 'tag') {
          score = Math.max(0, ...(Array.isArray(p.tags) ? p.tags : []).map(t => fuzzyMatch(t, keyword)))
        } else {
          score = Math.max(
            fuzzyMatch(p.title || '', keyword),
            fuzzyMatch(authorName, keyword),
            fuzzyMatch(plainText(p.content), keyword),
            Math.max(0, ...(Array.isArray(p.tags) ? p.tags : []).map(t => fuzzyMatch(t, keyword)))
          )
        }
        return { post: p, score }
      }).filter(x => x.score > 0).sort((a, b) => b.score - a.score)
      posts = scored.map(x => x.post)
    }

    if (!search) {
      const commentCounts = new Map()
      const lastCommentAt = new Map()
      getComments().forEach(c => {
        if (c.status === 'approved' || !c.status) {
          commentCounts.set(c.post_id, (commentCounts.get(c.post_id) || 0) + 1)
          const time = new Date(c.created_at).getTime()
          if (!lastCommentAt.has(c.post_id) || time > lastCommentAt.get(c.post_id)) lastCommentAt.set(c.post_id, time)
        }
      })
      posts.sort((a, b) => {
        if ((b.is_pinned ? 1 : 0) !== (a.is_pinned ? 1 : 0)) return (b.is_pinned ? 1 : 0) - (a.is_pinned ? 1 : 0)
        if (sort === 'hot') {
          const score = p => (Array.isArray(p.liked_by) ? p.liked_by.length : 0) * 3 + (commentCounts.get(p.id) || 0) * 2 + (p.views || 0) * 0.1
          const diff = score(b) - score(a)
          if (diff !== 0) return diff
        } else if (sort === 'latest') {
          // 最新：按最后回复时间排序，无回复则按发布时间
          const lastTime = p => Math.max(new Date(p.created_at).getTime(), lastCommentAt.get(p.id) || 0)
          const diff = lastTime(b) - lastTime(a)
          if (diff !== 0) return diff
        }
        if (b.is_essence !== a.is_essence) return (b.is_essence ? 1 : 0) - (a.is_essence ? 1 : 0)
        return new Date(b.created_at) - new Date(a.created_at)
      })
    }

    const total = posts.length
    const totalPages = Math.max(Math.ceil(total / pageSize), 1)
    const start = (pageNum - 1) * pageSize
    const paged = posts.slice(start, start + pageSize).map(p => enrichPost(p, currentUserId))
    res.json({
      success: true,
      posts: paged,
      total,
      page: pageNum,
      page_size: pageSize,
      total_pages: totalPages
    })
  })

  // 帖子详情（含评论）
  router.get('/forum/posts/:id', (req, res) => {
    const id = parseInt(req.params.id)
    const post = getPosts().find(p => p.id === id)
    if (!post) return res.status(404).json({ error: '帖子不存在' })

    const currentUserId = optionalUserId(req)
    if (post.status !== 'approved') {
      if (!currentUserId) return res.status(404).json({ error: '帖子不存在' })
      const user = getUsers().find(u => u.id === currentUserId)
      if (!user || (user.id !== post.user_id && !hasPermission(user, 'forum.review'))) {
        return res.status(404).json({ error: '帖子不存在' })
      }
    }

    const comments = getPostComments(id, currentUserId)
    post.views = (post.views || 0) + 1
    saveData()

    const categories = getCategories()
    const related = getPosts()
      .filter(p => p.id !== id && p.status === 'approved' && p.category_id === post.category_id)
      .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
      .slice(0, 4)
      .map(p => enrichPost(p, currentUserId))

    res.json({
      success: true,
      post: enrichPost(post, currentUserId),
      comments,
      related,
      category: categories.find(c => c.id === post.category_id) || null
    })
  })

  // 当前用户帖子（含未审核）
  router.get('/user/forum-posts', authMiddleware, (req, res) => {
    const posts = getPosts()
      .filter(p => p.user_id === req.user.id)
      .map(p => enrichPost(p, req.user.id))
      .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
    res.json({ success: true, posts })
  })

  // 当前用户的帖子（新路径）
  router.get('/forum/my/posts', authMiddleware, (req, res) => {
    const posts = getPosts()
      .filter(p => p.user_id === req.user.id)
      .map(p => enrichPost(p, req.user.id))
      .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
    res.json({ success: true, posts })
  })

  // 我的收藏
  router.get('/forum/my/bookmarks', authMiddleware, (req, res) => {
    const posts = getPosts()
      .filter(p => p.status === 'approved' && (p.bookmarked_by || []).includes(req.user.id))
      .map(p => enrichPost(p, req.user.id))
      .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
    res.json({ success: true, posts })
  })

  // 指定用户的帖子（公开）
  router.get('/users/:id/forum-posts', (req, res) => {
    const targetId = parseInt(req.params.id)
    if (!getUsers().find(u => u.id === targetId)) return res.status(404).json({ error: '用户不存在' })
    const posts = getPosts()
      .filter(p => p.user_id === targetId && p.status === 'approved')
      .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
    res.json({ success: true, posts: posts.map(p => enrichPost(p)), total: posts.length })
  })

  // ---------- 登录用户操作 ----------

  // 图片上传
  router.post('/forum/upload', authMiddleware, uploadForum.single('image'), (req, res) => {
    if (!req.file) return res.status(400).json({ error: '请选择图片' })
    res.json({ success: true, url: `/uploads/forum/${req.file.filename}`, filename: req.file.filename })
  })

  // 发布帖子
  router.post('/forum/posts', authMiddleware, requirePermission('forum.post'), uploadForum.array('attachments', 6), (req, res) => {
    const { category_id, category, title, content } = req.body
    const catId = parseInt(category_id || category)
    if (!catId || !title || !content) return res.status(400).json({ error: '请填写分类、标题和内容' })
    if (!getCategories().find(c => c.id === catId && !c.parent_id)) return res.status(400).json({ error: '无效的分类' })
    if (!plainText(content)) return res.status(400).json({ error: '请输入帖子内容' })
    if (String(title).trim().length > 100) return res.status(400).json({ error: '标题不能超过 100 个字符' })

    const attachments = (req.files || []).map(f => ({
      filename: f.filename,
      originalname: f.originalname,
      url: `/uploads/forum/${f.filename}`,
      size: f.size
    }))

    const skipModeration = hasPermission(req.user, 'forum.skip_moderation') || req.user.role === 'admin' || req.user.role === 'superadmin'
    const now = new Date().toISOString()
    const post = {
      id: Date.now(),
      category_id: catId,
      title: String(title).trim(),
      content,
      tags: normalizeTags(req.body.tags),
      user_id: req.user.id,
      status: skipModeration ? 'approved' : 'pending',
      views: 0,
      likes: 0,
      liked_by: [],
      bookmarked_by: [],
      is_pinned: false,
      is_essence: false,
      is_locked: false,
      attachments,
      created_at: now,
      updated_at: now,
      last_reply_at: now
    }
    getPosts().push(post)
    saveData()
    res.json({
      success: true,
      post: enrichPost(post, req.user.id),
      message: skipModeration ? '发布成功' : '帖子已提交，等待审核'
    })
  })

  // 编辑帖子
  router.put('/forum/posts/:id', authMiddleware, uploadForum.array('attachments', 6), (req, res) => {
    const id = parseInt(req.params.id)
    const post = getPosts().find(p => p.id === id)
    if (!post) return res.status(404).json({ error: '帖子不存在' })
    const isOwner = post.user_id === req.user.id
    const canEditAll = hasPermission(req.user, 'forum.delete_all')
    if (!isOwner && !canEditAll) return res.status(403).json({ error: '无权编辑此帖子' })
    if (!isOwner && post.status === 'approved') return res.status(403).json({ error: '已审核通过的帖子只能由作者编辑' })

    const { category_id, title, content } = req.body
    if (category_id) {
      const catId = parseInt(category_id)
      if (getCategories().find(c => c.id === catId && !c.parent_id)) post.category_id = catId
    }
    if (title && String(title).trim()) post.title = String(title).trim().slice(0, 100)
    if (content && plainText(content)) post.content = content
    if (req.body.tags !== undefined) post.tags = normalizeTags(req.body.tags)

    if (req.files && req.files.length > 0) {
      ensurePostShape(post)
      req.files.forEach(f => {
        post.attachments.push({
          filename: f.filename,
          originalname: f.originalname,
          url: `/uploads/forum/${f.filename}`,
          size: f.size
        })
      })
    }

    const skipModeration = hasPermission(req.user, 'forum.skip_moderation') || req.user.role === 'admin' || req.user.role === 'superadmin'
    if (!skipModeration && isOwner) post.status = 'pending'
    post.updated_at = new Date().toISOString()
    saveData()
    res.json({
      success: true,
      post: enrichPost(post, req.user.id),
      message: skipModeration || !isOwner ? '已更新' : '修改已提交，等待重新审核'
    })
  })

  // 点赞帖子
  router.post('/forum/posts/:id/like', authMiddleware, (req, res) => {
    const id = parseInt(req.params.id)
    const post = getPosts().find(p => p.id === id)
    if (!post) return res.status(404).json({ error: '帖子不存在' })
    if (post.status !== 'approved') return res.status(400).json({ error: '帖子未通过审核' })
    if (post.user_id === req.user.id) return res.status(400).json({ error: '不能给自己的帖子点赞' })

    ensurePostShape(post)
    const idx = post.liked_by.indexOf(req.user.id)
    if (idx >= 0) {
      post.liked_by.splice(idx, 1)
    } else {
      post.liked_by.push(req.user.id)
      const liker = getUsers().find(u => u.id === req.user.id)
      createNotification(post.user_id, 'like_post', req.user.id, `${displayName(liker)} 赞了你的帖子「${post.title}」`, post.id)
    }
    saveData()
    res.json({ success: true, likes: post.liked_by.length + (post.legacy_likes || 0), is_liked: idx < 0 })
  })

  // 收藏帖子
  router.post('/forum/posts/:id/bookmark', authMiddleware, (req, res) => {
    const id = parseInt(req.params.id)
    const post = getPosts().find(p => p.id === id)
    if (!post) return res.status(404).json({ error: '帖子不存在' })
    if (post.status !== 'approved') return res.status(400).json({ error: '帖子未通过审核' })
    ensurePostShape(post)
    const idx = post.bookmarked_by.indexOf(req.user.id)
    if (idx >= 0) {
      post.bookmarked_by.splice(idx, 1)
    } else {
      post.bookmarked_by.push(req.user.id)
    }
    saveData()
    res.json({
      success: true,
      is_bookmarked: idx < 0,
      bookmark_count: post.bookmarked_by.length,
      message: idx < 0 ? '已收藏' : '已取消收藏'
    })
  })

  function addComment(req, res) {
    const id = parseInt(req.params.id)
    const post = getPosts().find(p => p.id === id)
    if (!post) return res.status(404).json({ error: '帖子不存在' })
    if (post.status !== 'approved') return res.status(400).json({ error: '帖子未通过审核' })
    if (post.is_locked) return res.status(403).json({ error: '帖子已被锁定，无法回复' })
    const { content, parent_id } = req.body
    if (!content || !plainText(content)) return res.status(400).json({ error: '请输入评论内容' })

    let parent = null
    if (parent_id) {
      parent = getComments().find(c => c.id === parseInt(parent_id) && c.post_id === id)
      if (!parent) return res.status(400).json({ error: '回复的评论不存在' })
    }

    const images = (req.files || []).map(f => ({
      filename: f.filename,
      url: `/uploads/forum/${f.filename}`
    }))

    const comment = {
      id: Date.now() + Math.floor(Math.random() * 1000),
      post_id: id,
      user_id: req.user.id,
      content: String(content).trim(),
      images,
      parent_id: parent ? parent.id : null,
      liked_by: [],
      status: 'approved',
      created_at: new Date().toISOString()
    }
    getComments().push(comment)
    post.updated_at = new Date().toISOString()
    post.last_reply_at = comment.created_at
    saveData()

    const commenter = getUsers().find(u => u.id === req.user.id)
    const plain = plainText(content)
    const snippet = plain.length > 30 ? plain.slice(0, 30) + '...' : plain
    if (post.user_id !== req.user.id) {
      createNotification(post.user_id, 'comment_post', req.user.id, `${displayName(commenter)} 评论了你的帖子「${post.title}」: "${snippet}"`, post.id)
    }
    if (parent && parent.user_id !== req.user.id && parent.user_id !== post.user_id) {
      createNotification(parent.user_id, 'reply_comment', req.user.id, `${displayName(commenter)} 回复了你的评论: "${snippet}"`, post.id)
    }
    notifyMentions(content, req.user, post, [post.user_id, parent?.user_id].filter(Boolean))

    const floor = getComments().filter(c => c.post_id === id && (c.status === 'approved' || !c.status)).length
    res.json({ success: true, comment: enrichComment(comment, floor, req.user.id) })
  }

  router.post('/forum/posts/:id/comments', authMiddleware, requirePermission('forum.comment'), uploadForum.array('images', 3), addComment)

  // 点赞评论
  router.post('/forum/comments/:id/like', authMiddleware, (req, res) => {
    const id = parseInt(req.params.id)
    const comment = getComments().find(c => c.id === id)
    if (!comment) return res.status(404).json({ error: '评论不存在' })
    if (comment.user_id === req.user.id) return res.status(400).json({ error: '不能给自己的评论点赞' })
    if (!Array.isArray(comment.liked_by)) {
      if (comment.legacy_likes === undefined) comment.legacy_likes = comment.likes || 0
      comment.liked_by = []
    }
    const idx = comment.liked_by.indexOf(req.user.id)
    if (idx >= 0) {
      comment.liked_by.splice(idx, 1)
    } else {
      comment.liked_by.push(req.user.id)
      const liker = getUsers().find(u => u.id === req.user.id)
      const plain = plainText(comment.content)
      createNotification(comment.user_id, 'like_comment', req.user.id, `${displayName(liker)} 赞了你的评论: "${plain.length > 20 ? plain.slice(0, 20) + '...' : plain}"`, comment.post_id)
    }
    saveData()
    res.json({ success: true, likes: comment.liked_by.length + (comment.legacy_likes || 0), is_liked: idx < 0 })
  })

  // 删除帖子
  router.delete('/forum/posts/:id', authMiddleware, (req, res) => {
    const id = parseInt(req.params.id)
    const post = getPosts().find(p => p.id === id)
    if (!post) return res.status(404).json({ error: '帖子不存在' })
    const isOwner = post.user_id === req.user.id
    const canDeleteAll = hasPermission(req.user, 'forum.delete_all')
    if (!isOwner && !canDeleteAll) return res.status(403).json({ error: '无权删除此帖子' })

    setComments(getComments().filter(c => c.post_id !== id))
    setPosts(getPosts().filter(p => p.id !== id))
    saveData()
    res.json({ success: true, message: '帖子已删除' })
  })

  // 删除评论（楼中楼一并删除）
  router.delete('/forum/comments/:id', authMiddleware, (req, res) => {
    const id = parseInt(req.params.id)
    const comment = getComments().find(c => c.id === id)
    if (!comment) return res.status(404).json({ error: '评论不存在' })
    const isOwner = comment.user_id === req.user.id
    const canDeleteAll = hasPermission(req.user, 'forum.delete_all')
    if (!isOwner && !canDeleteAll) return res.status(403).json({ error: '无权删除此评论' })

    const removeIds = new Set([id])
    // 收集子回复（最多两层，循环处理）
    let changed = true
    while (changed) {
      changed = false
      getComments().forEach(c => {
        if (c.parent_id && removeIds.has(c.parent_id) && !removeIds.has(c.id)) {
          removeIds.add(c.id)
          changed = true
        }
      })
    }
    setComments(getComments().filter(c => !removeIds.has(c.id)))
    saveData()
    res.json({ success: true, message: '评论已删除' })
  })

  // ---------- 管理端 ----------

  function canViewForum(user) {
    return hasPermission(user, 'forum.review') || hasPermission(user, 'forum.delete_all') ||
      hasPermission(user, 'forum.pin') || hasPermission(user, 'forum.manage_categories')
  }

  router.get('/admin/forum/pending', authMiddleware, adminMiddleware, (req, res) => {
    if (!canViewForum(req.user)) return res.status(403).json({ error: '无权限查看论坛帖子' })
    const pending = getPosts().filter(p => p.status === 'pending').sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
    res.json({ success: true, posts: pending.map(p => enrichPost(p, req.user.id)), total: pending.length })
  })

  router.post('/admin/forum/posts/:id/review', authMiddleware, requirePermission('forum.review'), (req, res) => {
    const id = parseInt(req.params.id)
    const { action, reason } = req.body
    const post = getPosts().find(p => p.id === id)
    if (!post) return res.status(404).json({ error: '帖子不存在' })
    if (action === 'approve') {
      post.status = 'approved'
    } else if (action === 'reject') {
      post.status = 'rejected'
      post.reject_reason = reason || ''
    } else {
      return res.status(400).json({ error: '无效操作' })
    }
    post.reviewed_by = req.user.id
    post.reviewed_at = new Date().toISOString()
    saveData()
    res.json({ success: true, message: action === 'approve' ? '已通过审核' : '已拒绝' })
  })

  router.get('/admin/forum/posts', authMiddleware, adminMiddleware, (req, res) => {
    if (!canViewForum(req.user)) return res.status(403).json({ error: '无权限查看论坛帖子' })
    const { status = 'all', category, page = 1, page_size = 20 } = req.query
    let posts = [...getPosts()]
    if (status !== 'all') posts = posts.filter(p => p.status === status)
    if (category && category !== 'all') {
      const catId = parseInt(category)
      if (!isNaN(catId)) posts = posts.filter(p => p.category_id === catId)
    }
    posts.sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
    const total = posts.length
    const pageNum = Math.max(parseInt(page) || 1, 1)
    const pageSize = Math.max(parseInt(page_size) || 20, 1)
    const start = (pageNum - 1) * pageSize
    res.json({
      success: true,
      posts: posts.slice(start, start + pageSize).map(p => enrichPost(p, req.user.id)),
      total,
      page: pageNum,
      page_size: pageSize,
      total_pages: Math.ceil(total / pageSize)
    })
  })

  router.post('/admin/forum/posts/:id/pin', authMiddleware, requirePermission('forum.pin'), (req, res) => {
    const id = parseInt(req.params.id)
    const { is_pinned, is_essence, is_locked } = req.body
    const post = getPosts().find(p => p.id === id)
    if (!post) return res.status(404).json({ error: '帖子不存在' })
    if (is_pinned !== undefined) post.is_pinned = !!is_pinned
    if (is_essence !== undefined) post.is_essence = !!is_essence
    if (is_locked !== undefined) post.is_locked = !!is_locked
    saveData()
    res.json({ success: true, post: enrichPost(post, req.user.id) })
  })

  router.post('/admin/forum/batch/review', authMiddleware, requirePermission('forum.review'), (req, res) => {
    const { ids, action, reason } = req.body
    if (!Array.isArray(ids) || ids.length === 0) return res.status(400).json({ error: '请选择要操作的帖子' })
    let count = 0
    ids.forEach(id => {
      const post = getPosts().find(p => p.id === parseInt(id))
      if (!post) return
      if (action === 'approve') post.status = 'approved'
      else if (action === 'reject') {
        post.status = 'rejected'
        post.reject_reason = reason || ''
      } else return
      post.reviewed_by = req.user.id
      post.reviewed_at = new Date().toISOString()
      count++
    })
    saveData()
    res.json({ success: true, message: `已${action === 'approve' ? '通过' : '拒绝'} ${count} 个帖子`, count })
  })

  router.post('/admin/forum/batch/delete', authMiddleware, requirePermission('forum.delete_all'), (req, res) => {
    const { ids } = req.body
    if (!Array.isArray(ids) || ids.length === 0) return res.status(400).json({ error: '请选择要删除的帖子' })
    const idSet = new Set(ids.map(x => parseInt(x)))
    const count = getPosts().filter(p => idSet.has(p.id)).length
    setPosts(getPosts().filter(p => !idSet.has(p.id)))
    setComments(getComments().filter(c => !idSet.has(c.post_id)))
    saveData()
    res.json({ success: true, message: `已删除 ${count} 个帖子`, count })
  })

  router.post('/admin/forum/batch/pin', authMiddleware, requirePermission('forum.pin'), (req, res) => {
    const { ids, is_pinned, is_essence, is_locked } = req.body
    if (!Array.isArray(ids) || ids.length === 0) return res.status(400).json({ error: '请选择要操作的帖子' })
    const idSet = new Set(ids.map(x => parseInt(x)))
    let count = 0
    getPosts().forEach(post => {
      if (!idSet.has(post.id)) return
      if (is_pinned !== undefined) post.is_pinned = !!is_pinned
      if (is_essence !== undefined) post.is_essence = !!is_essence
      if (is_locked !== undefined) post.is_locked = !!is_locked
      count++
    })
    saveData()
    res.json({ success: true, message: `已操作 ${count} 个帖子`, count })
  })

  return router
}
