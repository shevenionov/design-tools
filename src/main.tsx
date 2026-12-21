import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { initDisk } from './editor/disk'
import { backupMedia } from './editor/media'

// Disk autosave, when the local dev server offers it: restore if the folder's copy is newer, then keep saving.
void initDisk().then(backupMedia)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
