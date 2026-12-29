import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { applyTheme } from './theme';
import { initClientErrorTracking } from './core/observability/svc_client-error-tracker';
import { installVitePreloadErrorHandler } from './utils/lazyWithRetry';

applyTheme();
installVitePreloadErrorHandler();
initClientErrorTracking();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
