# mandarin-1000

A home screen web app for travel Mandarin. It teaches the words and questions a trip to China needs, with spaced review, and works offline.

**Open it:** https://spigotmaster.github.io/mandarin-1000/

On iPhone, open that in Safari, tap Share, then Add to Home Screen. Always study from the icon, because the Safari tab keeps separate progress.

## In this version

- 300 travel words in six city packs, with 60 question patterns and likely replies
- 700 everyday words in seven sets, chosen from common words in wordfreq's Chinese list
- Hearing, reading and saying each word, scheduled with FSRS
- A check that skips words you already know
- Trip countdown, city route, word wall, streak, postcards to share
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

Everyday words were chosen with the help of [wordfreq](https://github.com/rspeer/wordfreq) (CC BY-SA 4.0), which includes [SUBTLEX-CH](https://doi.org/10.1371/journal.pone.0010729) by Cai and Brysbaert.

Dictionary data: [CC-CEDICT](https://cc-cedict.org/), CC BY-SA 4.0. The word data in `src/content` is shared under the same licence. Sentences and questions were drafted with AI and still need review by a fluent speaker.
