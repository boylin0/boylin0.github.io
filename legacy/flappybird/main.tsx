import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { Toaster } from '@/components/ui/sonner'
import { FlappyBirdPage } from '@/features/flappybird/FlappyBirdPage'
import '@/index.css'

const root = document.getElementById('root')
if (!root) throw new Error('Missing #root element')

createRoot(root).render(
  <StrictMode>
    <FlappyBirdPage />
    <Toaster position="top-center" />
  </StrictMode>,
)
