# Kagero

[日本語](./README.md) | **English**

<!-- Same content as README.md. Change both together. -->

**A notebook for your secrets.** Passwords, PINs, anything you would rather not show. Kagero is an end-to-end encrypted web app. What you write is encrypted on your device, with an encryption key only you hold, before it is saved. If you want, it is synced to your own Google Drive, still encrypted.

**Try it:** <https://kagero.indiepj.com> (no sign-up; in English and Japanese)

![The list of notes, a note with hidden text, and a note being written](./docs/images/kagero-en.png)

> [!WARNING]
> Kagero is made by one person and **has not been audited by a third party**. What it does and does not protect against is written [below](#what-it-protects-and-what-it-does-not). Please read that before you rely on it.

## What it does

- **Hides secrets on the screen.** Text between backticks (`` ` ``) is hatched over. Press it to copy, or press the eye to see it.
- **Help with the master password.** Kagero draws 6 words at random and puts them into one sentence, such as “When the cockatoo tickled the riddle, …”, to help you remember them.
- **Markdown notes.** A title and a text, nothing else. Checklists can be ticked. You decide the order.
- **On your phone and computer.** It runs in the browser, whatever the OS, and can be installed on the home screen or desktop. What has been tried on real devices is under [Tested on](#tested-on).
- **Works offline.** Opening, searching and writing all happen on the device. Only sync needs a connection.
- **Syncs with your own Google Drive.** There is no Kagero server that holds notes. If two devices edit the same note, both versions are kept.
- **Ways back.** A recovery key, a trash that keeps notes for 30 days, up to 20 earlier versions of each note, backups (encrypted files), and export as Markdown.

Sync is not a backup: deletions and edits are synced too. To keep your notes as they are now, save a backup.

## What it protects, and what it does not

![How Kagero is built. Notes are encrypted on the device, and only the encrypted form is kept in its storage and on your Google Drive. The server of Kagero delivers the app, sets up access to Google Drive and counts usage, and never receives notes or the encryption key](./docs/images/architecture-en.svg)

Each note is encrypted with a “note key” of its own, using AES-256-GCM. The note keys are encrypted with one “encryption key”. Only two things can take out the encryption key: your master password (Argon2id, 64 MiB) or your recovery key (256 bits).

**It protects against**

- Encrypted data leaking from Google Drive or from the storage of your device. The only way to read it is to guess the master password, so choose a strong one.
- Tampering that swaps one note’s ciphertext for another’s or alters part of it. This is noticed when the note is opened. A forged encryption key file is noticed and put right by a device where Kagero is unlocked.
- Walking away from the screen. It is covered after 30 seconds without activity (2 minutes while a recovery key is shown to be written down) and locks after 5 minutes.

**It does not protect against**

- **Malicious code from whoever serves the app.** Each time you open a web app, you trust whoever serves it: here, Cloudflare and the developer of Kagero. If either is taken over, the master password you type could be stolen.
- **Someone learning your master password or recovery key.** Changing the master password is not enough. “Replace the encryption key” in Settings protects what you write after that. Data already taken cannot be brought back.
- **Giving the sentence that helps you remember to an AI, or anyone else.** It holds all 6 words of your master password. Kagero itself never sends it.
- **Malware on your device.** This includes malicious browser extensions.
- **Someone who can write to your Google Drive putting back old data.** It cannot be told apart from a genuine earlier version. They could also delete notes (your device moves those to the trash).
- **Secrets after you copy them.** They stay on your device’s clipboard and in its history.
- **What is not encrypted.** Anyone who can see the storage can tell how many notes there are, roughly how long they are, and when they were created and changed.
- **Losing both the master password and the recovery key.** No one can open the notes then.

The details are in the [encryption design](./docs/crypto_design.md) (in Japanese). If you find a weakness, please [report it privately](./SECURITY.md) instead of writing about it in public.

## What is collected

The developer counts how often Kagero is opened, how many devices use it, and how many of them are connected to Google Drive. Only daily totals are kept. No identifier is made for a device. You can turn this off under “Usage count” in Settings. How it works is written in [how usage is counted](./docs/usage_design.md) (in Japanese).

## Tested on

- **Chrome on macOS:** tested with a real Google Drive: sync, and getting notes on another device. Replacing the encryption key was tested with the earlier screens; with the current ones it has not been tested while connected to Google Drive. Editing on two devices at the same time has only been covered by automated tests.
- **iPhone and iPad:** **not tested on real devices**, because the developer does not have one. Adding to the Home Screen, the layout while the keyboard is open, and saving backup files are the most likely to misbehave.

Whatever you use, keep an encrypted backup somewhere else. Reports in [Issues](https://github.com/indiepj/kagero-notes/issues) are welcome.

## Development

You need Node.js 22 or later, and pnpm.

```bash
pnpm install
pnpm dev            # The screens only (http://localhost:5173)
pnpm dev:pages      # With Google Drive sync (http://localhost:8788)
pnpm check:push     # Checks for secrets, lint, types, tests and build in one go
```

See the [deployment guide](./docs/deploy_guide.md) to host it yourself, [docs/INDEX.md](./docs/INDEX.md) for the design documents (both in Japanese), and [CONTRIBUTING.md](./CONTRIBUTING.md) for how to send a change.

## License

The code is under the [PolyForm Noncommercial License 1.0.0](./LICENSE). Anyone can read and check it, and may use, change and share it for noncommercial purposes. Because commercial use is limited, it is source-available rather than open source.

- **The official Kagero ([kagero.indiepj.com](https://kagero.indiepj.com)) may be used at work.** The limits are on using the code commercially, such as selling a changed version.
- **For commercial use of the code**, write to [indiepj.com@gmail.com](mailto:indiepj.com@gmail.com).
- **Please do not use the name or logo of Kagero for a changed version.** People type their master password into this app, so they must be able to tell which is the real one.

A build writes the licenses of the software and fonts it uses to `dist/licenses.txt`.

The word lists for making a master password ([Japanese](./src/lib/passphrase/wordlist-ja.ts) and [English](./src/lib/passphrase/wordlist-en.ts), 1,024 words each) are under [CC0 1.0](./src/lib/passphrase/LICENSE-CC0-1.0.txt). Use them in other apps, printed tables or anything else, with no conditions.
