import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const testingMode =
    mode === 'development' &&
    (env.TESTING_MODE === 'true' || env.VITE_TESTING_MODE === 'true');

  return {
    plugins: [react()],
    define: {
      __APP_TESTING_MODE__: JSON.stringify(testingMode),
    },
    server: {
      port: 5173,
      host: true,
    },
  };
});
