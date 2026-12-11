# tampermonkey-scripts

A collection of small quality-of-life userscripts for various websites.

All scripts are completely free to use.

## Scripts

### Reddit

| Script | Description & Usage | Link |
| --- | --- | --- |
| Keep Videos Playing | Prevents videos from automatically pausing when switching tabs, switching windows or scrolling down to the comments. Works automatically after installation; no configuration required. | [View script](./Reddit/keep-videos-playing.user.js) |

### YouTube

| Script | Description & Usage | Link |
| --- | --- | --- |
| One Click Hide Notifications | Adds an **×** button to individual notifications in YouTube's notification menu (bell icon). Clicking it performs YouTube's built-in "Hide this notification" action without having to open the three-dot menu. Supports English and Dutch. | [View script](./Youtube/NotificationHideButton.user.js) |
| A-B Repeat | Repeats a specific section of a video or song between two timestamps. Press **Shift + L** to open or close the settings panel, where you can manually enter timestamps, set loop points and toggle looping. Supports YouTube and YouTube Music. Settings are remembered per video. | [View script](./Youtube/AB-Repeat.user.js) |

#### A-B Repeat — Keyboard Shortcuts

| Shortcut | Action |
| --- | --- |
| `Shift + L` | Show or hide the settings panel |
| `A` | Set the start of the loop to the current playback time |
| `B` | Set the end of the loop to the current playback time |
| `L` | Enable or disable looping |
| `R` | Reset both loop points and disable looping |

Timestamps can also be entered manually in the settings panel, using formats such as `90`, `1:30` or `1:30.5`.

## Installation

1. Install [Tampermonkey](https://www.tampermonkey.net/).
2. Open the desired script from the list above.
3. Click **Raw** to launch the Tampermonkey installation.
4. Click **Install** and refresh the website.

## Support

All scripts are completely free to use.

If you find them useful, consider supporting me with a small donation!

[![Ko-fi](https://ko-fi.com/img/githubbutton_sm.svg)](https://ko-fi.com/miloszboghe)

## Feedback

Found a bug or have an idea for another quality-of-life improvement? Feel free to open an issue!