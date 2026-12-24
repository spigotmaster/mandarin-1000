# Thousand

A home screen web app for travel Mandarin and Italian. It teaches the words and questions a trip needs, with spaced review, and works offline. Each language keeps its own progress.

The repo, web address and storage keep the name `mandarin-1000`. Changing them would lose saved progress.

**Open it:** https://spigotmaster.github.io/mandarin-1000/

On iPhone, open that in Safari, tap Share, then Add to Home Screen. Always study from the icon, because the Safari tab keeps separate progress.

## In this version

For each language:

- 300 travel words in six city packs, with 60 question patterns and likely replies
- 700 everyday words in seven sets
- Hearing, reading and saying each word, scheduled with FSRS
- A check that skips words you already know
- Drive mode: hands-free practice that listens and marks what you say, offline
- Trip countdown, city route, word wall, streak, postcards to share
- Backup and restore from Settings

Italian can also import backups from [Parole](https://github.com/spigotmaster/ItalianLearn), keeping old review dates.

## Work on it

```
npm install
npm run dev
npm test
```

Pushing to `main` tests, builds and publishes the site. In the repo settings, Pages must use "GitHub Actions" as its source.

## Change the words

Edit `words.txt` or `questions.txt` in `content-tools/zh` or `content-tools/it`, then run:

```
pip install pycccedict pypinyin
python3 content-tools/zh/build.py
python3 content-tools/it/build.py path/to/ItalianLearn/data/deck.json
```

Add new words at the end of a pack. Word ids come from their position and saved progress points to them, so inserting or reordering would mix up progress.

## Drive mode

It plays a phrase in English, listens, and marks what you said. Everything runs on the phone, with no server.

- `src/drive/lesson.ts` picks the phrases, `drive.ts` runs the conversation, `recogniser.ts` listens (in `worker.ts`), `match.ts` compares.
- Phrases suit driving, because they are recognised most reliably over road noise. Flashcards ask for single words.
- Mandarin flashcards ask for one-syllable words inside their phrase, along with a few longer words the recogniser mishears (`UNSURE` in `lesson.ts`).
- Mandarin is scored directly against the expected phrase, ignoring tones. Italian is written down by Whisper, then compared by letters.
- A right answer without a hint counts as a review. Misses never count against a word, since they may only be noise.
- The files in `public/drive` are downloaded only when someone sets up Drive mode. `src/drive/manifest.json` lists them.

After changing any words or questions, delete the changed clips and run `voices.py`, `listen.py` and `bundle.py` in `content-tools/drive`. Each file explains how. The tests fail if a recording is missing.

## Credits

Drive mode listens with a [Zipformer model](https://huggingface.co/csukuangfj/sherpa-onnx-streaming-zipformer-small-ctc-zh-int8-2025-04-01) (Apache 2.0) for Mandarin and [Whisper base](https://github.com/openai/whisper) (MIT) for Italian, run with [ONNX Runtime](https://onnxruntime.ai/) (MIT). Its voices were made with [Kokoro](https://huggingface.co/hexgrad/Kokoro-82M) (Apache 2.0).

Mandarin everyday words were chosen with the help of [wordfreq](https://github.com/rspeer/wordfreq) (CC BY-SA 4.0), which includes [SUBTLEX-CH](https://doi.org/10.1371/journal.pone.0010729) by Cai and Brysbaert.

Dictionary data: [CC-CEDICT](https://cc-cedict.org/), CC BY-SA 4.0. The Mandarin word data in `src/content/zh` is shared under the same licence. Sentences and questions were drafted with AI and still need review by a fluent speaker.
