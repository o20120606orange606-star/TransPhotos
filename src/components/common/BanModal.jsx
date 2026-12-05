import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { motion, AnimatePresence } from 'framer-motion'
import { X, AlertTriangle, FileText } from 'lucide-react'
import { useAuth } from '../../contexts/AuthContext.jsx'
import './BanModal.css'

function BanModal() {
  const { user, showBanModal, closeBanModal } = useAuth()
  const navigate = useNavigate()
  const [remainingTime, setRemainingTime] = useState('')

  const formatRemainingTime = (expiresAt) => {
    if (!expiresAt) return '永久封禁'
    const now = new Date()
    const end = new Date(expiresAt)
    const diffMs = end - now
    if (diffMs <= 0) return '封禁即将解除'
    
    const totalSeconds = Math.floor(diffMs / 1000)
    const days = Math.floor(totalSeconds / (24 * 60 * 60))
    const hours = Math.floor((totalSeconds % (24 * 60 * 60)) / (60 * 60))
    const minutes = Math.floor((totalSeconds % (60 * 60)) / 60)
    const seconds = totalSeconds % 60
    
    const pad = (n) => String(n).padStart(2, '0')
    
    if (days > 0) {
      return `剩余 ${days} 天 ${pad(hours)}:${pad(minutes)}:${pad(seconds)}`
    }
    return `剩余 ${pad(hours)}:${pad(minutes)}:${pad(seconds)}`
  }

  useEffect(() => {
    if (!showBanModal || !user?.ban_expires_at) {
      setRemainingTime(formatRemainingTime(user?.ban_expires_at))
      return
    }
    
    const update = () => {
      setRemainingTime(formatRemainingTime(user.ban_expires_at))
    }
    
    update()
    const timer = setInterval(update, 1000)
    return () => clearInterval(timer)
  }, [showBanModal, user?.ban_expires_at])

  const handleAppeal = () => {
    closeBanModal()
    navigate('/tickets/create')
  }

  return (
    <AnimatePresence>
      {showBanModal && (
        <motion.div
          className="ban-modal-overlay"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={closeBanModal}
        >
          <motion.div
            className="ban-modal"
            initial={{ scale: 0.9, opacity: 0, y: 20 }}
            animate={{ scale: 1, opacity: 1, y: 0 }}
            exit={{ scale: 0.9, opacity: 0, y: 20 }}
            transition={{ type: 'spring', damping: 25, stiffness: 300 }}
            onClick={(e) => e.stopPropagation()}
          >
            <button className="ban-modal-close" onClick={closeBanModal}>
              <X size={20} />
            </button>

            <div className="ban-modal-icon">
              <AlertTriangle size={48} />
            </div>

            <h2 className="ban-modal-title">
              你的账号已被<span className="ban-text-red">封禁</span>
            </h2>

            {user?.ban_reason && (
              <div className="ban-modal-reason">
                <span className="ban-modal-reason-label">封禁原因：</span>
                <span className="ban-modal-reason-text">{user.ban_reason}</span>
              </div>
            )}

            <div className="ban-modal-time">
              <span className="ban-modal-time-text">{remainingTime}</span>
            </div>

            <div className="ban-modal-actions">
              <button className="ban-modal-btn-primary" onClick={handleAppeal}>
                <FileText size={18} />
                工单申诉
              </button>
              <button className="ban-modal-btn-secondary" onClick={closeBanModal}>
                知道了
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

export default BanModal
