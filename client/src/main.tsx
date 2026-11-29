import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './index.css';

const AUTO_RELOAD_KEY = 'fileshare_last_auto_reload';
const RELOAD_COOLDOWN_MS = 8000;

let isReloading = false;

function showReloadTransitionOverlay() {
  if (document.getElementById('fs-stale-reload-overlay')) return;
  const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const overlay = document.createElement('div');
  overlay.id = 'fs-stale-reload-overlay';
  overlay.setAttribute('role', 'status');
  overlay.setAttribute('aria-live', 'polite');
  overlay.style.cssText = [
    'position:fixed',
    'inset:0',
    'z-index:99999',
    'display:flex',
    'flex-direction:column',
    'align-items:center',
    'justify-content:center',
    'gap:14px',
    'background:rgba(9,9,9,0.92)',
    'color:#FFFFFF',
    'font-family:system-ui,-apple-system,sans-serif',
    'opacity:0',
    `transition:${reducedMotion ? 'none' : 'opacity 220ms ease-out'}`,
  ].join(';');

  overlay.innerHTML = `
    <div style="width:42px;height:42px;border-radius:50%;border:3px solid #2A2A30;border-top-color:#FF8500;animation:${
      reducedMotion ? 'none' : 'spin 0.8s linear infinite'
    };"></div>
    <span style="font-size:14px;font-weight:500;color:#E4E4E7;letter-spacing:0.01em;">Refreshing FileShare...</span>
  `;

  document.body.appendChild(overlay);
  requestAnimationFrame(() => {
    overlay.style.opacity = '1';
  });
}

function safeAutoReload(): boolean {
  if (isReloading) return true;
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
  isReloading = true;
  showReloadTransitionOverlay();
  window.setTimeout(() => {
    window.location.reload();
  }, 320);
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

// Track Vite HMR errors/restarts and production deployments without reloading on normal Alt+Tab
const LONG_IDLE_MS = 30 * 60 * 1000; // 30 minutes
let hiddenSince: number | null = null;
let hmrNeedsReload = false;

if (import.meta.hot) {
  import.meta.hot.on('vite:error', () => {
    hmrNeedsReload = true;
  });
  import.meta.hot.on('vite:ws:disconnect', () => {
    // Only mark for reload if the server actually went down while away
    hmrNeedsReload = true;
  });
  import.meta.hot.on('vite:ws:connect', () => {
    if (hmrNeedsReload && document.visibilityState === 'visible') {
      hmrNeedsReload = false;
      safeAutoReload();
    }
  });
}

// Capture current production bundle script src to detect new deployments
const initialModuleScriptSrc =
  Array.from(document.querySelectorAll('script[type="module"]'))
    .map((el) => el.getAttribute('src') || '')
    .find((src) => src.includes('/assets/')) || '';

async function hasNewDeployment(): Promise<boolean> {
  if (!initialModuleScriptSrc) return false; // Dev mode uses Vite HMR
  try {
    const res = await fetch('/index.html', { cache: 'no-store' });
    if (!res.ok) return false;
    const html = await res.text();
    return !html.includes(initialModuleScriptSrc);
  } catch {
    return false;
  }
}

const checkAndRecoverIfNeeded = () => {
  if (document.visibilityState === 'hidden') {
    hiddenSince = Date.now();
    return;
  }
  if (document.visibilityState && document.visibilityState !== 'visible') return;

  const idleDuration = hiddenSince ? Date.now() - hiddenSince : 0;
  hiddenSince = null;

  window.setTimeout(async () => {
    const rootEl = document.getElementById('root');
    const isBlank = !rootEl || rootEl.childElementCount === 0;

    if (isBlank || hmrNeedsReload || idleDuration >= LONG_IDLE_MS) {
      hmrNeedsReload = false;
      safeAutoReload();
      return;
    }

    if (await hasNewDeployment()) {
      safeAutoReload();
    }
  }, 150);
};

document.addEventListener('visibilitychange', checkAndRecoverIfNeeded);
window.addEventListener('pageshow', (event) => {
  if (event.persisted) {
    checkAndRecoverIfNeeded();
  }
});

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <RootErrorBoundary>
      <App />
    </RootErrorBoundary>
  </React.StrictMode>
);
