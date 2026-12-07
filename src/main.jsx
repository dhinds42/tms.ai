import React from 'react'
import ReactDOM from 'react-dom/client'
import App from '@/App.jsx'
import '@/index.css'

async function bootstrap() {
  if (import.meta.env.DEV) {
    try {
      const [{ default: axe }, { default: legacyReactDOM }] = await Promise.all([
        import('@axe-core/react'),
        import('react-dom'),
      ]);
      // Install before mounting so the initial render is checked too.
      void axe(React, legacyReactDOM, 1000).catch(() => {
        console.warn('Development accessibility checks could not complete.');
      });
    } catch {
      console.warn('Development accessibility checks could not start.');
    }
  }

  ReactDOM.createRoot(document.getElementById('root')).render(
  // <React.StrictMode>
  <App />
  // </React.StrictMode>,
)
}

void bootstrap();

if (import.meta.hot) {
  import.meta.hot.on('vite:beforeUpdate', () => {
    window.parent?.postMessage({ type: 'sandbox:beforeUpdate' }, '*');
  });
  import.meta.hot.on('vite:afterUpdate', () => {
    window.parent?.postMessage({ type: 'sandbox:afterUpdate' }, '*');
  });
}



