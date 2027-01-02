# Bujhyo?

*Bujhyo (बुझ्यो) is Nepali for "understood".*

A mobile app and website that teaches undergraduate computer science and computer
engineering concepts through short, interactive animations. Each lesson takes three
to five minutes. Learners step through it at their own pace and predict what happens
before they see it.

> Status: in development. The first five lessons, on operating systems, are ready to play.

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
npm run preview                                 # preview mode, in a second terminal (see below)
npm test                                        # unit tests
npm run typecheck                               # TypeScript check
npm run check:content                           # check every lesson file
npm run test:tools                              # tests for the content build and preview server scripts
npm run build:content                           # check the lessons and write content/dist
npm run build:starter                           # put the published lessons in the Android app
                                                # (before a build); dev builds use it, on the web too
npm run check:content -- --history origin/main  # also check published lessons kept their content
npx expo install --check                        # after changing packages: compare them with Expo SDK 58
```

**Preview mode.** `npm run preview` serves the lesson files in `content/lessons` on port 8090. In
development, the home screen lists them under the courses. Lessons opened from a course or from the
bookmarks are the ones inside the app (the starter pack), and only those under "Preview lessons" are
read from the files. Replay in a lesson loads its file again, so a saved change shows when you press
Replay. The end screen has no Replay: press Back there, then Replay. After "Run my input" with a
changed input, at the end of a simulated lesson, Replay replays your input and no longer reloads the
file. A phone must be on the same network as the computer, and the server should only run on a
network you trust. Add `-- --host 127.0.0.1` to keep the server to this computer, or
`-- --root <dir>` to serve the `content/lessons` folder of another copy of the repository. Published
builds contain no preview code.

## Licence

Code: [MIT](LICENSE).

Lessons (`content/`, and their copy in `app/assets/starter/`): [CC BY-SA 4.0](content/LICENSE).
