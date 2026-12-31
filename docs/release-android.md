# Releasing the Android app

The `release-android` workflow builds the production app on GitHub, waits for your approval, signs it and
puts it on Google Play's **internal testing** track. It can't publish to the public: you do that in Play
Console. The design is in [specs/011-release-builds](../specs/011-release-builds/spec.md).

## Set up once

Enter every value yourself on GitHub. Don't put keys or passwords in the repository, an issue or a chat.

### 1. Repository settings

[Settings → Secrets and variables → Actions](https://github.com/tombarreras/facebreak-rn/settings/secrets/actions):

| Kind | Name | Value |
|------|------|-------|
| Variable | `FACEBREAK_PRIVACY_EMAIL` | The public contact address for the privacy notice |
| Secret | `FACEBREAK_PLAY_PUBLIC_KEY` | Play Console → the app → Monetize → Monetization setup → Licensing: the base64 key |

### 2. The `play-release` environment

In [Settings → Environments](https://github.com/tombarreras/facebreak-rn/settings/environments), check
**before adding any secret** that `play-release` exists with you as a required reviewer, and that only the
`main` branch can deploy to it. Leave "Prevent self-review" off, or you can't approve your own releases.

Then add these as **environment** secrets, not repository secrets:

| Name | Value |
|------|-------|
| `ANDROID_UPLOAD_KEYSTORE_BASE64` | The upload keystore file as base64 (below) |
| `ANDROID_UPLOAD_STORE_PASSWORD` | The keystore's password |
| `ANDROID_UPLOAD_KEY_ALIAS` | The key's alias |
| `ANDROID_UPLOAD_KEY_PASSWORD` | The key's password, often the same as the keystore's |
| `PLAY_SERVICE_ACCOUNT_JSON` | The whole service account key file (step 3) |

This PowerShell command copies the keystore to the clipboard as base64:

```powershell
[Convert]::ToBase64String([IO.File]::ReadAllBytes("C:\path\to\upload.jks")) | Set-Clipboard
```

Keep your own copy of the keystore and its passwords somewhere safe. If the upload key is lost, ask for a
reset in Play Console under **App integrity → App signing**.

### 3. Google Play access

1. In Google Cloud, choose or create a project and enable the **Google Play Android Developer API**.
2. Create a service account there. It needs no Google Cloud roles. Create a JSON key for it.
3. In Play Console → **Users and permissions**, invite the service account's email address. Give it access
   to FaceBreak only, with the permission to release to **testing tracks**, not to production.
4. Paste the JSON file's contents into `PLAY_SERVICE_ACCOUNT_JSON`, then delete the file.

## Make a release

1. Check that CI on `main` is green.
2. Open [release-android](https://github.com/tombarreras/facebreak-rn/actions/workflows/release-android.yml)
   and choose **Run workflow** on `main`.
3. When `build` is done, read its summary, then approve `publish`. Approve within three days, before the
   built bundle expires.
4. The build appears in Play Console under **Testing → Internal testing**.
5. After testing, promote it in Play Console with a **staged rollout**, as the constitution requires.

Each run gets its own version code: 100 plus the run number. For a new version name, change `version` in
`app.config.ts`.

## If it fails

| Message | What to do |
|---------|------------|
| The CI gate on … is not 'success' | Wait for CI on `main`, or fix it |
| The release build failed its checks | Read the list under the message; nothing was signed or uploaded |
| Google Play returned HTTP 401 or 403 | Check the API is enabled and the service account's permissions |
| Signed with the wrong key | Compare the certificate printed by the signing step with **App integrity → App signing → Upload key certificate** |
