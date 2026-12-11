import type { FontFamily } from '@/types';

// Dynamic imports keep optional CSS out of the initial document. The module
// loader reuses loaded chunks when switching back to a previously used font.
export async function loadFontStyles(font: FontFamily): Promise<void> {
  switch (font) {
    case 'wenkai': await import('./font-styles/wenkai'); break;
    case 'longcang': await import('./font-styles/longcang'); break;
    case 'zen-old-mincho': await import('./font-styles/zen-old-mincho'); break;
    case 'klee-one':
      await Promise.all([import('./font-styles/klee-one'), import('./font-styles/wenkai')]);
      break;
  }
}
