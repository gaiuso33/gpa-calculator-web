# Privacy policy

**GPA Pro** · effective 20 December 2026

This is a plain-language description of what the app does with your data today. It is not legal advice.

## The short version

GPA Pro has no accounts and no server of its own. Your courses, grades and saved semesters stay in your browser, on your device. The app does not send them anywhere, and it contains no analytics, advertising or tracking.

## What is stored, and where

Everything is kept in your browser's `localStorage`, on the device you are using:

| Key | What it holds |
|---|---|
| `gpapro_semesters` | Your saved semesters: names, courses, units, grades, bonus and status |
| `gpapro_draft` | The semester you are working on, so a refresh or crash does not lose it |
| `gpapro_scale`, `gpapro_custom_scales` | Your chosen grading scale and any custom scales |
| `gpapro_repeat_rule`, `gpapro_weighted` | Your retake rule and honours-bonus setting |
| `gpapro_theme`, `gpapro_card_opts`, `gpa_shortcuts_shown` | Light/dark choice, which items you show on the share image, and whether the shortcuts hint was shown |

The service worker also keeps a copy of the app's own files (HTML, CSS, JavaScript, fonts, icons, and, once you have used scanning, the scanner files) so it works offline. No personal data is in that cache.

## What leaves your device

- **Nothing from the calculator.** The app makes no network requests of its own for your data. The PDF library and fonts are bundled with the app rather than loaded from other companies.
- **Result scanning stays on your device.** The photo or PDF you pick is read by text-recognition code that runs in your browser (the code is bundled with the app and downloaded from the same site the first time you scan). The image and the text it produces are not uploaded, and neither is kept after you close the dialog; only the courses you choose to add reach the page.
- **Files you choose to export.** CSV, PDF, backup and share-image files are created on your device and saved where you choose. What you do with them afterwards is up to you.
- **Normal web hosting.** The app is a static website. Whoever hosts it (currently GitHub Pages) can see standard connection details, such as your IP address and the browser you use, when you load the page, as any website host can. That is governed by the host's own policy, and the app has no access to it.

## Your control

- **Delete everything:** clear this site's data in your browser settings (or use a private window, which keeps nothing after it is closed). Individual semesters can be deleted from Semester History.
- **Move or keep your data:** use **Backup** to download it and **Restore** to load it elsewhere. Data does not sync between devices.
- Because nothing is sent to us, we cannot see, recover or delete your data for you. If you clear site data without a backup, it is gone.

## Children

The app does not knowingly collect any personal information from anyone, including children, because it collects nothing.

## If accounts are added

Accounts, cloud sync or payments are on the roadmap but are **not built**. They would change the statements above, because some data would then be sent to and stored on a server. Before any of that ships:

1. This policy will be rewritten to say exactly what is collected, why, where it is stored, how long it is kept and how to delete it.
2. The in-app privacy notice and README will be updated in the same release.
3. Using the app without an account will keep working as it does today, and local data will not be uploaded unless you choose to.

The date at the top changes whenever this policy does; the history is in this repository's git log.

## Questions

Open an issue at <https://github.com/gaiuso33/gpa-calculator-web/issues>.
