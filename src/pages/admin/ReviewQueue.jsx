import { useState, useEffect } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { ArrowLeft, Check, Loader2, Clock } from 'lucide-react'
import './PhotoReview.css'

// 队列入口：取出该分类下的下一张待审核照片，跳转到新的审核向导页
function ReviewQueue({ darkMode }) {
  const { categoryId } = useParams()
  const navigate = useNavigate()
  const token = localStorage.getItem('transphotos_token')
  const [empty, setEmpty] = useState(false)
  const [categoryName, setCategoryName] = useState('')

  useEffect(() => {
    if (!categoryId) { navigate('/admin/review', { replace: true }); return }
    fetch(`/api/review/next/${categoryId}`, {
      headers: { Authorization: `Bearer ${token}` }
    })
      .then(res => res.json())
      .then(data => {
        if (data.success && data.photo) {
          navigate(`/admin/photos/${data.photo.id}/review?queue=${categoryId}`, { replace: true })
        } else {
          setCategoryName(data.photo?.category_name || '')
          setEmpty(true)
        }
      })
      .catch(() => setEmpty(true))
  }, [categoryId, token, navigate])

  return (
    <div className={`review-container ${darkMode ? 'dark' : 'light'}`}>
      <div className="review-header">
        <button onClick={() => navigate('/admin/review')} className="back-btn">
          <ArrowLeft size={18} /> 返回审核中心
        </button>
      </div>
      {empty ? (
        <div className="review-loading">
          <Check size={64} style={{ color: '#10b981' }} />
          <h2 style={{ margin: '16px 0 8px' }}>审核完成！</h2>
          <p style={{ color: '#6b7280', margin: 0 }}>
            {categoryName ? categoryName + ' 分类下' : '该分类'}的所有待审核照片都已处理完毕
          </p>
          <button
            onClick={() => navigate('/admin/review')}
            style={{
              marginTop: '24px',
              padding: '12px 32px',
              borderRadius: '12px',
              border: 'none',
              background: 'linear-gradient(135deg, #667eea, #764ba2)',
              color: '#fff',
              fontSize: '16px',
              fontWeight: '600',
              cursor: 'pointer'
            }}
          >
            返回审核中心
          </button>
        </div>
      ) : (
        <div className="review-loading">
          <Loader2 size={40} style={{ animation: 'spin 1s linear infinite', color: '#667eea' }} />
          <p><Clock size={14} style={{ verticalAlign: '-2px' }} /> 正在进入审核队列...</p>
        </div>
      )}
    </div>
  )
}

export default ReviewQueue
