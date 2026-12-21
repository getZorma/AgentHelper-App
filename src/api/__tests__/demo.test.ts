import { createDemoClient, isDemoClient } from '../demo/client';
import { DEMO_REPLIES, demoReplyFor } from '../demo/content';
import { DEMO_SPEECH } from '../demo/speech';
import { usePreferences } from '@/state/preferences';

// Assets sind im Test sonst alle gleich (1) – eindeutige Nummern je Sprache und Key, damit die Zuordnung prüfbar ist.
jest.mock('../demo/speech', () => {
  const { DEMO_REPLIES: replies } = jest.requireActual('../demo/content');
  const keys = Object.keys(replies.de);
  return {
    DEMO_SPEECH: {
      de: Object.fromEntries(keys.map((k, i) => [k, 100 + i])),
      en: Object.fromEntries(keys.map((k, i) => [k, 200 + i])),
    },
  };
});

jest.useFakeTimers();

async function settle<T>(p: Promise<T>): Promise<T> {
  await jest.runAllTimersAsync();
  return p;
}

afterEach(() => usePreferences.getState().set({ language: 'system' }));

describe('Demo-Client', () => {
  it('hat drei Agenten, startet beim Assistenten und kann vorlesen', async () => {
    const api = createDemoClient();
    expect(isDemoClient(api)).toBe(true);
    const me = await api.me();
    expect(me.agents.map((a) => a.slug)).toEqual(['assistent', 'it-support', 'protokoll']);
    expect(me.currentAgent?.slug).toBe('assistent');
    expect(me.features.textToSpeech).toBe(true);
    expect((await api.listMessages()).messages).toEqual([]);
  });

  it('beantwortet Fragen passend, idempotent über die clientId, mit Sprachausgabe', async () => {
    const api = createDemoClient();
    const r = await settle(api.sendMessage({ text: 'Wie beantrage ich Urlaub?', clientId: 'c1' }));
    expect(r.userMessage.clientId).toBe('c1');
    expect(r.replies).toHaveLength(1);
    expect(r.replies[0].text).toBe(DEMO_REPLIES.de.a_urlaub.text);
    expect(r.replies[0].agent?.slug).toBe('assistent');
    expect(api.speechAsset(r.replies[0].id)).toBe(DEMO_SPEECH.de.a_urlaub);

    const again = await api.sendMessage({ text: 'Wie beantrage ich Urlaub?', clientId: 'c1' });
    expect(again).toEqual(r);
    const page = await api.listMessages();
    expect(page.messages.map((m) => m.id)).toEqual([r.userMessage.id, r.replies[0].id]);
    expect((await api.listMessages({ after: r.userMessage.id })).messages.map((m) => m.id)).toEqual([r.replies[0].id]);
    expect((await api.me()).agents[0].lastMessage?.id).toBe(r.replies[0].id);
  });

  it('hält die Chats je Agent getrennt', async () => {
    const api = createDemoClient();
    await settle(api.sendMessage({ text: 'VPN?', clientId: 'a', agent: 'it-support' }));
    expect((await api.listMessages({ agent: 'it-support' })).messages).toHaveLength(2);
    expect((await api.listMessages({ agent: 'assistent' })).messages).toHaveLength(0);
    await expect(api.listMessages({ agent: 'gibtsnicht' })).rejects.toMatchObject({ status: 404, code: 'not_found' });
  });

  it('fragt vor dem Neustart nach und führt ihn nach Bestätigung aus', async () => {
    const api = createDemoClient();
    const r = await settle(api.sendMessage({ text: 'Starte den Server app-01 neu', clientId: 'x', agent: 'it-support' }));
    const [confirmation] = r.replies[0].confirmations;
    expect(confirmation.approveLabel).toBe('Ausführen');
    const decided = await settle(api.decideConfirmation(confirmation.id, 'approve'));
    expect(decided.settled).toBe('approved');
    expect(decided.replies[0].text).toBe(DEMO_REPLIES.de.i_restart_done.text);
    expect((await api.decideConfirmation(confirmation.id, 'deny')).settled).toBe('approved');
    const msgs = (await api.listMessages({ agent: 'it-support' })).messages;
    expect(msgs.find((m) => m.id === r.replies[0].id)?.confirmations).toEqual([]);
  });

  it('„Immer erlauben“: weitere Neustarts laufen ohne Rückfrage', async () => {
    const api = createDemoClient();
    const r = await settle(api.sendMessage({ text: 'Starte den Server app-01 neu', clientId: 'x', agent: 'it-support' }));
    const [confirmation] = r.replies[0].confirmations;
    expect(confirmation.alwaysLabel).toBe('Immer erlauben');
    const decided = await settle(api.decideConfirmation(confirmation.id, 'always'));
    expect(decided).toMatchObject({ settled: 'approved', notice: 'Bestätigt – künftig ohne Rückfrage.' });
    const again = await settle(api.sendMessage({ text: 'Starte den Server app-01 neu', clientId: 'y', agent: 'it-support' }));
    expect(again.replies[0].confirmations).toEqual([]);
    expect(again.replies[0].text).toBe(DEMO_REPLIES.de.i_restart_done.text);
  });

  it('nimmt Sprachnachrichten und Aufnahmen an und diktiert', async () => {
    const api = createDemoClient();
    const file = { uri: 'file:///rec.m4a', mimeType: 'audio/mp4', name: 'rec.m4a' };
    const voice = await settle(api.sendAudio({ file, kind: 'voice', clientId: 'v', durationMs: 2100 }));
    expect(voice.userMessage.audio).toMatchObject({ kind: 'voice', durationMs: 2100 });
    expect(voice.replies[0].text).toBe(DEMO_REPLIES.de.a_urlaub.text);
    expect(api.audioUrl(voice.userMessage.audio!.id)).toBe(file.uri);

    const rec = await settle(api.sendAudio({ file, kind: 'recording', clientId: 'r', durationMs: 60000, note: 'Bitte zusammenfassen' }));
    expect(rec.userMessage.text).toBe('Bitte zusammenfassen');
    expect(rec.replies[0].text).toBe(DEMO_REPLIES.de.p_summary.text);

    expect((await settle(api.transcribe(file))).text).toBeTruthy();
  });

  it('bricht beim Abbruch-Signal ab', async () => {
    const api = createDemoClient();
    const ctrl = new AbortController();
    const p = api.transcribe({ uri: 'x', mimeType: 'audio/mp4', name: 'x' }, ctrl.signal);
    ctrl.abort();
    await expect(p).rejects.toMatchObject({ kind: 'aborted' });
  });

  it('jede Antwort hat eine Sprachdatei', () => {
    for (const lang of ['de', 'en'] as const) {
      for (const key of Object.keys(DEMO_REPLIES.de)) {
        expect(DEMO_REPLIES[lang][key as keyof typeof DEMO_REPLIES.de].text).toBeTruthy();
        expect(DEMO_SPEECH[lang][key as keyof typeof DEMO_SPEECH.de]).toBeDefined();
      }
    }
    expect(demoReplyFor('assistent', 'Was kannst du für mich tun?')).toBe('a_intro');
    expect(demoReplyFor('it-support', 'Wie komme ich ins VPN?')).toBe('i_vpn');
    expect(demoReplyFor('assistent', 'Erinnere mich morgen um 9 Uhr an das Team-Meeting.')).toBe('a_reminder');
    expect(demoReplyFor('assistent', 'Starte den Server neu')).toBe('a_fallback');
  });

  it('erkennt englische Fragen (unabhängig von der Sprache der App)', () => {
    expect(demoReplyFor('assistent', 'What can you do for me?')).toBe('a_intro');
    expect(demoReplyFor('assistent', 'How do I request time off?')).toBe('a_urlaub');
    expect(demoReplyFor('assistent', 'What are the rules for working from home?')).toBe('a_homeoffice');
    expect(demoReplyFor('assistent', 'How do I claim travel expenses?')).toBe('a_reise');
    expect(demoReplyFor('assistent', 'Remind me tomorrow at 9 am about the team meeting.')).toBe('a_reminder');
    expect(demoReplyFor('it-support', 'How do I connect to the VPN?')).toBe('i_vpn');
    expect(demoReplyFor('it-support', 'I forgot my password.')).toBe('i_password');
    expect(demoReplyFor('it-support', 'Restart server app-01')).toBe('restart');
    expect(demoReplyFor('assistent', 'Restart server app-01')).toBe('a_fallback');
  });
});

