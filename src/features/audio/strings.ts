/** Texte der Audio-Funktionen (Du-Form, kurz und freundlich) – Deutsch und Englisch. */
import { localized, useLocalized, type Localized } from '@/i18n/language';

const de = {
  // Mikrofon im Eingabefeld
  micLabel: 'Diktieren oder Sprachnachricht',
  micHint: 'Tippen zum Diktieren. Gedrückt halten für eine Sprachnachricht.',
  micActionVoice: 'Sprachnachricht aufnehmen',
  micUnavailable: 'Spracherkennung ist auf dem Server nicht eingerichtet.',
  micBusy: 'Gerade läuft schon eine Aufnahme.',
  holdHint: 'Zum Aufnehmen gedrückt halten',
  slideToCancel: 'Zum Abbrechen nach links wischen',
  releaseToCancel: 'Loslassen zum Abbrechen',
  dictating: 'Ich höre zu …',
  dictationStop: 'Diktat beenden',
  dictationCancel: 'Diktat verwerfen',
  voiceLockedSend: 'Sprachnachricht senden',
  voiceLockedCancel: 'Sprachnachricht verwerfen',
  transcribing: 'Wird erkannt …',
  nothingRecognized: 'Ich konnte nichts verstehen. Versuch es noch einmal.',
  tooShort: 'Das war zu kurz.',
  voiceSendFailed: 'Die Sprachnachricht konnte nicht gesendet werden.',
  transcribeFailed: 'Die Spracherkennung hat nicht geklappt.',

  // Berechtigung
  permissionTitle: 'Mikrofon erlauben',
  permissionExplain:
    'Damit du mit dem Assistenten sprechen kannst, braucht AgentHelper dein Mikrofon. Aufnahmen gehen nur an deinen AgentHelper-Server.',
  permissionContinue: 'Weiter',
  permissionCancel: 'Nicht jetzt',
  permissionDeniedTitle: 'Kein Zugriff aufs Mikrofon',
  permissionDenied:
    'Ohne Mikrofon kann ich dich nicht hören. Du kannst den Zugriff in den Einstellungen deines Geräts erlauben.',
  permissionOpenSettings: 'Einstellungen öffnen',
  ok: 'OK',

  // Aufnahme allgemein
  recordStartFailed: 'Die Aufnahme konnte nicht gestartet werden.',
  recordFailed: 'Bei der Aufnahme ist etwas schiefgelaufen.',
  limitReached: (max: string) => `Die maximale Länge von ${max} ist erreicht – die Aufnahme wurde beendet.`,
  sizeReached: 'Die Aufnahme ist so groß, wie der Server erlaubt – sie wurde beendet.',
  interrupted: 'Aufnahme unterbrochen',
  interruptedHint: 'Ein Anruf oder eine andere App hat die Aufnahme pausiert. Tippe auf Fortsetzen.',

  // Lange Aufnahme (record.tsx)
  recordTitle: 'Aufnahme',
  recordClose: 'Schließen',
  recordIntro:
    'Nimm eine Besprechung, einen Gedanken oder eine längere Notiz auf. Der Assistent bekommt das Transkript und kümmert sich darum.',
  recordBackgroundHint: 'Die Aufnahme läuft weiter, wenn du den Bildschirm sperrst.',
  recordMax: (max: string) => `Höchstens ${max}`,
  recordStart: 'Aufnahme starten',
  recordPause: 'Pausieren',
  recordResume: 'Fortsetzen',
  recordStop: 'Beenden',
  recordRecording: 'Aufnahme läuft',
  recordPaused: 'Pausiert',
  recordReady: 'Aufnahme fertig',
  recordPreview: 'Anhören',
  recordPreviewPause: 'Anhören pausieren',
  noteLabel: 'Was soll damit passieren?',
  notePlaceholder: 'z. B. „Fass das bitte zusammen und schreib mir die Aufgaben raus.“ (optional)',
  recordSend: 'Senden',
  recordDiscard: 'Verwerfen',
  recordSending: 'Wird hochgeladen und verarbeitet …',
  recordSendingHint: 'Das kann bei langen Aufnahmen ein paar Minuten dauern. Du kannst die App solange offen lassen.',
  recordSendFailed: 'Die Aufnahme konnte nicht gesendet werden.',
  recordRetry: 'Erneut senden',
  recordSaveForLater: 'Später senden',
  recordSavedHint: 'Die Aufnahme ist auf diesem Gerät gespeichert. Mit „Später senden“ findest du sie hier unter „Noch nicht gesendet“.',
  recordSavedNotice: 'Gespeichert. Du kannst die Aufnahme später von hier aus senden.',
  recordSaveFailed: 'Die Aufnahme konnte nicht gespeichert werden.',
  savedTitle: 'Noch nicht gesendet',
  savedHint: 'Diese Aufnahmen liegen nur auf diesem Gerät, bis du sie sendest.',
  savedSend: 'Aufnahme senden',
  savedDelete: 'Aufnahme löschen',
  savedCount: (n: number) => (n === 1 ? '1 Aufnahme noch nicht gesendet' : `${n} Aufnahmen noch nicht gesendet`),
  savedLogoutWarning: (n: number) =>
    n === 1
      ? 'Achtung: Eine noch nicht gesendete Aufnahme wird dabei gelöscht.'
      : `Achtung: ${n} noch nicht gesendete Aufnahmen werden dabei gelöscht.`,
  discardTitle: 'Aufnahme verwerfen?',
  discardMessage: 'Die Aufnahme wird gelöscht und nicht gesendet.',
  discardConfirm: 'Verwerfen',
  discardKeep: 'Behalten',
  closeWhileRecordingTitle: 'Aufnahme beenden?',
  closeWhileRecordingMessage: 'Die laufende Aufnahme wird gelöscht.',

  // Wiedergabe
  play: 'Abspielen',
  pause: 'Pausieren',
  audioLoadFailed: 'Die Aufnahme konnte nicht geladen werden.',
  voiceMessage: 'Sprachnachricht',
  recording: 'Aufnahme',
  speak: 'Vorlesen',
  speakStop: 'Vorlesen stoppen',
  speakLoading: 'Wird geladen',
  speakFailed: 'Vorlesen hat nicht geklappt.',
  speechNotConfigured: 'Sprachausgabe ist auf dem Server nicht eingerichtet.',
  lockScreenTitle: 'Antwort von AgentHelper',
  lockScreenArtist: 'AgentHelper',
  playbackFailed: 'Die Wiedergabe hat nicht geklappt.',
};

