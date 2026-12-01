// Build-time renderer, bundled by `vite build --ssr` and driven by
// scripts/prerender.js. It turns a page path into the HTML React renders for it,
// which the browser then hydrates (see main.jsx).
import { StrictMode } from 'react'
import { prerenderToNodeStream } from 'react-dom/static'
import App from './App.jsx'
import { setSiteData, setPrerenderedMarkdown } from './hooks/useData'

// data: the site data, as embedded in the page. markdown: { file path: rendered HTML }
export const render = async (path, data, markdown = {}) => {
  setSiteData(data)
  Object.entries(markdown).forEach(([file, html]) => setPrerenderedMarkdown(file, html))

  // Unlike renderToString, this waits for lazy components (the post page) to load
  const { prelude } = await prerenderToNodeStream(
    <StrictMode>
      <App path={path} />
    </StrictMode>
  )
  prelude.setEncoding('utf8')
  let html = ''
  for await (const chunk of prelude) html += chunk
  return html
}
