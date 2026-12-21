import type { Turn } from './memory';

export type Pose =
  | 'idle'
  | 'listening'
  | 'thinking'
  | 'remembering'
  | 'saved'
  | 'chatting'
  | 'speaking'
  | 'answering'
  | 'unsure'
  | 'greeting'
  | 'sleeping'
  | 'tapped';
export type Cue = readonly [Pose, number];

export function reaction(turn: Turn): Cue[] {
  if (turn.method === 'dialogue')
    return turn.dialogue?.state === 'complete' ? [['chatting', 1600]] : [['unsure', 1100]];
  if (turn.method === 'social')
    return [
      ['greeting', 1350],
      ['chatting', 1120],
    ];
  if (turn.method === 'updated') return [['saved', 1150]];
  if (turn.method === 'edited') return [['unsure', 1500]];
  if (turn.question === null) return [['saved', 1300]];
  if (!turn.source)
    return [
      ['thinking', 460],
      ['unsure', 2200],
    ];
  return [
    ['thinking', 460],
    ['remembering', 780],
    ['answering', 1200],
  ];
}
