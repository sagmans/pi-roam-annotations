# Annotations

Select text inside an assistant response in Pi Roam to attach inline notes
and send them together with your next prompt.

## Install

Requires Pi Roam `^1.10.0` and `git` on the machine running Pi Roam.
No npm package is published; install the pinned GitHub release (omit
`@v0.1.1` to follow `main`):

```sh
pi-roam plugin install git:github.com/sagmans/pi-roam-annotations@v0.1.1 --yes
```

The same source can be added on the Plugins page.

## Usage

1. Select text inside any assistant answer in a conversation.
2. Click the floating **Annotate** button that appears beside the selection.
3. Type your note and press **Enter** (**Shift+Enter** adds a newline,
   **Escape** cancels), or click **Quote only**.
4. Repeat for as many passages as you want. Queued annotations appear on a
   compact tab row inside the prompt composer above the text input and persist
   per conversation in `localStorage`.
5. Type an optional additional prompt and send. All queued annotations are
   included automatically in the submitted message.

Queued annotations are formatted as standard Markdown blockquotes followed by
each note, so Pi Roam renders them natively inside your sent message and
passes the exact quotes and notes to the agent.

## Limits

- Up to 20 queued annotations per conversation.
- Quotes are clipped to 1,200 characters and notes to 2,000 characters.
- Only assistant answers (`article[data-transcript-answer]`) trigger the
  selection popup.
- Queue state lives in browser `localStorage` under
  `sagmans.annotations.v1:<session>:<conversation>`.

## Develop

`npm run check` needs Node 26.15.1 or newer (Pi Roam's `plugin check`). Run
`scripts/setup-hooks` once after cloning to enable the Git hooks.

```sh
npm install --ignore-scripts
npm run format
npm run check
```

## Contributing

Public bug reports are welcome; external contributions are not accepted. See
[CONTRIBUTING.md](CONTRIBUTING.md). Report security issues privately per
[SECURITY.md](SECURITY.md).

## License

MIT No-Claude License (MIT-NC), see [LICENSE](LICENSE).
