import axios from 'axios';
import {
  canQueueWrite,
  markAuthRequired,
  mergePendingIntoResponse,
  rememberOnlineResponse,
  serveGet,
  serveWrite,
} from './repository';
import { startSyncLoop, syncNow } from './syncEngine';
import { endBrowserSession } from './session';

const PUBLIC_PATHS = ['/', '/registration', '/public/logs'];

function isCredentialRequest(config) {
  const path = String(config?.url || '').split('?')[0];
  return path.endsWith('/auth/login') || path.endsWith('/auth/refresh');
}

let installed = false;
let refreshPromise = null;

async function refreshAccessToken() {
  const refreshToken = localStorage.getItem('refreshToken');
  if (!refreshToken) throw new Error('No refresh token');
  const response = await axios.post(
    `${import.meta.env.VITE_API_URL}/auth/refresh`,
    { refreshToken }
  );
  const accessToken = response.data?.data?.accessToken;
  const nextRefresh = response.data?.data?.refreshToken;
  if (!accessToken) throw new Error('Refresh failed');
  localStorage.setItem('token', accessToken);
  if (nextRefresh) localStorage.setItem('refreshToken', nextRefresh);
  await markAuthRequired(false);
  return accessToken;
}

function axiosResponse(config, data, status = 200) {
  return {
    data,
    status,
    statusText: 'OK',
    headers: {},
    config,
  };
}

function isLocalRecordRequest(config) {
  const method = String(config.method || 'get').toLowerCase();
  if (!['get', 'delete', 'patch', 'put'].includes(method)) return false;
  const path = String(config.url || '').split('?')[0];
  return /\/local_[^/]+$/.test(path);
}

function isPartyBalanceRequest(config) {
  const path = String(config?.url || '').split('?')[0];
  if (!path.endsWith('/payments/form-options')) return false;
  const params = config.params || {};
  return Boolean(params.customerId || params.supplierId);
}

function isLocalPartyId(value) {
  return Boolean(value) && !/^[a-f0-9]{24}$/i.test(String(value));
}

async function offlineResult(config) {
  if (config.skipOffline) return null;
  const method = String(config.method || 'get').toLowerCase();
  if (method === 'get') {
    const data = await serveGet(config);
    if (!data) return null;
    config.servedOffline = true;
    return axiosResponse(config, data);
  }
  if (canQueueWrite(config) || method === 'post' || method === 'patch' || method === 'put' || method === 'delete') {
    const data = await serveWrite(config);
    config.servedOffline = true;
    return axiosResponse(config, data, method === 'post' ? 201 : 200);
  }
  return null;
}

export function installOffline(api) {
  if (installed) return;
  installed = true;

  api.interceptors.request.use(async (config) => {
    if (config.skipOffline || config.authCheck) return config;
    const params = config.params || {};
    const localParty = isPartyBalanceRequest(config)
      && (isLocalPartyId(params.customerId) || isLocalPartyId(params.supplierId));
    if (navigator.onLine && !isLocalRecordRequest(config) && !localParty) return config;
    const offline = await offlineResult(config);
    if (!offline) return config;
    config.adapter = async () => offline;
    return config;
  });

  api.interceptors.response.use(
    async (response) => {
      if (response.config?.servedOffline) return response;
      if (!response.config?.skipOffline && response.config) {
        await rememberOnlineResponse(response.config, response.data);
        try {
          response.data = await mergePendingIntoResponse(response.config, response.data);
        } catch {
          // Keep the server payload if the local database cannot be read.
        }
      }
      return response;
    },
    async (error) => {
      const config = error.config;
      const status = error.response?.status;
      if (
        status === 401 &&
        config &&
        !config.skipOffline &&
        !config._retry &&
        !isCredentialRequest(config) &&
        navigator.onLine
      ) {
        config._retry = true;
        try {
          const token = await (refreshPromise || (refreshPromise = refreshAccessToken().finally(() => {
            refreshPromise = null;
          })));
          config.headers = config.headers || {};
          config.headers.Authorization = `Bearer ${token}`;
          return api(config);
        } catch (refreshError) {
          endBrowserSession();
          await markAuthRequired(true);
          if (typeof window !== 'undefined' && !PUBLIC_PATHS.includes(window.location.pathname)) {
            window.location.replace('/');
          }
          return Promise.reject(refreshError);
        }
      }

      const localWriteRejected = isLocalRecordRequest(config) && status === 400;
      const partyBalanceFailed = isPartyBalanceRequest(config) && status >= 400;
      if (config && !config.skipOffline && !config.authCheck && (!error.response || !navigator.onLine || localWriteRejected || partyBalanceFailed)) {
        try {
          const offline = await offlineResult(config);
          if (offline) return offline;
        } catch (offlineError) {
          return Promise.reject(offlineError);
        }
      }
      return Promise.reject(error);
    }
  );

  startSyncLoop();
}

export function afterOnlineLogin() {
  markAuthRequired(false).then(() => syncNow());
}
