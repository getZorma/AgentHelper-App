// Erzeugt von tools/generate-demo-speech.ts – nicht von Hand bearbeiten.
import type { DemoLanguage, DemoReplyKey } from './content';

/** Sprachausgabe der Beispielantworten je Sprache (Asset-Module für expo-audio). */
export const DEMO_SPEECH: Record<DemoLanguage, Record<DemoReplyKey, number>> = {
  de: {
    a_intro: require('@/assets/demo/a_intro.mp3'),
    a_urlaub: require('@/assets/demo/a_urlaub.mp3'),
    a_homeoffice: require('@/assets/demo/a_homeoffice.mp3'),
    a_reise: require('@/assets/demo/a_reise.mp3'),
    a_reminder: require('@/assets/demo/a_reminder.mp3'),
    a_fallback: require('@/assets/demo/a_fallback.mp3'),
    i_intro: require('@/assets/demo/i_intro.mp3'),
    i_vpn: require('@/assets/demo/i_vpn.mp3'),
    i_password: require('@/assets/demo/i_password.mp3'),
    i_restart: require('@/assets/demo/i_restart.mp3'),
    i_restart_done: require('@/assets/demo/i_restart_done.mp3'),
    i_fallback: require('@/assets/demo/i_fallback.mp3'),
    p_intro: require('@/assets/demo/p_intro.mp3'),
    p_note: require('@/assets/demo/p_note.mp3'),
    p_summary: require('@/assets/demo/p_summary.mp3'),
  },
  en: {
    a_intro: require('@/assets/demo/en/a_intro.mp3'),
    a_urlaub: require('@/assets/demo/en/a_urlaub.mp3'),
    a_homeoffice: require('@/assets/demo/en/a_homeoffice.mp3'),
    a_reise: require('@/assets/demo/en/a_reise.mp3'),
    a_reminder: require('@/assets/demo/en/a_reminder.mp3'),
    a_fallback: require('@/assets/demo/en/a_fallback.mp3'),
    i_intro: require('@/assets/demo/en/i_intro.mp3'),
    i_vpn: require('@/assets/demo/en/i_vpn.mp3'),
    i_password: require('@/assets/demo/en/i_password.mp3'),
    i_restart: require('@/assets/demo/en/i_restart.mp3'),
    i_restart_done: require('@/assets/demo/en/i_restart_done.mp3'),
    i_fallback: require('@/assets/demo/en/i_fallback.mp3'),
    p_intro: require('@/assets/demo/en/p_intro.mp3'),
    p_note: require('@/assets/demo/en/p_note.mp3'),
    p_summary: require('@/assets/demo/en/p_summary.mp3'),
  },
};
