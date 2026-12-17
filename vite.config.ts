import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { loadEnv } from 'vite'
import { defineConfig } from 'vitest/config'

export default defineConfig(({ mode }) => {
  // The Stratz token stays on this machine: the browser calls /api/stratz and the local
  // server adds the token before forwarding the request.
  const token = loadEnv(mode, process.cwd(), '').STRATZ_TOKEN?.trim()
  const proxy = token
    ? {
        '/api/stratz': {
          target: 'https://api.stratz.com',
          changeOrigin: true,
          rewrite: () => '/graphql',
          headers: { authorization: `Bearer ${token}`, 'user-agent': 'STRATZ_API' },
        },
      }
    : undefined

  return {
    plugins: [react(), tailwindcss()],
    server: { proxy },
    preview: { proxy },
    test: {
      include: ['src/**/*.test.ts'],
    },
  }
})
