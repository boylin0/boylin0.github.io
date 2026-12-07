import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { Footer } from '@/components/layout/Footer'
import { Navbar } from '@/components/layout/Navbar'
import { Toaster } from '@/components/ui/sonner'
import { LiveABCPage } from '@/features/liveabc/LiveABCPage'
import '@/index.css'

const root = document.getElementById('root')
if (!root) throw new Error('Missing #root element')

createRoot(root).render(
  <StrictMode>
    <Navbar />
    <LiveABCPage />
    <Footer />
    <Toaster position="top-center" />
  </StrictMode>,
)
