import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.emsny.iptv',
  appName: 'Emsny-IpTv',
  webDir: 'dist',
  server: {
    iosScheme: 'capacitor',
    allowNavigation: ['*'],
  },
  ios: {
    contentInset: 'never',
    allowsLinkPreview: false,
    backgroundColor: '#121214',
    preferredContentMode: 'mobile',
  },
  plugins: {
    CapacitorHttp: {
      enabled: true,
    },
  },
};

export default config;
