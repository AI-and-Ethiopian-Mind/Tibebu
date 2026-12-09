# Neurokey

Picture-based stories and AI skills for children aged 3 to 11. Single-page web app (PWA) that works offline.

- English, Arabic (RTL) and Amharic
- Story, Learn, Outdoors modes with read-aloud and a sleep timer
- AI Lab: 6 themed labs with 3 missions each, plus 9 skill games
- Grown-up panel for test sessions (participant codes, no child names) with CSV export

## Run it
```
Open neurokey/index.html through any static server, for example: npx http-server neurokey -p 8080
```

## Publish on GitHub Pages
Settings → Pages → Source: **GitHub Actions**. Every push to `main` deploys the `app/` folder.

## Android and iPhone (Capacitor)
```
npm install
npm run mobile:add     # creates android/ and ios/
npm run mobile:sync
npm run android        # opens Android Studio
npm run ios            # opens Xcode (Mac only)
```
Change `appId` in `capacitor.config.json` to an ID you own.

## Notes
- Claude-written long stories and lessons only worked inside Claude. Standalone, the app uses built-in templates.
- Amharic read-aloud needs an Amharic voice on the device.
- The Plans screen is a mock. No payments are connected.
- Before selling to children: privacy policy, parental gate review, UK Children's Code, Apple Kids Category rules.
- Arabic and Amharic wording should be checked by a fluent speaker.
