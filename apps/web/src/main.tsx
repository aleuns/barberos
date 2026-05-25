import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import './index.css';
import { AuthProvider } from './lib/auth';
import { NotificationsProvider } from './lib/notifications';
import { OnboardingProvider } from './lib/onboarding';
import { I18nProvider } from './shared/i18n/i18n';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <BrowserRouter>
      <I18nProvider>
        <AuthProvider>
          <NotificationsProvider>
            <OnboardingProvider>
              <App />
            </OnboardingProvider>
          </NotificationsProvider>
        </AuthProvider>
      </I18nProvider>
    </BrowserRouter>
  </React.StrictMode>,
);
