import { useState, useEffect } from 'react'
import { RefreshCw, CheckCircle, XCircle } from 'lucide-react'
import './SimpleMathCaptcha.css'

function SimpleMathCaptcha({ onSuccess, onFailure }) {
  const [question, setQuestion] = useState('')
  const [answer, setAnswer] = useState('')
  const [status, setStatus] = useState('idle')
  const [message, setMessage] = useState('')
  const [expectedAnswer, setExpectedAnswer] = useState('')

  const generateQuestion = () => {
    const a = Math.floor(Math.random() * 20) + 1
    const b = Math.floor(Math.random() * 20) + 1
    const ops = ['+', '-', '×']
    const op = ops[Math.floor(Math.random() * ops.length)]
    let realAnswer
    if (op === '+') realAnswer = a + b
    else if (op === '-') realAnswer = a - b
    else realAnswer = a * b
    return { text: `${a} ${op} ${b} = ?`, answer: realAnswer.toString() }
  }

  const loadNewQuestion = () => {
    const q = generateQuestion()
    setQuestion(q.text)
    setExpectedAnswer(q.answer)
    setAnswer('')
    setStatus('idle')
    setMessage('')
  }

  useEffect(() => {
    loadNewQuestion()
  }, [])

  const doVerify = () => {
    if (!answer.trim()) {
      setStatus('fail')
      setMessage('请输入答案')
      return
    }
    if (answer.trim() === expectedAnswer) {
      setStatus('success')
      setMessage('验证成功')
      if (onSuccess) onSuccess(Math.random().toString(36).substring(2, 18))
    } else {
      setStatus('fail')
      setMessage('答案错误，请重新计算')
      if (onFailure) onFailure('答案错误')
      setTimeout(() => loadNewQuestion(), 1500)
    }
  }

  const handleKeyDown = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      if (status !== 'success') doVerify()
    }
  }

  return (
    <div className={`math-captcha ${status}`}>
      <div className="captcha-header">
        <div className="captcha-question-box">
          <span className="captcha-question-text">{question}</span>
        </div>
        <button
          type="button"
          className="captcha-refresh"
          onClick={loadNewQuestion}
          disabled={status === 'success'}
          title="换一个"
        >
          <RefreshCw size={16} />
        </button>
      </div>
      <div className="captcha-input-row">
        <input
          type="text"
          value={answer}
          onChange={(e) => setAnswer(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="请输入答案"
          disabled={status === 'success'}
          className="captcha-input"
        />
        <button
          type="button"
          className="captcha-verify-btn"
          onClick={doVerify}
          disabled={status === 'success' || !answer.trim()}
        >
          {status === 'success' ? <CheckCircle size={16} /> : '验证'}
        </button>
      </div>
      {message && (
        <div className={`captcha-message ${status}`}>
          {status === 'fail' && <XCircle size={14} />}
          {status === 'success' && <CheckCircle size={14} />}
          <span>{message}</span>
        </div>
      )}
    </div>
  )
}

export default SimpleMathCaptcha
