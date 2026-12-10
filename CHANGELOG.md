# Changelog

All notable changes to Writehand are recorded here. The extension, the helper app and the Outlook add-in share one version; tags are named `vX.Y.Z`. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

## [0.4.1] - 2026-12-10

### Fixed

- **A long conversation no longer leaves the context empty:** when the message being replied to was longer than the context limit on its own (for example a support thread in which every reply quotes the whole chain), the context was reported as too long and no message was used until you removed some. Now the message being replied to is always used, shortened when needed (its end, usually the older quoted mail, is left out and marked with […]), and the other messages are added while they fit; one that does not fit no longer keeps the next ones out. Messages already quoted in a newer message of the context, even as plain text that Writehand does not recognize as a quote, are not added a second time. The context panel says what was shortened or left out.
- **Cleaner context from long reply chains:** a long paragraph that is already in the context (an earlier message quoted again, a disclaimer, a signature block) is sent once, kept in the message being replied to first; a message with nothing new left is not added at all. Warnings that mail systems put at the top of messages, such as "CAUTION: this email originated outside the organization", are left out when several messages open with them, and Exchange Online's first contact safety tip and Proofpoint's warning tags are never read. The model is told to ignore such notices and never to add safety warnings to the email. In a 30-message support thread in which every reply quotes the whole chain, the context went from about 260,000 characters, full of repeats, to about 12,000 with every reply in it.

## [0.4.0] - 2026-12-01

### Added

- **Change one part of the result:** select a part of the result in the preview, and **Change the result** (a preset such as **Shorten** or **More formal**, or a change you type) applies to that part only; the rest of the result stays exactly as it was. The bar shows the selected part, **Whole result** goes back to changing all of it, and after the change the new text stays selected, so it can be changed again. **Apply to draft** writes the whole result where it was meant to go, as before. In the formatted view, a selection counts when its text appears once in the result; **Edit source** allows any selection. With the ChatGPT and Claude plans it needs the helper app of this release: an older helper app asks to be updated when a part is selected, and changes the whole result as before otherwise.

### Fixed

- A change asked for after the source had changed (for example after selecting part of the draft and opening the panel on it) reworked the old result and **Apply to draft** then pasted all of it into the new selection. A result that no longer matches its source can no longer be changed; generate it again for the new source.

## [0.3.0] - 2026-12-01

### Added

- **Text style:** a result written to the draft (into an empty draft, over the whole body or into a new reply) is in the font and size chosen in the settings, Aptos 12 pt by default, instead of taking on the formatting around it, such as the font of the quoted email or of pasted text. Copied results carry the same font. A changed part of a sentence keeps the sentence's own formatting, and **Match the draft** keeps the earlier behaviour.
- **Standing instructions per operation:** besides the general instruction, **Revise**, **Translate**, **Draft reply** and **Write** each have their own (up to 500 characters). The model gets it in its own section next to the general one, and it wins where the two conflict; the settings mark the operations that have one. With the ChatGPT and Claude plans it needs the helper app of this release: an older helper app asks to be updated when the operation has its own instruction, and works as before otherwise.

### Changed

- **Your instructions come first:** the standing instructions, the instruction for a request and a requested change override what Writehand does by default (the task, the content rules, formatting, language and tone). Where they conflict, your latest and most specific choice wins: a requested change, then the instruction for the request, then a tone you picked in the panel for this work, then the operation's own instruction, then the general one. A change such as **More formal** stays when you ask for the next change (for example **Shorter**): a standing instruction asking for a friendly tone no longer turns it back. Only the rules that keep the result usable (the answer is the email text alone, in the formatting Writehand can write) and the safety rules stay fixed; text inside an email never counts as an instruction.
- **Translate** edits the text as it translates by default: it writes what a native writer of the target language would write instead of rendering it word for word, and fixes grammar, spelling, punctuation and awkward wording rather than carrying them over, keeping the meaning, facts and structure. An instruction such as "Translate literally; do not improve the text." for Translate turns this off.
- **Revise** edits for real instead of swapping a few words: it reworks word choice, sentence structure, order and flow into polished correspondence, keeping your intent, facts and commitments and adding nothing new. A part of a sentence is revised as a drop-in replacement. An instruction such as "Change as little as possible." for Revise brings back light corrections.
- **Revise and Translate on a reply use the conversation:** text that belongs to a conversation, such as your reply draft, is revised or translated with that conversation as context by default, also from the buttons on the draft. A reply you wrote in your own language under an English email is revised into English, unless an instruction asks for another language. Turn off **Also use the conversation** in the panel to send only your text; if the conversation cannot be read, Revise and Translate work on your text alone, as before.
- **Better writing overall:** every new text is held to the standard of a professional writer who is a native speaker of its language: the purpose first, a logical order, precise wording and the language's own conventions for greetings, closings and forms of address. The formal tone, and **More formal**, now mean the register of official business correspondence, with formal address and a formal greeting and closing.
- With the ChatGPT and Claude plans the helper app builds the prompt, so the changes to the prompt take effect once the helper app is updated. Until then a tone picked in the panel works as before, without coming before the standing instructions.

