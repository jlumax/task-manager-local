import type { FontFamily } from '@/types';

const sansFallback = "'Microsoft YaHei UI', 'Microsoft YaHei', 'PingFang SC', sans-serif";
const notoSans = `'Noto Sans SC Variable', ${sansFallback}`;

// Klee One and Zen Old Mincho are loaded with Latin glyphs only. Their entire
// Chinese text uses one complete Chinese family, avoiding mixed Han weights.
export const fontFamilies: Record<FontFamily, string> = {
  'noto-sans': notoSans,
  wenkai: `'LXGW WenKai', ${notoSans}`,
  longcang: `'Long Cang', ${notoSans}`,
  'zen-old-mincho': `'Zen Old Mincho', 'Noto Serif SC Variable', 'Songti SC', 'SimSun', serif`,
  'klee-one': `'Klee One', 'LXGW WenKai', ${notoSans}`,
  system: `-apple-system, BlinkMacSystemFont, 'Segoe UI', ${sansFallback}`,
};
