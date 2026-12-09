const SCRIPT_URL = '/sw.js';
const SCOPE = '/';

function scriptPath(registration) {
  const scriptUrl = registration.active?.scriptURL
    || registration.waiting?.scriptURL
    || registration.installing?.scriptURL
    || '';
  if (!scriptUrl) return '';
  try {
    return new URL(scriptUrl).pathname;
  } catch {
    return '';
  }
}

async function removeExtraRegistrations() {
  const registrations = await navigator.serviceWorker.getRegistrations();
  await Promise.all(registrations.map(async (registration) => {
    const pathname = scriptPath(registration);
    const scopePath = new URL(registration.scope).pathname;
    if (pathname === SCRIPT_URL && scopePath === SCOPE) return;
    console.info('[brother-lpg] Removing extra service worker', pathname || registration.scope);
    await registration.unregister();
  }));
}

function watchController() {
  if (window.__brotherLpgSwControllerBound) return;
  window.__brotherLpgSwControllerBound = true;
  let currentController = navigator.serviceWorker.controller;
  let reloading = false;

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    const nextController = navigator.serviceWorker.controller;
    console.info('[brother-lpg] Service worker controller changed', nextController?.scriptURL || 'none');
    window.dispatchEvent(new Event('brother-lpg-sw-change'));
    if (currentController && nextController && currentController !== nextController && !reloading) {
      reloading = true;
      window.location.reload();
      return;
    }
    currentController = nextController;
  });

  navigator.serviceWorker.addEventListener('message', (event) => {
    if (event.data?.type === 'BROTHER_LPG_ACTIVATED') {
      console.info('[brother-lpg] Service worker activated', event.data.build);
      window.dispatchEvent(new Event('brother-lpg-sw-change'));
    }
  });
}

function watchUpdates(registration) {
  const check = () => {
    registration.update().catch((error) => {
      console.warn('[brother-lpg] Service worker update check failed', error);
    });
  };
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') check();
  });
  window.addEventListener('online', check);
  window.setInterval(check, 60 * 60 * 1000);
}

async function register() {
  watchController();
  await removeExtraRegistrations();
  const registration = await navigator.serviceWorker.register(SCRIPT_URL, {
    scope: SCOPE,
    updateViaCache: 'none',
  });
  const scopePath = new URL(registration.scope).pathname;
  if (scopePath !== SCOPE) {
    throw new Error(`Service worker scope is ${registration.scope}`);
  }
  console.info('[brother-lpg] Service worker registered', {
    scope: registration.scope,
    script: SCRIPT_URL,
    mode: import.meta.env.MODE,
  });

  registration.addEventListener('updatefound', () => {
    const worker = registration.installing;
    console.info('[brother-lpg] Service worker update found');
    worker?.addEventListener('statechange', () => {
      console.info('[brother-lpg] Service worker state:', worker.state);
      if (worker.state === 'redundant') {
        console.error('[brother-lpg] Service worker installation failed');
      }
    });
  });

  if (registration.waiting && navigator.serviceWorker.controller) {
    registration.waiting.postMessage({ type: 'BROTHER_LPG_SKIP_WAITING' });
  }

  watchUpdates(registration);
  return registration;
}

export function registerServiceWorker() {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    console.warn('[brother-lpg] Service workers are not supported in this browser');
    return Promise.resolve(null);
  }
  if (window.__brotherLpgSwRegistration) return window.__brotherLpgSwRegistration;

  window.__brotherLpgSwRegistration = new Promise((resolve) => {
    const start = () => {
      register()
        .then(resolve)
        .catch((error) => {
          console.error('[brother-lpg] Service worker registration failed', error);
          resolve(null);
        });
    };
    if (document.readyState === 'complete') start();
    else window.addEventListener('load', start, { once: true });
  });

  return window.__brotherLpgSwRegistration;
}