export type AudioStrings = typeof de;

const en: AudioStrings = {
  // Microphone in the input field
  micLabel: 'Dictate or voice message',
  micHint: 'Tap to dictate. Hold for a voice message.',
  micActionVoice: 'Record voice message',
  micUnavailable: 'Speech recognition isn’t set up on the server.',
  micBusy: 'A recording is already running.',
  holdHint: 'Hold to record',
  slideToCancel: 'Slide left to cancel',
  releaseToCancel: 'Release to cancel',
  dictating: 'Listening …',
  dictationStop: 'Stop dictation',
  dictationCancel: 'Discard dictation',
  voiceLockedSend: 'Send voice message',
  voiceLockedCancel: 'Discard voice message',
  transcribing: 'Recognizing …',
  nothingRecognized: 'I couldn’t understand anything. Please try again.',
  tooShort: 'That was too short.',
  voiceSendFailed: 'The voice message couldn’t be sent.',
  transcribeFailed: 'Speech recognition didn’t work.',

  // Permission
  permissionTitle: 'Allow microphone',
  permissionExplain:
    'To talk to the assistant, AgentHelper needs your microphone. Recordings only go to your AgentHelper server.',
  permissionContinue: 'Continue',
  permissionCancel: 'Not now',
  permissionDeniedTitle: 'No microphone access',
  permissionDenied: 'Without the microphone I can’t hear you. You can allow access in your device settings.',
  permissionOpenSettings: 'Open settings',
  ok: 'OK',

  // Recording in general
  recordStartFailed: 'The recording couldn’t be started.',
  recordFailed: 'Something went wrong with the recording.',
  limitReached: (max: string) => `The maximum length of ${max} has been reached – the recording was stopped.`,
  sizeReached: 'The recording has reached the size the server allows – it was stopped.',
  interrupted: 'Recording interrupted',
  interruptedHint: 'A call or another app paused the recording. Tap Resume.',

  // Long recording (record.tsx)
  recordTitle: 'Recording',
  recordClose: 'Close',
  recordIntro:
    'Record a meeting, a thought or a longer note. The assistant gets the transcript and takes care of it.',
  recordBackgroundHint: 'Recording continues when you lock the screen.',
  recordMax: (max: string) => `Up to ${max}`,
  recordStart: 'Start recording',
  recordPause: 'Pause',
  recordResume: 'Resume',
  recordStop: 'Stop',
  recordRecording: 'Recording',
  recordPaused: 'Paused',
  recordReady: 'Recording finished',
  recordPreview: 'Listen',
  recordPreviewPause: 'Pause listening',
  noteLabel: 'What should happen with it?',
  notePlaceholder: 'e.g. “Please summarize this and list the tasks.” (optional)',
  recordSend: 'Send',
  recordDiscard: 'Discard',
  recordSending: 'Uploading and processing …',
  recordSendingHint: 'With long recordings this can take a few minutes. You can keep the app open meanwhile.',
  recordSendFailed: 'The recording couldn’t be sent.',
  recordRetry: 'Send again',
  recordSaveForLater: 'Send later',
  recordSavedHint: 'The recording is saved on this device. With “Send later” you’ll find it here under “Not sent yet”.',
  recordSavedNotice: 'Saved. You can send the recording from here later.',
  recordSaveFailed: 'The recording couldn’t be saved.',
  savedTitle: 'Not sent yet',
  savedHint: 'These recordings are only on this device until you send them.',
  savedSend: 'Send recording',
  savedDelete: 'Delete recording',
  savedCount: (n: number) => (n === 1 ? '1 recording not sent yet' : `${n} recordings not sent yet`),
  savedLogoutWarning: (n: number) =>
    n === 1
      ? 'Careful: one recording that hasn’t been sent yet will be deleted.'
      : `Careful: ${n} recordings that haven’t been sent yet will be deleted.`,
  discardTitle: 'Discard recording?',
  discardMessage: 'The recording will be deleted and not sent.',
  discardConfirm: 'Discard',
  discardKeep: 'Keep',
  closeWhileRecordingTitle: 'Stop recording?',
  closeWhileRecordingMessage: 'The current recording will be deleted.',

  // Playback
  play: 'Play',
  pause: 'Pause',
  audioLoadFailed: 'The recording couldn’t be loaded.',
  voiceMessage: 'Voice message',
  recording: 'Recording',
  speak: 'Read aloud',
  speakStop: 'Stop reading aloud',
  speakLoading: 'Loading',
  speakFailed: 'Reading aloud didn’t work.',
  speechNotConfigured: 'Speech output isn’t set up on the server.',
  lockScreenTitle: 'Reply from AgentHelper',
  lockScreenArtist: 'AgentHelper',
  playbackFailed: 'Playback didn’t work.',
};

export const audioTexts: Localized<AudioStrings> = { de, en };

/** Texte in der aktuellen Sprache (Komponenten; rendert bei Sprachwechsel neu). */
export const useAudioStrings = () => useLocalized(audioTexts);

/** Texte in der aktuellen Sprache außerhalb von React – beim Aufruf auflösen, nie auf Modulebene. */
export const audioStrings = () => localized(audioTexts);
