/**
 * Gemeinsames Jest-Setup für die App-Tests (Projekt „app“, Preset jest-expo).
 * Native Module werden durch einfache In-Memory-Ersatzmodule ersetzt.
 */
/// <reference types="jest" />

// --- expo-secure-store: In-Memory ---
jest.mock('expo-secure-store', () => {
  const store = new Map<string, string>();
  return {
    __store: store,
    getItemAsync: jest.fn(async (key: string) => store.get(key) ?? null),
    setItemAsync: jest.fn(async (key: string, value: string) => {
      store.set(key, value);
    }),
    deleteItemAsync: jest.fn(async (key: string) => {
      store.delete(key);
    }),
    isAvailableAsync: jest.fn(async () => true),
  };
});

// --- AsyncStorage: offizieller Mock ---
jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

// --- Gerät ---
jest.mock('expo-device', () => ({
  deviceName: 'Test-Gerät',
  modelName: 'Test-Modell',
  designName: null,
  osName: 'TestOS',
}));

jest.mock('expo-haptics', () => ({
  impactAsync: jest.fn(async () => {}),
  notificationAsync: jest.fn(async () => {}),
  selectionAsync: jest.fn(async () => {}),
  ImpactFeedbackStyle: { Light: 'light', Medium: 'medium', Heavy: 'heavy' },
  NotificationFeedbackType: { Success: 'success', Warning: 'warning', Error: 'error' },
}));

// --- Audio / Dateien ---
jest.mock('expo-audio', () => {
  const player = {
    play: jest.fn(),
    pause: jest.fn(),
    seekTo: jest.fn(async () => {}),
    remove: jest.fn(),
    replace: jest.fn(),
    playing: false,
    currentTime: 0,
    duration: 0,
    isLoaded: true,
    playbackRate: 1,
    addListener: jest.fn(() => ({ remove: jest.fn() })),
  };
  const recorder = {
    prepareToRecordAsync: jest.fn(async () => {}),
    record: jest.fn(),
    pause: jest.fn(),
    stop: jest.fn(async () => {}),
    uri: 'file:///tmp/test-recording.m4a',
    isRecording: false,
    currentTime: 0,
    getStatus: jest.fn(() => ({ isRecording: false, durationMillis: 0, url: 'file:///tmp/test-recording.m4a' })),
  };
  return {
    __player: player,
    __recorder: recorder,
    createAudioPlayer: jest.fn(() => player),
    useAudioPlayer: jest.fn(() => player),
    useAudioPlayerStatus: jest.fn(() => ({ playing: false, currentTime: 0, duration: 0, isLoaded: true })),
    useAudioRecorder: jest.fn(() => recorder),
    useAudioRecorderState: jest.fn(() => ({ isRecording: false, durationMillis: 0, canRecord: true })),
    requestRecordingPermissionsAsync: jest.fn(async () => ({ granted: true, status: 'granted', canAskAgain: true })),
    getRecordingPermissionsAsync: jest.fn(async () => ({ granted: true, status: 'granted', canAskAgain: true })),
    setAudioModeAsync: jest.fn(async () => {}),
    setIsAudioActiveAsync: jest.fn(async () => {}),
    RecordingPresets: { HIGH_QUALITY: {}, LOW_QUALITY: {} },
  };
});

jest.mock('expo-file-system', () => ({
  documentDirectory: 'file:///documents/',
  cacheDirectory: 'file:///cache/',
  getInfoAsync: jest.fn(async () => ({ exists: true, size: 1024 })),
  deleteAsync: jest.fn(async () => {}),
  copyAsync: jest.fn(async () => {}),
  moveAsync: jest.fn(async () => {}),
  makeDirectoryAsync: jest.fn(async () => {}),
  File: class {
    uri: string;
    exists = true;
    size = 1024;
    constructor(...parts: unknown[]) {
      this.uri = parts.map(String).join('/');
    }
    delete() {}
  },
  Paths: { cache: 'file:///cache/', document: 'file:///documents/' },
}));

// --- Tastatur ---
jest.mock('react-native-keyboard-controller', () => require('react-native-keyboard-controller/jest'));

// --- Safe Area ---
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);

// --- FlashList: in den Tests ohne Liste; useLayoutState verhält sich dann wie useState ---
jest.mock('@shopify/flash-list', () => {
  const { useState } = require('react');
  return { useLayoutState: useState, useRecyclingState: useState };
});

// --- Sprache: Tests prüfen die deutschen Texte (Einstellung „Wie Gerät“ → Deutsch) ---
jest.mock('expo-localization', () => ({
  getLocales: () => [{ languageTag: 'de-DE', languageCode: 'de', regionCode: 'DE' }],
  useLocales: () => [{ languageTag: 'de-DE', languageCode: 'de', regionCode: 'DE' }],
}));
