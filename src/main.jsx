import { StrictMode } from 'react'
import { createRoot, hydrateRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import { collectPrerenderedMarkdown, getPrerenderedPath } from './hooks/useData'

const container = document.getElementById('root')
// Set on pages built by scripts/prerender.js; the dev server's page is empty
const prerenderedPath = getPrerenderedPath()

if (prerenderedPath && container.hasChildNodes()) {
  // Take over the HTML the build rendered. Hydrate as the page it was built
  // for; if the URL wants another page, App switches to it afterwards.
  collectPrerenderedMarkdown()
  hydrateRoot(
    container,
    <StrictMode>
      <App path={prerenderedPath} />
    </StrictMode>,
  )
} else {
  createRoot(container).render(
    <StrictMode>
      <App path={window.location.pathname} />
    </StrictMode>,
  )
}
