import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'

/**
 * AI 回复的 Markdown 渲染：支持 GFM 表格、代码块、列表、引用等。
 * 链接统一在新窗口打开，HTML 默认被 react-markdown 转义。
 */
export default function MarkdownText({ content = '' }) {
  return (
    <div className="md-body">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          a: ({ node, ...props }) => <a {...props} target="_blank" rel="noopener noreferrer" />,
          table: ({ node, ...props }) => (
            <div className="md-table-wrap">
              <table {...props} />
            </div>
          )
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  )
}
