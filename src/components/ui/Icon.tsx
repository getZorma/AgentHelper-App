import { SymbolView, type AndroidSymbol, type SFSymbol } from 'expo-symbols';
import { type ColorValue, type StyleProp, type ViewStyle } from 'react-native';

import { useTheme, type ThemeColors } from '@/theme';

/**
 * Alle Icons der App an einer Stelle: SF Symbols auf iOS, Material Symbols auf Android und im Web
 * (beides über expo-symbols). Neue Icons hier ergänzen statt SymbolView direkt zu verwenden.
 */
const ICONS = {
  // Navigation
  back: { ios: 'chevron.left', material: 'arrow_back' },
  close: { ios: 'xmark', material: 'close' },
  'chevron-right': { ios: 'chevron.right', material: 'chevron_right' },
  'chevron-down': { ios: 'chevron.down', material: 'keyboard_arrow_down' },
  'chevron-up': { ios: 'chevron.up', material: 'keyboard_arrow_up' },
  'arrow-down': { ios: 'arrow.down', material: 'arrow_downward' },
  external: { ios: 'arrow.up.right', material: 'open_in_new' },
  settings: { ios: 'gearshape', material: 'settings' },
  more: { ios: 'ellipsis', material: 'more_horiz' },

  // Chat
  send: { ios: 'arrow.up', material: 'arrow_upward' },
  agent: { ios: 'sparkles', material: 'smart_toy' },
  agents: { ios: 'person.2', material: 'group' },
  copy: { ios: 'doc.on.doc', material: 'content_copy' },
  retry: { ios: 'arrow.clockwise', material: 'refresh' },
  source: { ios: 'doc.text', material: 'description' },
  link: { ios: 'link', material: 'link' },
  clock: { ios: 'clock', material: 'schedule' },
  keyboard: { ios: 'keyboard', material: 'keyboard' },
  plus: { ios: 'plus', material: 'add' },
  trash: { ios: 'trash', material: 'delete' },
  flag: { ios: 'flag', material: 'flag' },

  // Audio
  mic: { ios: 'mic', material: 'mic' },
  'mic-filled': { ios: 'mic.fill', material: 'keyboard_voice' },
  'mic-off': { ios: 'mic.slash', material: 'mic_off' },
  record: { ios: 'record.circle', material: 'radio_button_checked' },
  waveform: { ios: 'waveform', material: 'graphic_eq' },
  play: { ios: 'play.fill', material: 'play_arrow' },
  pause: { ios: 'pause.fill', material: 'pause' },
  stop: { ios: 'stop.fill', material: 'stop' },
  speaker: { ios: 'speaker.wave.2', material: 'volume_up' },
  'speaker-off': { ios: 'speaker.slash', material: 'volume_off' },
  speed: { ios: 'speedometer', material: 'speed' },
  lock: { ios: 'lock', material: 'lock' },

  // Status
  check: { ios: 'checkmark', material: 'check' },
  'check-circle': { ios: 'checkmark.circle.fill', material: 'check_circle' },
  warning: { ios: 'exclamationmark.triangle', material: 'warning' },
  error: { ios: 'exclamationmark.circle', material: 'error' },
  info: { ios: 'info.circle', material: 'info' },
  offline: { ios: 'wifi.slash', material: 'wifi_off' },

  // Konto und Formular
  person: { ios: 'person.crop.circle', material: 'account_circle' },
  server: { ios: 'server.rack', material: 'dns' },
  eye: { ios: 'eye', material: 'visibility' },
  'eye-off': { ios: 'eye.slash', material: 'visibility_off' },
  logout: { ios: 'rectangle.portrait.and.arrow.right', material: 'logout' },
  shield: { ios: 'hand.raised', material: 'shield' },
  help: { ios: 'questionmark.circle', material: 'help' },
} as const satisfies Record<string, { ios: SFSymbol; material: AndroidSymbol }>;

export type IconName = keyof typeof ICONS;

export const ICON_NAMES = Object.keys(ICONS) as IconName[];

export type IconProps = {
  name: IconName;
  /** Kantenlänge in Punkten. Standard 24. */
  size?: number;
  /** Farbname aus dem Theme oder ein Farbwert. Standard: `text`. */
  color?: keyof ThemeColors | (ColorValue & {});
  style?: StyleProp<ViewStyle>;
  testID?: string;
};

/**
 * Rein dekorativ – für Screenreader ausgeblendet. Bedeutung trägt das umgebende Element
 * (`accessibilityLabel` am Button).
 */
export function Icon({ name, size = 24, color = 'text', style, testID }: IconProps) {
  const { colors } = useTheme();
  const tint = typeof color === 'string' && color in colors ? colors[color as keyof ThemeColors] : (color as ColorValue);
  const icon = ICONS[name];
  return (
    <SymbolView
      name={{ ios: icon.ios, android: icon.material, web: icon.material }}
      size={size}
      tintColor={tint}
      resizeMode="scaleAspectFit"
      style={style}
      testID={testID}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      aria-hidden
      pointerEvents="none"
    />
  );
}
