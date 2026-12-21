import type { Library } from './memory.ts';

export const examples = [
  {
    name: 'Keys',
    note: 'My keys are in the blue bowl.',
    question: 'Where are my keys?',
    answer: 'In the blue bowl.',
  },
  {
    name: 'Coffee',
    note: 'Mira likes iced coffee.',
    question: 'What does Mira like?',
    answer: 'Iced coffee.',
  },
  {
    name: 'Bike',
    note: 'My bike is in locker 18.',
    question: 'Where is my bike?',
    answer: 'In locker 18.',
  },
] as const;

export type Step = 0 | 1 | 2 | 3;
export function tourPage(step: Step, example: (typeof examples)[number]) {
  const pages = [
    {
      title: 'What should we remember?',
      caption: 'Pick an example to try. Nothing in this tour goes into your library.',
      label: 'Practice note',
      detail: example.note,
      action: 'Show me how',
      pose: 'greeting',
    },
    {
      title: 'Save a detail',
      caption:
        'In Chat, tap the mode under your draft and choose Save once. Send it to add a memory.',
      label: 'Save once',
      detail: example.note,
      action: 'Try Save once',
      pose: 'remembering',
    },
    {
      title: 'Ask in your own words',
      caption:
        'Choose Ask to search your notes without saving the question as a memory. It works offline.',
      label: 'Ask',
      detail: example.question,
      action: 'Try Ask',
      pose: 'thinking',
    },
    {
      title: 'Check the original',
      caption:
        'Tap the source below to see the note. In Memories you can edit it or delete it anytime.',
      label: 'Answer',
      detail: example.answer,
      action: 'Start using Recall',
      pose: 'saved',
    },
  ] as const;
  return pages[step];
}

export function finishTour(data: Library): Library {
  if (!data.preferences?.tourPending) return data;
  const next: Library = { ...data };
  const preferences = { ...data.preferences };
  delete preferences.tourPending;
  if (Object.keys(preferences).length) next.preferences = preferences;
  else delete next.preferences;
  return next;
}
