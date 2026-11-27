import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
// One family, three voices: wide for display, standard for reading, condensed for the network's labels.
import '@fontsource-variable/mona-sans/standard.css'
import './styles/tokens.css'
import './styles/app.css'
import './styles/landing.css'
import { App } from './app/App.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
