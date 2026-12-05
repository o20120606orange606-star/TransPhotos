import { useRef, useCallback, useState, useEffect } from 'react'

export default function RichTextEditor({ value, onChange, placeholder, token, uploadUrl = '/api/admin/announcements/upload', minHeight = 200 }) {
  const editorRef = useRef(null)
  const isInternalChange = useRef(false)
  const [activeFormats, setActiveFormats] = useState(new Set())
  const fileInputRef = useRef(null)
  const [uploading, setUploading] = useState(false)
  const [uploadProgress, setUploadProgress] = useState(0)
  const [uploadError, setUploadError] = useState('')

  useEffect(() => {
    if (editorRef.current && !isInternalChange.current) {
      if (editorRef.current.innerHTML !== (value || '')) {
        editorRef.current.innerHTML = value || ''
      }
    }
    isInternalChange.current = false
  }, [value])

  const execCommand = useCallback((command, val = null) => {
    editorRef.current?.focus()
    document.execCommand(command, false, val)
    updateActiveFormats()
    handleInput()
  }, [])

  const updateActiveFormats = useCallback(() => {
    const formats = new Set()
    if (document.queryCommandState('bold')) formats.add('bold')
    if (document.queryCommandState('italic')) formats.add('italic')
    if (document.queryCommandState('underline')) formats.add('underline')
    if (document.queryCommandState('strikeThrough')) formats.add('strikeThrough')
    if (document.queryCommandState('insertUnorderedList')) formats.add('ul')
    if (document.queryCommandState('insertOrderedList')) formats.add('ol')
    setActiveFormats(formats)
  }, [])

  const handleInput = useCallback(() => {
    if (editorRef.current) {
      isInternalChange.current = true
      onChange?.(editorRef.current.innerHTML)
    }
  }, [onChange])

  const handleFontSize = (e) => {
    const size = e.target.value
    if (size) {
      execCommand('fontSize', size)
      e.target.value = ''
    }
  }

  const handleTextColor = (e) => {
    execCommand('foreColor', e.target.value)
  }

  const handleBgColor = (e) => {
    execCommand('hiliteColor', e.target.value)
  }

  const handleImageUpload = async (e) => {
    const file = e.target.files?.[0]
    if (!file || !token) return
    const formData = new FormData()
    formData.append('image', file)
    setUploading(true)
    setUploadProgress(0)
    setUploadError('')
    try {
      const data = await new Promise((resolve, reject) => {
        const xhr = new XMLHttpRequest()
        xhr.open('POST', uploadUrl)
        xhr.setRequestHeader('Authorization', `Bearer ${token}`)
        xhr.upload.onprogress = (ev) => {
          if (ev.lengthComputable) setUploadProgress(Math.round((ev.loaded / ev.total) * 100))
        }
        xhr.onload = () => {
          if (xhr.status >= 200 && xhr.status < 300) {
            try { resolve(JSON.parse(xhr.responseText)) }
            catch { reject(new Error('服务器响应格式错误')) }
          } else {
            try {
              const err = JSON.parse(xhr.responseText)
              reject(new Error(err.error || '上传失败（状态码: ' + xhr.status + '）'))
            } catch {
              reject(new Error('上传失败（状态码: ' + xhr.status + '）'))
            }
          }
        }
        xhr.onerror = () => reject(new Error('网络错误，上传失败'))
        xhr.upload.onerror = () => reject(new Error('网络错误，上传失败'))
        xhr.send(formData)
      })
      setUploadProgress(100)
      if (data.success) {
        execCommand('insertImage', data.url)
      } else {
        setUploadError(data.error || '图片上传失败')
      }
    } catch (err) {
      console.error('图片上传失败:', err)
      setUploadError(err.message || '图片上传失败')
    } finally {
      setTimeout(() => setUploading(false), 400)
    }
    e.target.value = ''
  }

  const insertLink = () => {
    const url = prompt('请输入链接地址:', 'https://')
    if (url) execCommand('createLink', url)
  }

  return (
    <div className="rich-editor">
      <div className="toolbar">
        <select onChange={handleFontSize} defaultValue="">
          <option value="" disabled>字号</option>
          <option value="1">小</option>
          <option value="2">较小</option>
          <option value="3">正常</option>
          <option value="4">较大</option>
          <option value="5">大</option>
          <option value="6">很大</option>
          <option value="7">最大</option>
        </select>
        <div className="divider" />
        <button
          type="button"
          className={activeFormats.has('bold') ? 'active' : ''}
          onMouseDown={e => { e.preventDefault(); execCommand('bold') }}
          title="加粗"
        >
          <strong>B</strong>
        </button>
        <button
          type="button"
          className={activeFormats.has('italic') ? 'active' : ''}
          onMouseDown={e => { e.preventDefault(); execCommand('italic') }}
          title="斜体"
        >
          <em>I</em>
        </button>
        <button
          type="button"
          className={activeFormats.has('underline') ? 'active' : ''}
          onMouseDown={e => { e.preventDefault(); execCommand('underline') }}
          title="下划线"
        >
          <u>U</u>
        </button>
        <button
          type="button"
          className={activeFormats.has('strikeThrough') ? 'active' : ''}
          onMouseDown={e => { e.preventDefault(); execCommand('strikeThrough') }}
          title="删除线"
        >
          <s>S</s>
        </button>
        <div className="divider" />
        <button type="button" onMouseDown={e => { e.preventDefault(); execCommand('justifyLeft') }} title="左对齐">⬅</button>
        <button type="button" onMouseDown={e => { e.preventDefault(); execCommand('justifyCenter') }} title="居中">⬌</button>
        <button type="button" onMouseDown={e => { e.preventDefault(); execCommand('justifyRight') }} title="右对齐">➡</button>
        <div className="divider" />
        <button
          type="button"
          className={activeFormats.has('ul') ? 'active' : ''}
          onMouseDown={e => { e.preventDefault(); execCommand('insertUnorderedList') }}
          title="无序列表"
        >•≡</button>
        <button
          type="button"
          className={activeFormats.has('ol') ? 'active' : ''}
          onMouseDown={e => { e.preventDefault(); execCommand('insertOrderedList') }}
          title="有序列表"
        >1≡</button>
        <button type="button" onMouseDown={e => { e.preventDefault(); execCommand('formatBlock', 'blockquote') }} title="引用">❝</button>
        <div className="divider" />
        <label className="toolbar-color-btn" title="文字颜色" onMouseDown={e => e.preventDefault()}>
          <span style={{ color: '#ef4444' }}>A</span>
          <input type="color" onChange={handleTextColor} style={{ display: 'none' }} />
        </label>
        <label className="toolbar-color-btn" title="背景色" onMouseDown={e => e.preventDefault()}>
          <span style={{ background: '#fef08a', padding: '0 2px' }}>H</span>
          <input type="color" onChange={handleBgColor} style={{ display: 'none' }} />
        </label>
        <button type="button" onMouseDown={e => { e.preventDefault(); insertLink() }} title="插入链接">🔗</button>
        {token && (
          <button type="button" onMouseDown={e => { e.preventDefault(); fileInputRef.current?.click() }} title="插入图片">🖼</button>
        )}
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          style={{ display: 'none' }}
          onChange={handleImageUpload}
        />
        <div className="divider" />
        <button type="button" onMouseDown={e => { e.preventDefault(); execCommand('undo') }} title="撤销">↶</button>
        <button type="button" onMouseDown={e => { e.preventDefault(); execCommand('redo') }} title="重做">↷</button>
        <button type="button" onMouseDown={e => { e.preventDefault(); execCommand('removeFormat') }} title="清除格式">✕</button>
      </div>
      {uploading && (
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '8px 12px', borderBottom: '1px solid var(--border-color, #e5e7eb)', background: 'var(--bg-secondary, #f9fafb)' }}>
          <span style={{ fontSize: '12px', color: 'var(--text-secondary, #6b7280)', whiteSpace: 'nowrap' }}>图片上传中 {uploadProgress}%</span>
          <div style={{ flex: 1, height: '6px', borderRadius: '3px', background: 'var(--border-color, #e5e7eb)', overflow: 'hidden' }}>
            <div style={{ width: uploadProgress + '%', height: '100%', background: 'linear-gradient(90deg, #6366f1, #818cf8)', borderRadius: '3px', transition: 'width 0.2s' }} />
          </div>
        </div>
      )}
      {!uploading && uploadError && (
        <div style={{ fontSize: '12px', color: '#ef4444', padding: '6px 12px', borderBottom: '1px solid var(--border-color, #e5e7eb)', background: 'rgba(239,68,68,0.06)' }}>
          {uploadError}
        </div>
      )}
      <div
        ref={editorRef}
        className="editor-content"
        contentEditable
        data-placeholder={placeholder || '请输入内容...'}
        onInput={handleInput}
        onKeyUp={updateActiveFormats}
        onMouseUp={updateActiveFormats}
        onFocus={updateActiveFormats}
        style={{ minHeight: minHeight + 'px' }}
        suppressContentEditableWarning
      />
    </div>
  )
}