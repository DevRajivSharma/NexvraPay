import type NexvraPayClient from './index.js' with { 'resolution-mode': 'import' };

declare const NexvraPay: typeof NexvraPayClient & typeof import('./index.js', {
  with: { 'resolution-mode': 'import' }
});

export = NexvraPay;
