import { website } from './website.ts';

export const help = {
  title: 'Help & tips',
  intro: 'You can save, find and edit notes in airplane mode. Try a made-up detail first.',
  sections: [
    [
      'Save a detail',
      'In Chat, tap the mode below your draft and choose Save once. Type “Mira lives in Alder Bay.” Choose People and Places, then tap the arrow. You’ll find one note in both categories. To keep typing without saving, reopen the menu and choose Cancel save.',
    ],
    [
      'Find the original',
      'Open the mode menu, choose Ask and try “Where does Mira live?” or “Saan nakatira si Mira?” Tap the source to open the note. Change the place once, then ask again. A missing match can mean the words or filters didn’t match. Try searching Memories for a name or a code.',
    ],
    [
      'Choose what Send does',
      'Tap the mode below your draft to switch without losing your text. Auto shows what will happen before you send. Ask searches the current scope. AI Chat uses a ready local model for conversation. Save once keeps the next message, even a question, then returns to your previous mode.',
    ],
    [
      'Try a conversation',
      'Choose AI Chat. Try “I’m tired.” Then “I worked overtime again.” Ask “Paano ako makakapahinga tonight?” Recent messages give the model context. Older details may drop out. Tap New chat to start over. If AI Chat is unavailable, open Setup or switch to Ask.',
    ],
    [
      'Control access to notes',
      'Use saved memories starts off in AI Chat. This chat stays visible. Turn access on for questions about saved notes. For a smaller scope, filter Memories, then choose Ask about these memories. Check the original under each answer. Turning access off stops a pending reply.',
    ],
    [
      'Choose what to keep',
      'In AI Chat, try “Remember that I often work late.” Review the exact text and choose Decline or Confirm save. A chat by itself doesn’t create a memory. In Auto, compare any proposed change with the original. Update memory replaces the original. Keep both saves a separate note.',
    ],
    [
      'Listen or dictate',
      'Tap the speaker on a finished reply to listen. Pause, resume, stop or replay it. In Settings → Voice, choose the language, installed voice and rate. Tap the speaker by a language to preview it without using the microphone. Play replies to voice questions starts off. Tap Dictate, allow access if you want to speak, check the transcript and tap Send. You can always type.',
    ],
    [
      'Hands-free',
      'Tap the headphones and review the prompt before starting. A transcript sends after five seconds. Edit transcript stops the countdown. Opening the mode menu pauses hands-free and keeps the draft for review. With a screen reader, tap Send yourself. Memory changes need confirmation. Watch Mic on and Mic off. Interrupt pauses the conversation. Exit stops listening and playback.',
    ],
    [
      'If speech isn’t available',
      'Check the offline voices and dictation languages installed in your device settings. A phone can read a language it can’t recognize. Taglish uses Filipino speech and can miss English words. If audio is interrupted, check where it will play before starting again.',
    ],
    [
      'Look back at a day or week',
      'Ask “What did I do yesterday?” for recorded events or “What did I save yesterday?” for notes added that day. “Recap my week” includes both. Tap a line to see its originals. A suggested question goes into the composer for review.',
    ],
    [
      'Choose an answer provider',
      'In Settings → On-device AI, Automatic tries a ready system model, then the selected installed download. System AI depends on your phone, language and device settings. Search only skips generation. Check the label under an answer. Models can misunderstand you or make mistakes.',
    ],
    [
      'Manage downloads',
      'Qwen 0.5B is 491 MB. Allow 1.2 GB free. Gemma 4 E2B is 3.35 GB. Allow 6.9 GB free and check available memory. Filipino and mixed-language quality varies. Choose Download on Wi-Fi and keep Recall open through verification. Retry if interrupted. Remove model keeps your notes.',
    ],
    [
      'Organize chats',
      'Tap the clock in Chat. Open the menu beside a conversation to rename, pin, archive or delete it. Pinned chats appear first. Archive hides a chat from the active list. Search Archived to open or unarchive it. Tap Select, check the chats you want, then choose Archive or Delete. Select all applies to the current search and tab. Deleting chats keeps saved memories.',
    ],
    [
      'Undo or erase',
      'Deleting a memory removes linked messages, including archived ones. Tap Undo while the countdown is visible. Dismissing the notice ends Undo. A new action, leaving the app or locking it can end the offer. Settings lets you remove samples or clear chat history. Delete all data is permanent.',
    ],
    [
      'If your library won’t open',
      'Unlock the device, check free storage, then tap Try again. Keep the app and its data installed. Clearing storage or reinstalling could permanently erase your notes. Recall has no recovery server.',
    ],
    [
      'Report an AI reply',
      'Tap the flag under a model reply, choose a reason and check the three details shown. Tap Send report to share them with the Recall team. You need internet for this step. Cancel to leave without sending. If delivery is unconfirmed, retry only if you want to. Delete message removes the exchange from your chat.',
    ],
    [
      'Get help during the beta',
      'See ' +
        website +
        '/support or use Send Beta Feedback in TestFlight or the developer contact on the Google Play listing. Include the build, phone model and steps using a sample. Leave out private notes, unedited screenshots and database files.',
    ],
  ],
} as const;

