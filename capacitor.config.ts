import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.emsny.iptv',
  appName: 'Emsny-IpTv',
  webDir: 'dist',
  server: {
    iosScheme: 'capacitor',
    androidScheme: 'http',
    cleartext: true,
    allowNavigation: ['*'],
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
  },
  plugins: {
    CapacitorHttp: {
      enabled: true,
    },
  },
};

export default config;
