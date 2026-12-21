import controls from './control-colors.cjs';

export const colors = {
  royal: controls.royal,
  cobalt: '#173C9D',
  feather: controls.feather,
  gold: '#FFC83D',
  sky: '#EAF3FF',
  navy: '#091426',
};
export const light = {
  dark: false,
  ink: '#12213D',
  muted: '#50617A',
  ...controls.light,
  switchTrack: { true: colors.royal, false: '#50617A' },
  tint: '#DBE9FF',
  base: '#FAFBFF',
  panel: '#FFFFFFE8',
  solid: '#FFFFFF',
  edge: '#DCE7F6',
  rule: '#142F5618',
  danger: '#B42D43',
  sky: ['#D9EBFF', '#EFF6FF', '#FAFBFF'] as const,
  page: ['#F0F6FF', '#F8FAFF', '#FAFBFF'] as const,
  bubble: '#E1ECFF',
  highlight: '#FFF0B8',
  goldInk: '#895409',
};
export const dark = {
  dark: true,
  ink: '#F3F7FF',
  muted: '#B0C2DD',
  ...controls.dark,
  switchTrack: { true: '#4775CF', false: '#687F9D' },
  tint: '#183969',
  base: colors.navy,
  panel: '#142743F2',
  solid: '#142743',
  edge: '#294261',
  rule: '#BCD9FF28',
  danger: '#FF9FAD',
  sky: ['#102E59', '#0E203D', colors.navy] as const,
  page: ['#0D1E37', '#0B182D', colors.navy] as const,
  bubble: '#1A3966',
  highlight: '#584319',
  goldInk: '#FFDC74',
};
export const space = { small: 8, row: 12, group: 16, page: 20 };
export const radius = { control: 14, card: 18, pill: 32 };
export const shadow = {
  light: '0 3px 10px #17487B08',
  dark: '0 5px 16px #00000014',
  floating: '0 5px 21px #12386F15',
};
export const type = {
  500: 'Manrope_500Medium',
  600: 'Manrope_600SemiBold',
  700: 'Manrope_700Bold',
};
export const motion = { quick: 180, settle: 340, arrive: 490, breathe: 1900, sleepAfter: 60000 };
