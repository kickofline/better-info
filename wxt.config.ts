import { defineConfig } from 'wxt';

const isDev = process.env.NODE_ENV !== 'production';

const hostPermissions = [
  'https://info.obu.edu/*',
  ...(isDev ? ['http://localhost:4173/*', 'http://127.0.0.1:4173/*'] : []),
];

export default defineConfig({
  srcDir: 'src',
  extensionApi: 'chrome',
  vite: () => ({
    esbuild: {
      jsx: 'automatic',
      jsxImportSource: 'preact',
    },
    resolve: {
      alias: {
        react: 'preact/compat',
        'react-dom': 'preact/compat',
      },
    },
  }),
  manifest: ({ browser }) => ({
    name: 'Better INFO',
    short_name: 'Better INFO',
    description:
      'Rebuilds OBU INFO (info.obu.edu) with a dashboard, weekly schedule with .ics export, and an interactive degree plan builder.',
    version: '0.1.0',
    permissions: ['storage'],
    host_permissions: hostPermissions,
    web_accessible_resources: [
      {
        resources: ['data/*.json'],
        matches: hostPermissions,
      },
    ],
    ...(browser === 'firefox'
      ? {
          browser_specific_settings: {
            gecko: {
              id: 'better-info@drewdettmer.com',
              strict_min_version: '127.0',
            },
          },
        }
      : {}),
  }),
});
