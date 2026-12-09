import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import basicSsl from '@vitejs/plugin-basic-ssl'

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  // 📱 `pnpm dev:phone` → test on a real phone over the same Wi-Fi.
  // Phones need https for the microphone, and can't reach the Mac's "localhost",
  // so: self-signed https + listen on the Wi-Fi address + forward /api → the API.
  const phone = mode === 'phone'

  return {
    plugins: [react(), ...(phone ? [basicSsl()] : [])],
    server: phone
      ? {
          host: true, // listen on the Wi-Fi address too, not only localhost
          port: 5174, // next to the normal dev server (5173)
          proxy: {
            '/api': {
              target: 'http://localhost:8080',
              rewrite: (path) => path.replace(/^\/api/, ''),
              // the browser's Origin is https://<wifi-ip>:5174 → drop it, so the API sees
              // a same-machine call (CORS stays strict for everything else)
              configure: (proxy) => {
                proxy.on('proxyReq', (req) => req.removeHeader('origin'))
              },
            },
          },
        }
      : undefined,
  }
})
