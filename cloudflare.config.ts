export default {
  name: 'son-hai-nguyen-gioi',
  main: 'worker/index.ts',
  compatibilityDate: '2026-12-14',
  assets: {
    directory: 'dist',
    binding: 'ASSETS',
    htmlHandling: 'auto-trailing-slash',
    notFoundHandling: 'single-page-application',
  },
  observability: {
    enabled: true,
    traces: {
      enabled: true,
    },
  },
};
