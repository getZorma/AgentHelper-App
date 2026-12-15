import type { ExpoConfig } from 'expo/config';

import pkg from './package.json';

/**
 * Wird vom CI/CD gesetzt (siehe docs/release.md):
 *   APP_VERSION        Marketing-Version, z. B. "1.2.0" (Fallback: version aus package.json)
 *   APP_BUILD_NUMBER   fortlaufende Build-Nummer (iOS buildNumber / Android versionCode, Fallback 1)
 *   IOS_ALLOW_ARBITRARY_LOADS=1  optional: NSAllowsArbitraryLoads (siehe docs/store-listing.md, Abschnitt ATS)
 */
const version = process.env.APP_VERSION?.trim() || pkg.version;
const buildNumber = Math.max(1, Number.parseInt(process.env.APP_BUILD_NUMBER ?? '', 10) || 1);
const allowArbitraryLoads = process.env.IOS_ALLOW_ARBITRARY_LOADS === '1';

const BRAND = '#4f46e5';

const config: ExpoConfig = {
  name: 'AgentHelper',
  slug: 'agenthelper',
  scheme: 'agenthelper',
  version,
  // Android kann Telefon/Tablet nicht getrennt sperren → keine Sperre; iOS-Telefon wird per infoPlist auf Hochformat gesetzt.
  orientation: 'default',
  icon: './assets/images/icon.png',
  userInterfaceStyle: 'automatic',
  // Deutsch + Englisch; Systemdialog-Texte kommen aus assets/locales.
  locales: {
    de: './assets/locales/de.json',
    en: './assets/locales/en.json',
  },
  ios: {
    bundleIdentifier: 'com.zorma.agenthelper',
    buildNumber: String(buildNumber),
    supportsTablet: true,
    infoPlist: {
      // Nur HTTPS/TLS des Systems (URLSession), keine eigene Kryptografie → keine Export-Dokumente nötig.
      ITSAppUsesNonExemptEncryption: false,
      CFBundleDevelopmentRegion: 'de',
      CFBundleLocalizations: ['de', 'en'],
      // Telefon: nur Hochformat; iPad: alle Ausrichtungen.
      UIRequiresFullScreen: false,
      UISupportedInterfaceOrientations: ['UIInterfaceOrientationPortrait'],
      'UISupportedInterfaceOrientations~ipad': [
        'UIInterfaceOrientationPortrait',
        'UIInterfaceOrientationPortraitUpsideDown',
        'UIInterfaceOrientationLandscapeLeft',
        'UIInterfaceOrientationLandscapeRight',
      ],
      // Server-Adresse gibt die Person selbst ein: HTTPS ist Standard, http nur im lokalen Netz.
      NSAppTransportSecurity: allowArbitraryLoads
        ? { NSAllowsArbitraryLoads: true, NSAllowsLocalNetworking: true }
        : { NSAllowsLocalNetworking: true },
      // Text für die „Lokales Netzwerk“-Abfrage kommt aus assets/locales (NSLocalNetworkUsageDescription).
      NSLocalNetworkUsageDescription:
        'AgentHelper verbindet sich mit dem AgentHelper-Server deines Unternehmens. Steht dieser in deinem lokalen Netzwerk, braucht die App dafür den Zugriff.',
    },
    privacyManifests: {
      // Die App verfolgt nicht und sammelt selbst nichts; Daten gehen nur an den Server des Unternehmens.
      NSPrivacyTracking: false,
      NSPrivacyTrackingDomains: [],
      NSPrivacyCollectedDataTypes: [],
      // Required-Reason-APIs der App und der eingesetzten Expo-/RN-Pakete (AsyncStorage, SecureStore,
      // expo-file-system, React Native).
      NSPrivacyAccessedAPITypes: [
        { NSPrivacyAccessedAPIType: 'NSPrivacyAccessedAPICategoryUserDefaults', NSPrivacyAccessedAPITypeReasons: ['CA92.1'] },
        { NSPrivacyAccessedAPIType: 'NSPrivacyAccessedAPICategoryFileTimestamp', NSPrivacyAccessedAPITypeReasons: ['C617.1'] },
        { NSPrivacyAccessedAPIType: 'NSPrivacyAccessedAPICategorySystemBootTime', NSPrivacyAccessedAPITypeReasons: ['35F9.1'] },
        { NSPrivacyAccessedAPIType: 'NSPrivacyAccessedAPICategoryDiskSpace', NSPrivacyAccessedAPITypeReasons: ['E174.1'] },
      ],
    },
  },
  android: {
    package: 'com.zorma.agenthelper',
    versionCode: buildNumber,
    adaptiveIcon: {
      foregroundImage: './assets/images/android-icon-foreground.png',
      backgroundImage: './assets/images/android-icon-background.png',
      monochromeImage: './assets/images/android-icon-monochrome.png',
      backgroundColor: BRAND,
    },
    predictiveBackGestureEnabled: false,
    // Token liegt im SecureStore; keine Cloud-/Geräte-Backups der App-Daten.
    allowBackup: false,
    // Nicht benötigte Berechtigungen, die Pakete mitbringen (nach Prebuild geprüft).
    blockedPermissions: [
      'android.permission.READ_EXTERNAL_STORAGE',
      'android.permission.WRITE_EXTERNAL_STORAGE',
      'android.permission.SYSTEM_ALERT_WINDOW',
    ],
  },
  web: {
    output: 'single',
    favicon: './assets/images/favicon.png',
  },
  plugins: [
    'expo-router',
    [
      'expo-splash-screen',
      {
        image: './assets/images/splash-icon.png',
        imageWidth: 132,
        backgroundColor: BRAND,
        resizeMode: 'contain',
        dark: { image: './assets/images/splash-icon.png', backgroundColor: '#1e1b4b' },
      },
    ],
    [
      'expo-audio',
      {
        microphonePermission:
          'AgentHelper nutzt das Mikrofon nur, wenn du eine Sprachnachricht, ein Diktat oder eine Audioaufnahme startest. Die Aufnahme wird an den Server deines Unternehmens gesendet.',
        // Android: RECORD_AUDIO (+ MODIFY_AUDIO_SETTINGS).
        recordAudioAndroid: true,
        // Aufnahme läuft bei gesperrtem Bildschirm/im Hintergrund weiter:
        //  iOS     UIBackgroundModes: audio
        //  Android Foreground-Service „microphone“ (AudioRecordingService) + FOREGROUND_SERVICE,
        //          FOREGROUND_SERVICE_MICROPHONE, POST_NOTIFICATIONS (Benachrichtigung während der Aufnahme).
        enableBackgroundRecording: true,
        // Kein Medien-Foreground-Service (spart die Play-Console-Erklärung „mediaPlayback“); Vorlesen läuft in der App.
        enableBackgroundPlayback: false,
      },
    ],
    // Kein Face-ID-Zugriff nötig → keine NSFaceIDUsageDescription.
    ['expo-secure-store', { faceIDPermission: false }],
    'expo-localization',
    [
      'expo-build-properties',
      {
        android: {
          // Android 9+ blockiert Klartext-HTTP standardmäßig. Server liegen oft im Firmennetz ohne TLS,
          // die Adresse gibt die Person selbst ein → http muss funktionieren. HTTPS bleibt Standard in der App.
          usesCleartextTraffic: true,
        },
      },
    ],
  ],
  experiments: {
    typedRoutes: true,
    reactCompiler: true,
  },
};

export default config;
