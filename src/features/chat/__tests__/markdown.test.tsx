import { render, screen } from '@testing-library/react-native';
import React from 'react';

import { Linking } from 'react-native';

import { lexMarkdown, Markdown, openLink } from '../markdown';

describe('lexMarkdown', () => {
  it('erkennt Listen, Code, Links, Tabellen und Zitate', () => {
    const types = lexMarkdown(
      ['## Titel', '', '- eins', '- zwei', '', '1. a', '2. b', '', '```bash', 'ls', '```', '', '> Zitat', '', '| A | B |', '| - | - |', '| 1 | 2 |', '', '[Link](https://x.de)'].join('\n'),
    )
      .map((t) => t.type)
      .filter((t) => t !== 'space');
    expect(types).toEqual(['heading', 'list', 'list', 'code', 'blockquote', 'table', 'paragraph']);
  });

  it('behält einfache Zeilenumbrüche (breaks)', () => {
    const [p] = lexMarkdown('Zeile 1\nZeile 2') as any[];
    expect(p.tokens.some((t: any) => t.type === 'br')).toBe(true);
  });

  it('cached gleiche Eingaben', () => {
    expect(lexMarkdown('gleich')).toBe(lexMarkdown('gleich'));
  });

  it('wirft bei merkwürdiger Eingabe nicht', () => {
    for (const text of ['', '```', '[kaputt](', '|||\n|||', '\u0000', '<script>alert(1)</script>', '*'.repeat(500)]) {
      expect(() => lexMarkdown(text)).not.toThrow();
    }
  });
});

describe('<Markdown />', () => {
  it('rendert Text, Listen und Code', async () => {
    await render(<Markdown tone="assistant" text={'Hallo **Welt**\n\n- Apfel\n- Birne\n\n```\nls -la\n```'} />);
    expect(screen.getByText('Welt')).toBeTruthy();
    expect(screen.getByText('Apfel')).toBeTruthy();
    expect(screen.getAllByText(/ls -la/).length).toBeGreaterThan(0);
  });

  it('rendert Links als Text', async () => {
    await render(<Markdown tone="user" text="Siehe [Wiki](https://wiki.zorma.test)" />);
    expect(screen.getByText('Wiki')).toBeTruthy();
  });

  it('führt rohes HTML nicht aus, sondern zeigt es als Text (kein Absturz)', async () => {
    await render(<Markdown tone="assistant" text={'<script>alert(1)</script>\n\nDanach'} />);
    expect(screen.getByText('Danach')).toBeTruthy();
  });
});

describe('openLink', () => {
  it('öffnet nur http(s), mailto und tel – andere Schemata aus Antworten nicht', async () => {
    const spy = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    for (const href of ['intent://scan#Intent;end', 'sms:+4912345', 'agenthelper://logout', 'javascript:alert(1)', 'file:///etc/passwd']) {
      await openLink(href);
    }
    expect(spy).not.toHaveBeenCalled();
    await openLink('mailto:it@firma.de');
    await openLink('tel:+49123');
    expect(spy.mock.calls.map((c: unknown[]) => c[0])).toEqual(['mailto:it@firma.de', 'tel:+49123']);
    spy.mockRestore();
  });
});
