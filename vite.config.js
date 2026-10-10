import { defineConfig } from 'vite';

// base: './' 让 dist/ 里的资源都用相对路径，压成 zip 传 itch.io 后路径不会错
export default defineConfig({
  base: './',
  build: {
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 2000,
  },
});
