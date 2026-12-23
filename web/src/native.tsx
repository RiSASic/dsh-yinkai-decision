import { createRoot } from 'react-dom/client'
import { App } from './app'
import { Settings } from './settings'
export function mount(el: HTMLElement, which: string, css: string) {
  const dom = el.shadowRoot ?? el.attachShadow({ mode: 'open' })
  const style = document.createElement('style'),
    box = document.createElement('div')
  style.textContent = css
  box.className = 'yk light'
  dom.append(style, box)
  const root = createRoot(box)
  root.render(which === 'main' ? <App /> : <Settings />)
  return () => {
    box.remove()
    style.remove()
    queueMicrotask(() => root.unmount())
  }
}
