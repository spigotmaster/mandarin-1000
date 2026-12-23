# mandarin-1000

A home screen web app for travel Mandarin. It teaches the words and questions a trip to China needs, with spaced review, and works offline.

**Open it:** https://spigotmaster.github.io/mandarin-1000/

On iPhone, open that in Safari, tap Share, then Add to Home Screen. Always study from the icon, because the Safari tab keeps separate progress.

## In this version

- 100 words and 20 question patterns: Trains and metro, Food and drink
- Hearing, reading and saying each word, scheduled with FSRS
- A check that skips words you already know
- Trip countdown, city route, word wall, streak
- Backup and restore from Settings

## Work on it

```
npm install
npm run dev
npm test
```

Pushing to `main` tests, builds and publishes the site. In the repo settings, Pages must use "GitHub Actions" as its source.

## Change the words

Edit `content-tools/words.txt` or `content-tools/questions.txt`, then run:

```
pip install pycccedict pypinyin
python3 content-tools/build.py
```

Add new words at the end of a pack. Word ids come from their position and saved progress points to them, so inserting or reordering would mix up progress.

## Credits

Dictionary data: [CC-CEDICT](https://cc-cedict.org/), CC BY-SA 4.0. The word data in `src/content` is shared under the same licence. Sentences and questions were drafted with AI and still need review by a fluent speaker.
