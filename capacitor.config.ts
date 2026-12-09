import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.emsny.iptv',
  appName: 'Emsny-IpTv',
  webDir: 'dist',
  server: {
    iosScheme: 'capacitor',
    androidScheme: 'http',
    cleartext: true,
  },
  ios: {
    contentInset: 'never',
    allowsLinkPreview: false,
    backgroundColor: '#121214',
    preferredContentMode: 'mobile',
  },
  android: {
    allowMixedContent: true,
    backgroundColor: '#121214',
    useLegacyBridge: true,
    resolveServiceWorkerRequests: false,
  },
  plugins: {
    CapacitorHttp: {
      enabled: false,
    },
    SystemBars: {
      insetsHandling: 'disable',
    },
  },
};

export default config;
