import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'
import { assistantApi } from './server/assistant.ts'

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  // Non-VITE_ vars stay on the server; the Gemini key never reaches the browser.
  const env = loadEnv(mode, process.cwd(), '')
  return {
    plugins: [
      react(),
      tailwindcss(),
      assistantApi({
        apiKey: env.GEMINI_API_KEY || undefined,
        // Comma-separated, tried in order: e.g. GEMINI_MODEL=gemini-3.8-flash,gemini-flash-lite-latest
        models: (env.GEMINI_MODEL || 'gemini-3.8-flash,gemini-flash-lite-latest')
          .split(',')
          .map((m) => m.trim())
          .filter(Boolean),
      }),
    ],
  }
})
