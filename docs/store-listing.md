# Store listing and App Review note

Text to paste into App Store Connect and the Play Console (roadmap R5). Each block is one field and
fits that field's limit. English only.

Keep to these rules when editing:

- Make no accuracy claim. Both stores say a "for entertainment purposes" label does not excuse a
  misleading app (Apple 1.1.6, Google Play Deceptive Behavior), so the text says what the app does
  and that the results are guesses.
- Say that Ancestry and Character Flaws need a purchase (Apple 2.3.2), and give no price.
- Do not say "no data collected": ML Kit sends Google technical diagnostics (007 research A-45).
- Do not name other platforms or stores in the App Store text (Apple 2.3.10).
- Leave "ancestry" out of the keywords: it is also another company's trademark (Apple 2.3.7).

## App Store

### Name (30 characters)

```text
FaceBreak
```

### Subtitle (30 characters)

```text
Just-for-fun face guesses
```

### Promotional text (170 characters)

```text
Point your camera at a face and see what FaceBreak makes of it. Eleven playful classifiers, worked out on your phone. Astonishingly confident. Not remotely scientific.
```

### Keywords (100 bytes)

```text
age,emotion,hair,eye color,selfie,photo,camera,character,personality,shape,style,funny,party,friends
```

### Description (4,000 characters)

```text
How old do you look today? Is that your serious face or your suspicious one? Point your camera at a face, or choose a photo, and FaceBreak will tell you what it thinks.

It is just for fun. FaceBreak is astonishingly confident and not remotely scientific, so expect a few good guesses, a few terrible ones, and an argument about which is which.

WHAT IT GUESSES
• Age: how old the face looks
• Emotions: from happy to suspicious
• Character: kind, wise, rugged, free spirited and more
• Face Shape: oval, heart, diamond and others
• Eye Color, Hair Color and Hair Style
• Gender
• Physical Features: glasses, freckles, beards, hats and more

WITH PREMIUM
One in-app purchase unlocks two more:
• Ancestry: a playful guess at a region of the world. A guess from a face, not a DNA test.
• Character Flaws: bossy, grumpy, melodramatic... choose your friends carefully.
Premium is a single purchase, not a subscription.

HOW IT WORKS
• Watch the results change live, with the front or back camera
• Or choose a photo, then pinch and drag to pick the face
• Share the result as a picture
• Change the colors, the text size and how long each analysis takes

YOUR PHOTOS STAY ON YOUR PHONE
Faces are analyzed on your device. Photos, camera frames and results are never uploaded. They leave your phone only if you share a result. There are no ads and no account, and analysis works without a connection.

FaceBreak finds faces with Google's ML Kit, which sends Google technical information about how it runs, never your photos or results. The privacy notice in the app has the details.

FaceBreak does not recognize people or work out who anyone is. Please don't use its guesses to make decisions about anyone, and ask before you point it at a friend.
```

### In-app purchase `premium`

Display name, then description:

```text
FaceBreak Premium
```

```text
Unlocks Ancestry and Character Flaws
```

The in-app purchase also needs a review screenshot: use the Premium screen.

## App Review note

Goes in App Review Information → Notes (4,000 bytes).

```text
FaceBreak is a light-hearted app that guesses things about a face, such as apparent age or hair color, from the camera or a chosen photo. No account or login is needed.

HOW TO TEST
1. Open the app and allow the camera, or decline and use the photo button in the bottom bar.
2. Results appear over the picture. Use the classifier list in the bottom bar to change what is guessed.
3. Ancestry and Character Flaws are locked. Choose Ancestry to open the Premium screen, then tap Purchase Premium! The product is one non-consumable in-app purchase, "premium". Restore Purchases is on the same screen.
4. After the purchase, Ancestry is selected and its results appear.

ABOUT THE ANCESTRY CLASSIFIER
We want to be open about this feature, because it touches on a sensitive subject.
- What it does: an image classification model on the device compares the face with 17 broad geographic regions (for example "Scandinavia" or "Japan and Korea") and shows the closest ones with percentages. The result comes from the picture. It is not random or faked.
- What it does not do: it does not determine a person's race, ethnicity, nationality or genetic ancestry, and we do not claim that it does.
- What the user is told: every Ancestry result has two lines directly below it: "Just for fun! FaceBreak is astonishingly confident and not remotely scientific." and "A guess from a face, not a DNA test." Both lines are also printed on any picture the user shares.
- Tone: results are region names and percentages only. The app adds no commentary, rating, ranking or stereotype about any region or group.
- It is optional, off by default, and runs only when the user selects it.

CHARACTER AND CHARACTER FLAWS
These are jokes in the style of a party game, with mild words such as "Wise", "Grumpy" or "Melodramatic". The "Just for fun!" line appears below them too.

FACE DATA
- The app detects that a face is present and where it is. It does not recognize or identify people, and it creates no faceprint or other identifier from a face.
- It does not use Face ID, TrueDepth or ARKit data.
- All analysis runs on the device. Photos, camera frames and results are never sent to us or to any third party. We have no server.
- Camera frames are processed in memory. A chosen photo is kept as a temporary private copy, deleted when the user leaves that screen or, at the latest, the next time the app starts. A shared picture is made only when the user taps Share; the temporary copy is deleted at the next share or app start.
- Face data is not used for advertising, marketing, profiling or training.

OTHER DATA
Faces are located with Google ML Kit, which runs on the device and sends Google diagnostics: device and app details, performance, events, error codes and a per-installation identifier. It never sends images or results. This is disclosed in the app (Settings > Privacy notice), in our privacy policy, in the privacy manifest and in the App Privacy answers. There is no advertising and no tracking.
```

## Google Play

This updates the existing listing. Keep its title unless there is a reason to change it, and compare
the description with the current one before replacing it.

### Short description (80 characters)

```text
Just-for-fun guesses about any face: age, mood, hair, character and more.
```

### Full description (4,000 characters)

Use the App Store description above. It names no store or platform, so it fits both.

### Release notes (500 characters)

```text
FaceBreak has been rebuilt from the ground up.
• The ads are gone, for everyone
• Choose a photo without giving access to your whole library
• FaceBreak remembers the last classifier you used
• New Restore Purchases button
• A new privacy notice in Settings

Already have Premium? It carries over by itself.
```

## Screenshots

Still to do. Take them on a production build (R4), because test builds show extra diagnostics. Use
only photos of people who agreed to appear in a store listing, or stock photos licensed for it.

| # | Screen | Caption |
|---|--------|---------|
| 1 | Live camera, Age | How old do you look today? |
| 2 | Chosen photo, Emotions | Serious, or just suspicious? |
| 3 | Chosen photo, Hair Style | It has opinions about your hair |
| 4 | Chosen photo, Character | Wise? Rugged? Adorable? |
| 5 | Character Flaws | Know your flaws (Premium purchase) |
| 6 | Ancestry, with both lines below the result visible | A guess, not a DNA test (Premium purchase) |

The app is iPhone only, so no iPad screenshots are needed.
