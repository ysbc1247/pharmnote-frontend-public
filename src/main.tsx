import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import App from './App.tsx'
import { AuthProvider } from './auth/AuthContext.tsx'
import './index.css'
import './marketing.css'
import { UatBanner } from './app/UatBanner'
import { MasterkeyWebRoot } from './auth/MasterkeyWebRoot'

const masterkey = window.location.pathname === '/master-session' || window.location.pathname.startsWith('/master-session/')

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <UatBanner />
    <BrowserRouter basename={masterkey ? "/master-session" : undefined}>
      {masterkey ? <MasterkeyWebRoot><App /></MasterkeyWebRoot> : <AuthProvider><App /></AuthProvider>}
    </BrowserRouter>
  </StrictMode>,
)
