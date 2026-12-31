import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import EnveloppePage from './EnveloppePage.jsx'
import { countSiteVisitOnce } from '../lib/siteVisit.js'

countSiteVisitOnce()

createRoot(document.getElementById('root')).render(<StrictMode><EnveloppePage /></StrictMode>)

// Suivi des erreurs, comme sur le reste du site, mais après l'affichage.
window.addEventListener('load', () => setTimeout(() => { import('../lib/errorMonitoring.js').catch(() => {}) }, 2500))
