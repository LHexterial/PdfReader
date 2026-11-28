import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'io.lexipdf.app',
  appName: 'LexiPDF',
  webDir: 'web-dist',
  server: {
    androidScheme: 'https',
  },
  android: {
    adjustMarginsForEdgeToEdge: 'auto',
  },
  plugins: {
    StatusBar: {
      overlaysWebView: false,
      style: 'LIGHT',
      backgroundColor: '#f4f3ef',
    },
    SplashScreen: {
      launchAutoHide: true,
      launchShowDuration: 250,
      backgroundColor: '#f4f3ef',
      showSpinner: false,
    },
    CapacitorHttp: {
      enabled: false,
    },
  },
};

export default config;
