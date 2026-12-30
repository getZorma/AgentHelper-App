/**
 * Audio-Funktionen der App: Diktat, Sprachnachricht, lange Aufnahme, Wiedergabe und Vorlesen.
 * Verbindliche Exporte laut AGENTS.md: ComposerMic, MessageAudio, SpeakButton, maybeAutoPlay.
 */
export { ComposerMic } from './ComposerMic';
export type { ComposerMicProps } from './ComposerMic';
export { MessageAudio } from './MessageAudio';
export type { MessageAudioProps } from './MessageAudio';
export { SpeakButton } from './SpeakButton';
export type { SpeakButtonProps } from './SpeakButton';
export { maybeAutoPlay, speakMessage, toggleSpeak, loadSpeech, speechKey } from './speech';

// Zusätzlich (z. B. für „Erneut senden“ im Chat, Abmelden, späteren Gesprächsmodus)
export { retryAudioPending, sendAudioMessage, sendSavedRecording } from './send';
export { forgetSavedRecordings, removeSavedRecording, savedRecording, useSavedRecordingCount, useSavedRecordings } from './saved';
export type { SavedRecording } from './saved';
export { clearAudioCache } from './reset';
export { play, pause, resume, stop as stopPlayback, usePlayback, usePlaybackStore } from './playback';
export type { PlaybackPhase, PlayOutcome, PlayRequest } from './playback';
export { useRecorder, useAudioFeatures } from './useRecorder';
export type { Recorder, RecorderOptions, RecordingResult, AutoStopReason } from './useRecorder';
export { Waveform } from './Waveform';
export { formatDuration } from './format';
