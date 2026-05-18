const detectedAppEnv = import.meta.env.VITE_APP_ENV;

export const appEnv = detectedAppEnv === 'development'
  || detectedAppEnv === 'staging'
  || detectedAppEnv === 'demo'
  || detectedAppEnv === 'production'
  ? detectedAppEnv
  : import.meta.env.DEV
    ? 'development'
    : 'production';

export const smokeLoginEnabled = import.meta.env.VITE_ENABLE_SMOKE_LOGIN === 'true'
  && (appEnv === 'development' || appEnv === 'staging');

export const publicDemoLoginEnabled = import.meta.env.VITE_ENABLE_PUBLIC_DEMO_LOGIN === 'true'
  && appEnv === 'demo';