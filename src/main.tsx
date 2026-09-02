// Entry point. Mounts the app and loads the global stylesheet.
// 入口文件。挂载应用并加载全局样式。
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'

import App from '@/App'
import '@/index.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