export const privacy = {
  title: 'Privacy policy',
  intro: 'Updated 21 December 2026 · Recall for Android and iPhone',
  sections: [
    [
      'Your library',
      'Recall saves notes, chats, preferences, dates, search indexes, source links and approved replies in an encrypted database on this device. Search and generation run locally. Recall has no account, ads, cloud AI or server copy of your library. The publisher runs no analytics or tracking service.',
    ],
    [
      'Conversation and memory access',
      'For conversation, the local model can read your current message and recent AI Chat messages in this conversation, including personal details you typed or dictated. Use saved memories is off by default. While off, Recall skips saved-note lookup in AI Chat and excludes answers derived from notes from the model’s conversation history. Earlier messages remain visible to you.',
    ],
    [
      'When you search',
      'Ask, Auto questions and AI Chat with memory access on can look up notes within the current filters. Check the linked originals. When a local model helps word a supported search answer, Recall uses stand-ins for private details and checks the wording before restoring them. A model cannot write to your library. Review proposed changes before confirming.',
    ],
    [
      'Voice and microphone',
      'Dictation and hands-free input use the microphone and require on-device recognition. Recall asks for access when you start voice input. On iPhone this includes speech recognition. Recall does not keep audio recordings. Check your transcript. Sent words become part of the chat. Hands-free can send a transcript after five seconds and listen again after a spoken reply.',
    ],
    [
      'Listening privately',
      'The device’s speech engine receives the text you choose to hear, which may include a saved detail. Recall requests local voices. Use an engine you trust and review the device provider’s settings and policies. Check headphones and volume. Someone nearby may hear a reply. Stop playback or exit hands-free before changing audio devices.',
    ],
    [
      'Protection and recovery',
      'The operating system protects the database key. Recall excludes its library from normal backups and disables Android device transfer. A lost phone, a lost key or uninstalling the app can mean permanent loss. Optional App lock asks your device to verify you on return. Recall never receives your face, fingerprint or passcode.',
    ],
    [
      'System AI',
      'On a supported iPhone, Automatic or System AI can use Apple Foundation Models. On Android, Search only is the default. If you allow Automatic or System AI, Recall can use Gemini Nano through Google ML Kit. System model availability and updates depend on your operating system.',
    ],
    [
      'Android diagnostics',
      'Google says ML Kit may send identifiers, device and app information, input and output sizes, feature use, performance and errors to Google for diagnostics and usage analysis. Select Search only or Downloaded AI to skip future ML Kit checks and answers. For Google’s terms, see developers.google.com/ml-kit/terms.',
    ],
    [
      'Optional model downloads',
      'If you choose Download, Recall requests the selected Qwen or Gemma file over HTTPS from Hugging Face. The host and its delivery providers can receive your IP address, request time and requested file. No note, question or search term is included. See huggingface.co/privacy. Installed models run offline.',
    ],
    [
      'Optional AI reports',
      'Only when you tap Send report, Recall sends your selected reason, provider type and app version over HTTPS to the Recall team to improve reply filters. Reports exclude prompts, replies, notes, audio and personal identifiers. We store those three fields privately for 30 days. We keep no application request logs. Cloudflare processes connection details, including IP addresses, to deliver and protect the service. Recall does not queue reports for later.',
    ],
    [
      'Your choices',
      'Copy moves selected text to the system clipboard. Other software you choose, such as a keyboard, may handle what you type or copy under its own policy. Feedback and screenshots you send through a store or to support can include your contact details and anything visible. Leave private information out.',
    ],
    [
      'Retention and deletion',
      'Archive keeps the chat on this device. Deleting a memory removes linked exchanges, search entries and vectors. Undo uses a temporary copy in app memory while available. Clear chat history keeps your notes. Delete all data clears the library, resets preferences and removes downloaded models. It cannot recall copied text or feedback you already shared.',
    ],
    [
      'Questions',
      'Contact the Recall team at ' +
        website +
        '/support or use TestFlight feedback or the developer contact on Google Play. Describe your question without sending the contents of your library.',
    ],
  ],
} as const;
