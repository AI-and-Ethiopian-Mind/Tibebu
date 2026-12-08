# AI & The Ethiopian Mind: web app

This folder is the complete learning platform. It includes the knowledge map, the chapter slides, the full reader in Amharic, English and Arabic, the demos, and the video links. It is a plain static website, so there is no server code and no database.

## Put it online (pick one)

- **Netlify Drop:** open https://app.netlify.com/drop and drag this whole folder onto the page. You get a public link within a minute.
- **GitHub Pages:**
  1. Create a repository and upload the contents of this folder.
  2. Go to Settings > Pages and choose "Deploy from a branch" with branch `main` and folder `/ (root)`.
- **Any web host or school server:** upload the folder's contents to the website directory.

## Try it on your own computer

The app must be opened through a web address. Double-clicking `index.html` will not work.

Run this in a terminal inside this folder:

```
python3 -m http.server 8000
```

Then open http://localhost:8000 in your browser.

## Install and offline use

When the app is opened from a website with an https address, it can be installed like a phone or desktop app. In Chrome or Edge, use the install button in the address bar. On a phone, choose "Add to Home screen".

After the first visit, the whole book and app are saved on the device, so they work without internet. The external video links still need internet. Fonts load from Google Fonts on the first visit.

## Differences from the version inside Claude

- **Listening:** this uses the browser's own voices. Many devices have no Amharic voice.
- **Chapter slide PDFs:** these download as plain files.

## Updating

If you change any file, open `sw.js` and change `ethiopian-mind-v3` to `v4`. Without that change, installed copies will not pick up the update.

## Credits

The book text is © Tibebu Taye Gulilat. The English and Arabic texts are machine translations by Claude and have not been reviewed by the author.
