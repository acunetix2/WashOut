import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// The portal and the API share one address, so the sign-in cookie never crosses sites. In production the web server does the same.
const target = process.env.API_ORIGIN ?? 'http://localhost:4000';
const proxy = { '/v1': target, '/media': target };
export default defineConfig({ plugins: [react()], server: { port: 5174, strictPort: true, proxy }, preview: { port: 5174, proxy } });
