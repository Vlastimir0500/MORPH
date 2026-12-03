import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
export default defineConfig({ base: '/MORPH/', plugins: [react()], test: { include: ['src/**/*.test.ts','scripts/**/*.test.ts','tests/**/*.test.ts'] } })
