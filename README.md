# Bujhyo?

*Bujhyo (बुझ्यो) is Nepali for "understood".*

A mobile app and website that teaches undergraduate computer science and computer
engineering concepts through short, interactive animations. Each lesson takes three
to five minutes. Learners step through it at their own pace and predict what happens
before they see it.

> Status: early set-up. Nothing is published yet.

## How it is built

- **App:** Expo (React Native) with TypeScript and Expo Router, in [`app/`](app/).
  One codebase produces the Android app and the website.
- **Lessons:** one JSON file per concept in [`content/`](content/), checked against
  a schema before publishing.
- **No backend:** no accounts, no database, no analytics and no AI calls in the app.
  Progress stays on the device.

## Run it locally

Needs Node.js 22.18+, 24.3+ or 26+ (an LTS release; developed on 26 LTS) and the Expo Go app on an Android phone.

```powershell
cd app
npm ci
npx expo start                                  # scan the QR code with Expo Go; press w for the web version
npm test                                        # unit tests
npm run typecheck                               # TypeScript check
npm run check:content                           # check every lesson file
npm run test:tools                              # tests for the content build script
npm run build:content                           # check the lessons and write content/dist
npm run check:content -- --history origin/main  # also check published lessons kept their content
npx expo install --check                        # after changing packages: compare them with Expo SDK 58
```

In development, the home screen links to a sample lesson, a copy of the FIFO draft, for
trying the lesson screen. Published builds leave it out.

## Licence

Code: [MIT](LICENSE).

Lessons (`content/`): [CC BY-SA 4.0](content/LICENSE).
