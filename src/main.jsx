import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import CupHandleChart from './CupHandleChart.jsx'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <CupHandleChart />
  </StrictMode>,
)
