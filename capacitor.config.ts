// Capacitor Android & Play Store Packaging Configuration
// Run: npm run build && npx cap sync android && npx cap open android

const config = {
  appId: 'com.jaingasesagency.ems',
  appName: 'Jain Gases Agency',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
    cleartext: false,
  },
  android: {
    backgroundColor: '#0062E6',
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: false,
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 1800,
      backgroundColor: '#0062E6',
      androidSplashResourceName: 'splash',
      showSpinner: false,
    },
    StatusBar: {
      style: 'DARK',
      backgroundColor: '#0062E6',
    },
  },
};

export default config;
