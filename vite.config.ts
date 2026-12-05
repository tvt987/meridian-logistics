import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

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
          if (norm.includes('node_modules/three')) {
            return 'three';
          }
          if (norm.includes('node_modules/qrcode')) {
            return 'qrcode';
          }
          if (
            norm.includes('/src/graphics/') ||
            norm.includes('/src/engines/portSceneBuilder') ||
            norm.includes('/src/components/MaritimePort3DStage')
          ) {
            return 'graphics-aaa';
          }
          if (
            norm.includes('/src/components/MaritimeInspectorRail') ||
            norm.includes('/src/components/DeepStudioDrawer') ||
            norm.includes('/src/components/PortRerouteLab') ||
            norm.includes('/src/components/IncotermsChainLab') ||
            norm.includes('/src/components/Container3DPacker') ||
            norm.includes('/src/components/CustomsDutyCalculator') ||
            norm.includes('/src/components/FreightQuoteEngine') ||
            norm.includes('/src/components/WaybillTrackerSection') ||
            norm.includes('/src/components/ExceptionControlTower') ||
            norm.includes('/src/components/GlobalCorridorMap') ||
            norm.includes('/src/components/TradeDocStudio') ||
            norm.includes('/src/components/BillOfLadingPrint')
          ) {
            return 'workbench-deep';
          }
          if (norm.includes('/src/data/')) {
            return 'data';
          }
          if (norm.includes('/src/engines/') && !norm.includes('__tests__')) {
            return 'engines';
          }
          return undefined;
        },
      },
    },
  },
});
