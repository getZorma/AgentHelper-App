/** Global texts of the app in English (same structure as `de.ts`; short and friendly). */
import { MIN_SERVER_VERSION } from '@/api/version';
import { SERVER_URL_EXAMPLE } from '@/config';

import type { Strings } from './de';

export const en: Strings = {
  common: {
    appName: 'AgentHelper',
    back: 'Back',
    close: 'Close',
    cancel: 'Cancel',
    retry: 'Try again',
    loading: 'Loading …',
    jumpToEnd: 'Jump to the end',
  },

  api: {
    network: "Can't reach the server. Check your internet connection.",
    timeout: 'The server took too long to respond. Try again in a moment.',
    aborted: 'Cancelled.',
    invalidResponse: 'The server sent an unexpected response.',
    http: (status: number) => `That didn't work (error ${status}).`,
    audioUnreadable: "The recording couldn't be read.",
    sessionEnded: 'The session has ended.',
    profileFailed: "Couldn't load your profile.",
    androidDevice: 'Android device',
  },

  login: {
    title: 'Sign in',
    intro: "Connect the app to your company's AgentHelper.",

    serverLabel: 'Server address',
    serverHint: `e.g. ${SERVER_URL_EXAMPLE}`,
    usernameLabel: 'Email address',
    usernamePlaceholder: 'anna@company.com',
    passwordLabel: 'Password',
    showPassword: 'Show password',
    hidePassword: 'Hide password',
    submit: 'Sign in',
    credentialsNote: 'Your administrator gives you the address and your sign-in details.',
    demoOr: 'or',
    demo: 'Try without a server',
    demoHint: 'Demo with sample assistants. Everything stays on your device.',
    privacy: 'Privacy',

    serverChecking: 'Checking address …',
    serverFound: (version: string) => (version ? `Found AgentHelper ${version}` : 'Found AgentHelper'),
    insecure:
      'Unencrypted connection (http). Others on the network could read your password – use https if your server offers it.',
    sessionExpired: 'Your session has expired. Please sign in again.',

    errors: {
      serverRequired: 'Enter the address of your AgentHelper server.',
      serverInvalid: "That's not a valid address. It looks like this, for example: " + SERVER_URL_EXAMPLE,
      usernameRequired: 'Enter your email address.',
      passwordRequired: 'Enter your password.',

      unreachable: 'No server responds at this address. Check the spelling and your internet connection.',
      httpBlocked: 'On iPhone, http addresses are only allowed on the local network – use https.',
      notAgentHelper: 'AgentHelper is not running at this address. Ask your administrator for the right address.',
      appDisabled: 'App access is turned off on this server. Your administrator can turn it on in the dashboard.',
      appTooOld: 'The server is newer than this app. Update the app, then sign in.',
      serverTooOld: `The server is too old for this app. Your administrator needs to update it to version ${MIN_SERVER_VERSION} or later.`,

      invalidCredentials: 'Email address or password is incorrect.',
      rateLimited: 'Too many sign-in attempts. Wait a few minutes, then try again.',
      network: "The server can't be reached right now. Check your internet connection and try again.",
      timeout: 'The server took too long to respond. Try again in a moment.',
      unknown: "Sign-in didn't work. Please try again.",
    },
  },

  serverOutdated: {
    serverTitle: 'Server update needed',
    serverMessage: (version: string) =>
      `Your AgentHelper server${version ? ` (version ${version})` : ''} is too old for this app. Ask your administrator to update it to version ${MIN_SERVER_VERSION} or later. Until then, you can't use the app.`,
    appTitle: 'App update needed',
    appMessage: 'Your AgentHelper server is newer than this app. Update the app in the App Store or on Google Play.',
    recheck: 'Check again',
    logout: 'Sign out',
  },

  settings: {
    title: 'Settings',

    account: 'Account',
    signedInAs: (name: string, email: string) => `Signed in as ${name}, ${email}`,
    server: 'Server',
    demoServer: 'Demo mode (no server)',

    speech: 'Read aloud',
    autoPlayLabel: 'Read replies aloud',
    autoPlay: {
      off: { title: 'Off', description: 'You start reading aloud yourself – with the speaker button on a reply.' },
      voice: { title: 'When I speak', description: 'When you send a voice message, the assistant answers out loud.' },
      always: { title: 'Always', description: 'Every new reply is read aloud.' },
    },
    playbackRate: 'Reading speed',
    playbackRateOption: (rate: string) => `${rate}×`,
    playbackRateSpoken: (rate: string) => `${rate} times speed`,
    speechUnavailable: "Reading aloud isn't set up on this server. Your administrator can turn it on in the dashboard.",

    languageSection: 'Language',
    languageLabel: 'App language',
    languageOptions: { system: 'Device', de: 'Deutsch', en: 'English' },
    languageHint: "Agents' replies come from the server and may be in a different language.",

    input: 'Input',
    sendOnEnter: 'Send with Enter',
    sendOnEnterHint: 'Shift + Enter adds a new line.',

    about: 'About the app',
    version: 'Version',
    aiNotice: 'AI and your data',
    privacy: 'Privacy',
    help: 'Help',
    opensInBrowser: 'Opens in the browser',

    logout: 'Sign out',
    logoutTitle: 'Sign out?',
    logoutMessage: 'Your chat stays on the server. On this device, you will need to sign in again.',
    logoutCancel: 'Stay signed in',
    demoEnd: 'End demo',
    demoEndTitle: 'End demo?',
    demoEndMessage: 'The demo history will be deleted. Then you can sign in with your server.',
    demoEndCancel: 'Keep trying',
  },

  servers: {
    addTitle: 'Add server',
    addIntro: 'Sign in to another AgentHelper, e.g. for work and personal use. You can switch at the top of the chat.',
    reauthTitle: 'Sign in again',
    expiredAt: (label: string) => `Your session on “${label}” has expired. Please sign in again.`,
    nameLabel: 'Name (optional)',
    namePlaceholder: 'e.g. Work',
    nameHint: 'This is what the server is called in the app. Without a name, the address is shown.',
    limitReached: (max: number) => `You can't add more than ${max} servers. Sign out of one first.`,

    switchTitle: 'Switch to another server',
    switchTo: (label: string) => `Switch to ${label}`,
    reauthTitleList: 'Signed-out servers',
    reauthServerHint: "The address can't be changed when signing in again.",
    switchFailed: "Couldn't switch the server.",

    unsentTitle: 'Unsent messages',
    unsentMessage: 'Messages that have not been sent yet will be lost when you switch.',
    unsentConfirm: 'Switch',

    section: 'Servers',
    active: 'Active',
    expired: 'Signed out',
    demoHost: 'No server, only on this device',
    rowHint: 'Rename or sign out',
    add: 'Add server',
    name: 'Name',
    save: 'Save',
    reauth: 'Sign in again',
    signOut: 'Sign out',
    signOutTitle: (label: string) => `Sign out of “${label}”?`,
    signOutMessage: 'Your chat stays on the server. Your other servers stay signed in.',
    demoEndMessage: 'The demo history will be deleted. Your other servers stay signed in.',
    logoutActive: (label: string) => `Sign out of “${label}”`,
  },

  errors: {
    title: 'Something went wrong here',
    message: "The app couldn't show this page. Restart it if this happens often.",
    retry: 'Reload page',
  },
};
