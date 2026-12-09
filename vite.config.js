import { defineConfig } from 'vite'
import react, { reactCompilerPreset } from '@vitejs/plugin-react'
import babel from '@rolldown/plugin-babel'
import tailwindcss from '@tailwindcss/vite'
import { brotherLpgPrecache } from './vite.brotherPrecache.js'

function serviceWorkerPreviewHeaders() {
  return {
    name: 'brother-lpg-sw-preview-headers',
    configurePreviewServer(server) {
      server.middlewares.use((req, res, next) => {
        const requestPath = String(req.url || '').split('?')[0];
        if (requestPath !== '/sw.js') {
          next();
          return;
        }
        const setHeader = res.setHeader.bind(res);
        res.setHeader = (name, value) => {
          if (String(name).toLowerCase() === 'etag') return undefined;
          return setHeader(name, value);
        };
        next();
      });
    },
  };
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    babel({ presets: [reactCompilerPreset()] }),
    tailwindcss(),
    brotherLpgPrecache(),
    serviceWorkerPreviewHeaders(),
  ],
  // server: {
  //   proxy: {
  //     '/api': {
  //       target: 'http://127.0.0.1:5051',
  //       changeOrigin: true,
  //       rewrite: (path) => path.replace(/^\/api/, ''),
  //     },
  //   },
  // },
})
