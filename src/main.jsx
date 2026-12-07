import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import Rover from './Rover.jsx'

const path = window.location.pathname.replace(/\/+$/, '')
const Screen = path === '/rover' ? Rover : App

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <Screen />
  </StrictMode>,
)