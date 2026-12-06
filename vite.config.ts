import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

/**
 * Heavy 3D, post-processing, documentation, QR/PDF, and secondary workbench chunks
 * that must NEVER be eagerly preloaded at T=0 in dist/index.html.
 */
const DEFERRED_PRELOAD_CHUNK_RE =
  /(?:^|\/)(?:three|three-post|stage-3d|inspector-rail|ProjectDocsDrawer|DeepStudioDrawer|TradeDocStudio|BillOfLadingPrint|PortRerouteLab|IncotermsChainLab|Container3DPacker|CustomsDutyCalculator|FreightQuoteEngine|WaybillTrackerSection|ExceptionControlTower|GlobalCorridorMap|VietQrModal|qrcode|waybillEngine|QrSvg)[-.]/i;

export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss()],
  server: {
    proxy: {
      '/api': {
        target: 'http://localhost:5090',
        changeOrigin: true,
      },
      '/health': {
        target: 'http://localhost:5090',
        changeOrigin: true,
      },
    },
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
    target: 'es2022',
    chunkSizeWarningLimit: 650,
    modulePreload: {
      polyfill: true,
      resolveDependencies(_filename, deps) {
        return deps.filter((dep) => !DEFERRED_PRELOAD_CHUNK_RE.test(dep));
      },
    },
    rollupOptions: {
      output: {
        manualChunks(id) {
          const norm = id.replace(/\\/g, '/');
          if (
            norm.includes('node_modules/react/') ||
            norm.includes('node_modules/react-dom/') ||
            norm.includes('node_modules/scheduler/')
          ) {
            return 'react';
          }
          // Pin tiny shared entry utilities into a lean ~25 KB core chunk so Rollup
          // never hoists them into stage-3d or inspector-rail (prevents T=0 static import of three.js!)
          if (
            norm.includes('preload-helper') ||
            norm.includes('/src/components/Icons') ||
            norm.includes('/src/components/StudioShortcutLegend') ||
            norm.includes('/src/engines/maritimePort3dEngine') ||
            norm.includes('/src/engines/apiClient') ||
            norm.includes('/src/engines/wave9Studio')
          ) {
            return 'core';
          }
          if (norm.includes('node_modules/three/examples/jsm/postprocessing/')) {
            return 'three-post';
          }
          if (norm.includes('node_modules/three/')) {
            return 'three';
          }
          if (norm.includes('node_modules/qrcode')) {
            return 'qrcode';
          }
          if (
            norm.includes('/src/graphics/') ||
            norm.includes('/src/engines/portSceneBuilder') ||
            norm.includes('/src/engines/livingPortActors') ||
            norm.includes('/src/engines/portActivityDirector') ||
            norm.includes('/src/engines/maritimeAudioFoley') ||
            norm.includes('/src/components/MaritimePort3DStage')
          ) {
            return 'stage-3d';
          }
          if (norm.includes('/src/components/MaritimeInspectorRail')) {
            return 'inspector-rail';
          }
          return undefined;
        },
      },
    },
  },
});