## [0.2.0] - 2026-10-26

### Added

- **Outlook add-in (preview, Windows):** Writehand as an Office add-in for the Outlook applications, Windows first. A **Writehand** button on the ribbon opens a task pane with the same panel: revise or translate the selected text of a draft, write into an empty draft or a new message, or open a new reply to the email you are reading with the result. On a draft, **Writehand** is a menu whose **Revise**, **Translate** and **Write** open the pane with that operation started; **Revise** needs no further click. It works with the ChatGPT and Claude plans through the helper app, or with your own API key from Groq, OpenRouter or OpenAI, stored encrypted in that Outlook application. Context is the open item only: the email you read, or the earlier mail quoted in your reply. It asks Outlook only for access to the open item and never sends email. See [docs/OUTLOOK_ADDIN.md](./docs/OUTLOOK_ADDIN.md).
- `writehand outlook enable | disable | status` (Windows): the helper app serves the Outlook add-in on `https://localhost:41537`, so the add-in reaches the ChatGPT and Claude plans. Windows asks once to trust a certificate that is valid only for the computer's local addresses (its authority's private key is never stored); the server starts at sign-in without a window and follows helper app updates. The first time, it opens Outlook on the web's add-in dialog with the manifest's path on the clipboard. The manifest carries a random page key of this user, and the server gives the pane access to the helper app only when it is opened with that key, so other Windows accounts on the same computer cannot use the user's ChatGPT or Claude connection. See [docs/HELPER_APP.md](./docs/HELPER_APP.md#outlook-add-in-server-windows).
- `install-outlook.ps1`: one PowerShell command installs the helper app and turns on its Outlook add-in server (`install.ps1 -Outlook`, `writehand install --outlook`); the browsers' command is unchanged.
- **Gmail on the web** (`mail.google.com`), for personal Google accounts and Google Workspace: the same toolbar, card and panel as in Outlook on the web, with the open conversation's expanded messages as context, inline replies and compose windows as drafts, and Gmail's signature and trimmed quote kept out of what is replaced. Gmail support is new: its page markers come from open-source Gmail extensions; reading a conversation and finding a compose window are checked on a real Gmail account, replies are not yet.
- A switch per mail service in the settings (Outlook on the web, Gmail); the welcome wizard links to Gmail too.
- On Gmail the extension looks like Gmail (Google Sans, Gmail's colors, rounded buttons), and the **Draft reply** button sits at the end of the subject row, next to Gmail's own buttons.
- The **Draft reply** button can be dragged out of the way; its place is remembered per mail service, and dropping it near its first place puts it back.
- `pnpm gmail:inspect` runs the extension's reading code on a live Gmail tab with masked output, for checking Gmail's page markers.
- API keys work in the extension itself, without the helper app: connect a key from Groq, OpenRouter or OpenAI in the settings or the welcome wizard. Groq's free plan and OpenRouter's free models need no payment method; with Groq, OpenAI's free open-weight model `openai/gpt-oss-120b` is selected by itself.
- Keys are checked with the provider before they are saved, stored encrypted in the browser (AES-GCM with a non-extractable key in the extension's own storage) and sent only to their provider. The browser asks for access to a provider's API only when you connect a key for it.
- **Sign in through Codex** (experimental) for ChatGPT Business, Enterprise and Edu workspaces, where OpenAI's Sign in with ChatGPT is blocked by organization policy. It uses the sign-in of OpenAI's Codex CLI, without installing Codex, and generates on ChatGPT's Codex backend for the chosen workspace. Before it starts, a warning explains that it is meant for those workspaces, that OpenAI has not published this sign-in for other apps, that it can stop working at any time and that OpenAI may restrict accounts that use it this way; the sign-in starts only after you confirm.
- A separate error for a workspace or API account without credits (`AI_CREDITS_EXHAUSTED`), apart from plan usage limits.

### Changed

- The store description says "no email is sent" instead of "nothing is sent": your text does go to the AI provider you chose when you ask for it.
- Firefox: the extension is offered for desktop Firefox only. Firefox for Android has no native messaging and was never tested, so the extension no longer declares it.
- Helper app on macOS and Linux: the install script downloads only over HTTPS and runs only after it has been read completely, so a download that stops halfway runs nothing; without `sha256sum` or `shasum` it says so instead of reporting a wrong checksum.
- Helper app on Windows: a data folder that already exists (for example after an uninstall without `-DeleteData`) gets the same user-only access as a new one.
- Helper app: reading the connection status no longer rewrites `credentials.json` every few seconds; the file is written only when something in it changes.
- The panel session, the AI connection (the API key method, the helper app client and the method choice), the interface texts and the settings form are shared packages now, used by the extension and the Outlook add-in; the extension works as before.
- The extension now asks for access to `mail.google.com`. Chromium browsers ask existing users to accept this new permission when the extension updates.
- Settings schema version 4 adds the Gmail switch, turned on; the Outlook switch keeps its value.
- The shared parts of the mail connectors (text extraction, drafts, selection, writing, undo) moved into one package used by both, and a signature split by a line break is read as one block.
- The welcome wizard has three steps. The helper app is installed only for the ChatGPT and Claude plans, from the connection step; without it, the API key method is preselected.
- The connection method is chosen per browser profile; the helper app follows the method of the browser that uses it.
- The helper app no longer keeps an OpenAI API key. A key saved by helper app 0.1.0 is deleted the next time the helper app writes its credentials file; connect it again in the extension, where OpenAI is preselected for you.
- The organization-policy error (`AI_POLICY_DENIED`) explains that Business workspaces currently cannot allow Sign in with ChatGPT, points to the Codex sign-in and names the Admin Console setting for Enterprise and Edu.

### Security

- The release workflow's actions are pinned to commit SHAs, Dependabot keeps them current, checkouts no longer keep the job token, and the signing job runs in a `release` environment that can hold the signing key and require approval ([Releasing](./docs/RELEASING.md#release-protection-github-settings)).
- `SECURITY.md` states that the first install is protected by HTTPS and a checksum, not by the release signature, and describes the Codex sign-in's account risk and fixed ports.
- Development dependencies updated: `undici`, `fast-uri` and `shell-quote` (through an override for `web-ext`'s Firefox launcher). None of them is part of the extension, the add-in or the helper app.

### Fixed

- Gmail: a reply opened from the message list, without opening the email, is recognized as a reply to its conversation. **Write reply** shows the replied-to message in the draft (as Gmail's "•••" button does) and uses it as context.
- Write and reply prompts now distinguish directions from rough email text, preserve who is requesting what, and prefer the conversation's language unless the user explicitly chooses another language.
- Recover context from recognized quotes when Outlook already has a reply draft open. Keep that context local to its editor, exclude the editable draft and signature, and invalidate a context-free result if a late quote identifies the draft as a reply.

## [0.1.0] - 2026-10-21

### Added

- Writehand browser extension for Outlook on the web (Firefox, Edge, Chrome, Brave): revise, translate, reply and compose with a preview before anything is written to the draft, conversation context, rich results (tables, lists, charts) and five interface languages.
- Helper app as a single program for macOS, Linux and Windows, installed with one command and without administrator rights. It connects to a ChatGPT plan, an OpenAI API key or Claude Code (experimental) and keeps credentials on the computer.
- Welcome wizard that installs and checks the helper app, chooses a connection method and tries a sample revision.
- Signed releases: `SHA256SUMS` with an Ed25519 signature and build provenance attestations; the helper app updates itself only from verified releases.
- Writehand logo as the extension icon and on the welcome and settings pages.
