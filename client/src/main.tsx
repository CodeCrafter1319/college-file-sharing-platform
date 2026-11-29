import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './index.css';

const AUTO_RELOAD_KEY = 'fileshare_last_auto_reload';
const RELOAD_COOLDOWN_MS = 8000;

function safeAutoReload(): boolean {
  try {
    const last = Number(sessionStorage.getItem(AUTO_RELOAD_KEY) || '0');
    const now = Date.now();
    if (now - last < RELOAD_COOLDOWN_MS) {
      return false;
    }
    sessionStorage.setItem(AUTO_RELOAD_KEY, String(now));
  } catch {
    // Ignore sessionStorage restrictions
  }
  window.location.reload();
  return true;
}

class RootErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch() {
    safeAutoReload();
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          style={{
            minHeight: '100vh',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            background: '#090909',
            color: '#FFFFFF',
            padding: '24px',
            textAlign: 'center',
            gap: '14px',
          }}
        >
          <h2 style={{ margin: 0, fontSize: '20px', fontWeight: 600 }}>
            Page needs a refresh
          </h2>
          <p style={{ margin: 0, fontSize: '14px', color: '#A0A0A0', maxWidth: '380px' }}>
            The app was updated or the tab became inactive. Click below to reload FileShare.
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            style={{
              padding: '10px 20px',
              borderRadius: '10px',
              background: '#FF8500',
              border: 'none',
              color: '#090909',
              fontSize: '14px',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Reload Page
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

// Recover automatically from stale Vite chunks or HMR module load failures
window.addEventListener('vite:preloadError', (event) => {
  event.preventDefault();
  safeAutoReload();
});

const isChunkOrModuleError = (msg: string) =>
  /Failed to fetch dynamically imported module|Importing a module script failed|Loading chunk|ChunkLoadError|Unable to preload CSS/i.test(
    msg
  );

window.addEventListener('error', (event) => {
  const msg = String(event?.message || event?.error?.message || '');
  if (isChunkOrModuleError(msg)) {
    safeAutoReload();
  }
});

window.addEventListener('unhandledrejection', (event) => {
  const msg = String(event?.reason?.message || event?.reason || '');
  if (isChunkOrModuleError(msg)) {
    safeAutoReload();
  }
});

// Track Vite HMR disconnect while tab is backgrounded
let hmrDisconnected = false;
if (import.meta.hot) {
  import.meta.hot.on('vite:ws:disconnect', () => {
    hmrDisconnected = true;
  });
  import.meta.hot.on('vite:ws:connect', () => {
    if (hmrDisconnected) {
      hmrDisconnected = false;
      safeAutoReload();
    }
  });
}

// Recover automatically when returning to an idle/blank tab
const checkAndRecoverBlankTab = () => {
  if (document.visibilityState && document.visibilityState !== 'visible') return;
  window.setTimeout(() => {
    const rootEl = document.getElementById('root');
    if (!rootEl || rootEl.childElementCount === 0 || hmrDisconnected) {
      safeAutoReload();
    }
  }, 150);
};

document.addEventListener('visibilitychange', checkAndRecoverBlankTab);
window.addEventListener('pageshow', (event) => {
  if (event.persisted) {
    safeAutoReload();
  } else {
    checkAndRecoverBlankTab();
  }
});

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <RootErrorBoundary>
      <App />
    </RootErrorBoundary>
  </React.StrictMode>
);
