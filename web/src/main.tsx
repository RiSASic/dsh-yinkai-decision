import { createRoot } from 'react-dom/client'
import { App } from './app'
import { Settings } from './settings'
import './style.css'
document.documentElement.className = 'light'
createRoot(document.getElementById('root')!).render(
  <div className="yk light">{location.search === '?settings' ? <Settings /> : <App />}</div>,
)
