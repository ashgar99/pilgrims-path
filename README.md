# Pilgrim's Path

An ad-free Bible quiz for iPad and phone. It has 15,000 levels in 1,000 chapters, uses 695 original questions with Scripture references, and has no ads, purchases, timers or streaks. Progress is saved on the device.

## Files

- `index.html`, `styles.css`, `app.js`: the game
- `data/questions.js`, `data/questions-more.js`: the question banks (add questions to either)
- `data/content.js`: themes, tier rules, keepsake passages (KJV) and the books of the Bible
- `sw.js`, `manifest.webmanifest`, `icons/`: offline play and the home-screen icon

## Putting it on the iPad

The folder has to be served over HTTPS, from any static host, so Safari can save it to the home screen and run it offline:

1. Upload the whole folder to a static host.
2. On the iPad, open the address in Safari, tap Share, then **Add to Home Screen**.
3. Open it once while online. After that it works offline.

## Adding questions

Append rows to a theme in either question file:

```
["mc", 3, "Prompt?", ["Right", "Wrong", "Wrong", "Wrong"], 0, "Book 1:2", "One-line note.", "Book"]
```

Formats are `mc`, `tf`, `book`, `who`, `chap` and `order` (see the comment at the top of the file). Difficulty runs from 1 (well known) to 5 (fine detail). After editing any file, change `VERSION` in `sw.js` so saved copies update.
