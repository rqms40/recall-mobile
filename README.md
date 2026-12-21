# Recall

Recall is an Android and iPhone app for private notes. Save a detail, find it in English, Filipino or Taglish and open the original behind an answer. Search and editing work offline. Conversation and voice need compatible on-device software. No model weights for chat are bundled.

## Build locally

Use Node.js 24 and npm. Android needs Android Studio and JDK 21. iOS needs a Mac with Xcode and CocoaPods. Use a disposable test installation and invented data.

```sh
npm ci
npm run check
RECALL_QA=1 npm run android
```

On a Mac, use `RECALL_QA=1 npm run ios` instead. The QA build uses a separate application identifier. Generate native projects afresh if you change the variant. The source includes Expo config plugins for the native setup, including the photo-free iOS file module.

## Verify an iPhone build

On the main branch, choose **Actions → iOS archive → Run workflow** and enter a positive build number. This manual check uses a standard Apple Silicon runner. It installs the locked packages, checks the offline notices, archives for iPhone and checks the app and its embedded libraries for unwanted permissions. No Apple account is needed for the unsigned check. A successful archive does not establish hardware compatibility or App Store availability.

## Assets and privacy

The bundled search vectors are a quantized subset of [Potion multilingual 128M](https://huggingface.co/minishlab/potion-multilingual-128M/tree/73908c3438cf03b6a01bcb9611d62b23d0726f08), distributed under the [included MIT license](assets/models/LICENSE). To reproduce them, pass the directory containing the pinned tokenizer and weights to `node scripts/pack-vectors.cjs`. See the [optional model pins](src/ai/model-store.ts), [Qwen license](assets/models/Qwen-LICENSE.txt) and [third-party notices](src/content/notices.json).

Personal notes and conversations stay on the device. Optional downloads and sending a safety report require a connection. See [privacy](https://recall-notes-8i1.pages.dev/privacy) and [support](https://recall-notes-8i1.pages.dev/support).
