import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig, loadEnv} from 'vite';

export default defineConfig(({mode}) => {
  const env = loadEnv(mode, '.', '');
  return {
    plugins: [react(), tailwindcss()],
    define: {
      'process.env.GOOGLE_MAPS_PLATFORM_KEY': JSON.stringify(env.GOOGLE_MAPS_PLATFORM_KEY || env.VITE_GOOGLE_MAPS_API_KEY || ""),
    },
    resolve: {
      alias: {
        '@': path.resolve(__dirname, 'src'),
        '@design': path.resolve(__dirname, 'design'),
        '@ui': path.resolve(__dirname, 'src/ui'),
        '@core': path.resolve(__dirname, 'src/core'),
        '@server': path.resolve(__dirname, 'server'),
        '@ai': path.resolve(__dirname, 'ai'),
        '@lib': path.resolve(__dirname, 'lib'),
        '@pkg': path.resolve(__dirname, 'packages'),
        '@config': path.resolve(__dirname, 'config'),
        '~': path.resolve(__dirname, '.'),
      },
    },
    build: {
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (id.includes('/src/data/geoCityProfiles')) return 'data-geo';
            if (!id.includes('node_modules')) return undefined;
            if (id.includes('/react-dom/') || id.includes('/react/') || id.includes('/scheduler/')) {
              return 'vendor-react';
            }
            if (id.includes('firebase')) return 'vendor-firebase';
            if (id.includes('pdf-lib') || id.includes('@pdf-lib') || id.includes('pdfjs-dist')) {
              return 'vendor-pdf';
            }
            if (id.includes('mammoth') || id.includes('jszip')) return 'vendor-docx';
            if (id.includes('google-maps') || id.includes('@vis.gl')) return 'vendor-maps';
            if (id.includes('@google/genai')) return 'vendor-ai';
            if (id.includes('motion')) return 'vendor-motion';
            if (id.includes('lucide-react')) return 'vendor-icons';
            if (id.includes('date-fns')) return 'vendor-dates';
            if (id.includes('react-router')) return 'vendor-router';
            return undefined;
          },
        },
      },
    },
    optimizeDeps: {
      entries: ['index.html'],
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modifyâfile watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      watch: {
        ignored: [
          '**/dist/**',
          '**/tests/**',
          '**/server/**',
          '**/docs/**',
          '**/scripts/**',
          '**/.aistudio/**',
        ],
      },
    },
  };
});
