import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/tokens.css';
import './styles/m3-expressive.css';
import './styles.css';
import App from './App';
import { observeAutoDpi } from './utils/autoDpi';
import { installM3Ripple } from './utils/m3Ripple';

observeAutoDpi();
installM3Ripple();

const root = document.getElementById('root');
if (!root) throw new Error('Root element #root was not found.');

createRoot(root).render(<StrictMode><App /></StrictMode>);
