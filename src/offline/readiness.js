import db from './db';

let requestId = 0;
let loggedMissing = '';

function queryPrecache(worker) {
  const id = requestId + 1;
  requestId = id;
  return new Promise((resolve) => {
    const timer = window.setTimeout(() => {
      navigator.serviceWorker.removeEventListener('message', onMessage);
      resolve(null);
    }, 1500);

    function onMessage(event) {
      if (event.data?.type !== 'BROTHER_LPG_PRECACHE_STATUS_RESULT') return;
      if (event.data.id !== id) return;
      window.clearTimeout(timer);
      navigator.serviceWorker.removeEventListener('message', onMessage);
      resolve(event.data);
    }

    navigator.serviceWorker.addEventListener('message', onMessage);
    worker.postMessage({ type: 'BROTHER_LPG_PRECACHE_STATUS', id });
  });
}

async function readServiceWorker() {
  const empty = {
    registered: false,
    activated: false,
    controlled: false,
    assetsCached: false,
  };
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return empty;

  const registration = await navigator.serviceWorker.getRegistration('/');
  const scriptUrl = registration?.active?.scriptURL
    || registration?.installing?.scriptURL
    || registration?.waiting?.scriptURL
    || '';
  const registered = Boolean(registration) && scriptUrl.endsWith('/sw.js');
  const activated = registration?.active?.state === 'activated';
  const controlled = Boolean(navigator.serviceWorker.controller);
  if (!registered || !controlled) {
    return { registered, activated, controlled, assetsCached: false };
  }

  const status = await queryPrecache(navigator.serviceWorker.controller);
  const assetsCached = Boolean(status) && status.total > 0 && status.missing.length === 0;
  const missingKey = status?.missing?.join('|') || '';
  if (missingKey && missingKey !== loggedMissing) {
    loggedMissing = missingKey;
    console.warn('[brother-lpg] Application files are not fully cached', status.missing);
  }
  return { registered, activated, controlled, assetsCached };
}

async function readDatabase() {
  await db.open();
  const [snapshots, customers, sales, payments, expenses, queue, meta] = await Promise.all([
    db.snapshots.count(),
    db.customers.count(),
    db.sales.count(),
    db.payments.count(),
    db.expenses.count(),
    db.queue.count(),
    db.meta.get('sync'),
  ]);
  const indexedDbReady = snapshots > 0 || customers > 0 || sales > 0 || payments > 0 || expenses > 0 || queue > 0;
  const initialSyncCompleted = Boolean(meta?.lastSyncAt) && (!meta?.syncing || !navigator.onLine);
  return { indexedDbReady, initialSyncCompleted };
}

export async function getOfflineReadiness() {
  const failed = {
    registered: false,
    activated: false,
    controlled: false,
    assetsCached: false,
    indexedDbReady: false,
    initialSyncCompleted: false,
    ready: false,
  };
  try {
    const [serviceWorker, database] = await Promise.all([
      readServiceWorker(),
      readDatabase().catch(() => ({ indexedDbReady: false, initialSyncCompleted: false })),
    ]);
    const ready = serviceWorker.registered
      && serviceWorker.activated
      && serviceWorker.controlled
      && serviceWorker.assetsCached
      && database.indexedDbReady
      && database.initialSyncCompleted;
    return { ...serviceWorker, ...database, ready };
  } catch (error) {
    console.warn('[brother-lpg] Offline readiness check failed', error);
    return failed;
  }
}