describe('Demo-Client auf Englisch', () => {
  beforeEach(() => usePreferences.getState().set({ language: 'en' }));

  it('antwortet auf Englisch, mit englischen Agentennamen und englischer Sprachausgabe', async () => {
    const api = createDemoClient();
    expect((await api.me()).agents.map((a) => a.name)).toEqual(['Assistant', 'IT Support', 'Minutes']);
    const r = await settle(api.sendMessage({ text: 'How do I request time off?', clientId: 'e1' }));
    expect(r.replies[0].text).toBe(DEMO_REPLIES.en.a_urlaub.text);
    expect(r.replies[0].agent?.name).toBe('Assistant');
    expect(api.speechAsset(r.replies[0].id)).toBe(DEMO_SPEECH.en.a_urlaub);
    expect((await settle(api.transcribe({ uri: 'x', mimeType: 'audio/mp4', name: 'x' }))).text).toBe('How do I request time off?');
  });

  it('Bestätigung mit englischen Beschriftungen und Hinweisen', async () => {
    const api = createDemoClient();
    const r = await settle(api.sendMessage({ text: 'Restart server app-01', clientId: 'e2', agent: 'it-support' }));
    const [confirmation] = r.replies[0].confirmations;
    expect(confirmation).toMatchObject({ approveLabel: 'Run', denyLabel: 'Cancel', alwaysLabel: 'Always allow' });
    expect(confirmation.text).toBe(DEMO_REPLIES.en.i_restart.text);
    const decided = await settle(api.decideConfirmation(confirmation.id, 'approve'));
    expect(decided).toMatchObject({ settled: 'approved', notice: 'Confirmed.' });
    expect(decided.replies[0].text).toBe(DEMO_REPLIES.en.i_restart_done.text);
  });

  it('Vorlesen bleibt in der Sprache, in der die Antwort entstand', async () => {
    const api = createDemoClient();
    const r = await settle(api.sendMessage({ text: 'VPN?', clientId: 'e3', agent: 'it-support' }));
    usePreferences.getState().set({ language: 'de' });
    expect(api.speechAsset(r.replies[0].id)).toBe(DEMO_SPEECH.en.i_vpn);
    expect(api.speechAsset(r.replies[0].id)).not.toBe(DEMO_SPEECH.de.i_vpn);
  });
});
