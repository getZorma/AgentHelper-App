import { createDemoClient, isDemoClient } from '../demo/client';
import { DEMO_REPLIES, demoReplyFor } from '../demo/content';
import { DEMO_SPEECH } from '../demo/speech';

jest.useFakeTimers();

async function settle<T>(p: Promise<T>): Promise<T> {
  await jest.runAllTimersAsync();
  return p;
}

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
    expect(r.replies[0].text).toBe(DEMO_REPLIES.a_urlaub.text);
    expect(r.replies[0].agent?.slug).toBe('assistent');
    expect(api.speechAsset(r.replies[0].id)).toBe(DEMO_SPEECH.a_urlaub);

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
    expect(decided.replies[0].text).toBe(DEMO_REPLIES.i_restart_done.text);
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
    expect(again.replies[0].text).toBe(DEMO_REPLIES.i_restart_done.text);
  });

  it('nimmt Sprachnachrichten und Aufnahmen an und diktiert', async () => {
    const api = createDemoClient();
    const file = { uri: 'file:///rec.m4a', mimeType: 'audio/mp4', name: 'rec.m4a' };
    const voice = await settle(api.sendAudio({ file, kind: 'voice', clientId: 'v', durationMs: 2100 }));
    expect(voice.userMessage.audio).toMatchObject({ kind: 'voice', durationMs: 2100 });
    expect(voice.replies[0].text).toBe(DEMO_REPLIES.a_urlaub.text);
    expect(api.audioUrl(voice.userMessage.audio!.id)).toBe(file.uri);

    const rec = await settle(api.sendAudio({ file, kind: 'recording', clientId: 'r', durationMs: 60000, note: 'Bitte zusammenfassen' }));
    expect(rec.userMessage.text).toBe('Bitte zusammenfassen');
    expect(rec.replies[0].text).toBe(DEMO_REPLIES.p_summary.text);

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
    for (const key of Object.keys(DEMO_REPLIES)) expect(DEMO_SPEECH[key as keyof typeof DEMO_SPEECH]).toBeDefined();
    expect(demoReplyFor('assistent', 'Was kannst du für mich tun?')).toBe('a_intro');
    expect(demoReplyFor('it-support', 'Wie komme ich ins VPN?')).toBe('i_vpn');
    expect(demoReplyFor('assistent', 'Erinnere mich morgen um 9 Uhr an das Team-Meeting.')).toBe('a_reminder');
    expect(demoReplyFor('assistent', 'Starte den Server neu')).toBe('a_fallback');
  });
});
