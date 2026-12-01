import { useEffect, useState } from 'react'
import { getPrerenderedMarkdown } from '../hooks/useData'
import 'katex/dist/katex.min.css'
import './PostPage.css'
import './AboutSection.css'

const MARKDOWN_FILE = '/posts/about/about.md'

const AboutSection = () => {
  // Built pages come with the text already rendered; the dev server loads it here
  const [prerendered] = useState(() => getPrerenderedMarkdown(MARKDOWN_FILE))
  const [content, setContent] = useState(prerendered ?? '')
  const [loading, setLoading] = useState(prerendered == null)
  const [error, setError] = useState(null)

  useEffect(() => {
    if (prerendered != null) return
    const controller = new AbortController()

    const loadContent = async () => {
      try {
        const response = await fetch(MARKDOWN_FILE, { signal: controller.signal })
        if (!response.ok) {
          throw new Error(`Unable to load ${MARKDOWN_FILE}`)
        }

        const markdown = await response.text()
        // Markdown/KaTeX load on demand so they stay out of the first bundle
        const { parseMarkdown } = await import('../utils/markdown')
        setContent(parseMarkdown(markdown, MARKDOWN_FILE))
      } catch (loadError) {
        if (loadError.name !== 'AbortError') {
          console.error('Failed to load About Markdown:', loadError)
          setError(loadError.message)
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false)
        }
      }
    }

    loadContent()
    return () => controller.abort()
  }, [prerendered])

  return (
    <section id="about" className="section about-section">
      {loading && <div className="loading">Loading About content...</div>}
      {error && <div className="error">{error}</div>}
      {!loading && !error && (
        <div
          className="posts-post-content about-content"
          data-markdown={MARKDOWN_FILE}
          dangerouslySetInnerHTML={{ __html: content }}
        />
      )}
    </section>
  )
}

export default AboutSection
