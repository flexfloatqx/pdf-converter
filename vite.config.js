import { defineConfig } from 'vite';
import { resolve } from 'node:path';
import { viteStaticCopy } from 'vite-plugin-static-copy';

export default defineConfig({
  base: './',
  plugins: [
    viteStaticCopy({
      targets: ['cmaps', 'iccs', 'standard_fonts', 'wasm'].map(directory => ({
        src: 'node_modules/pdfjs-dist/' + directory,
        dest: 'pdfjs',
      })),
    }),
  ],
  build: {
    rollupOptions: {
      input: {
        home: resolve(import.meta.dirname, 'index.html'),
        app: resolve(import.meta.dirname, 'pdf.html'),
      },
    },
  },
});
