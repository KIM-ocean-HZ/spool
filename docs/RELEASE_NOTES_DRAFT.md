<!--
Draft for the release that carries P32 (and the MCP card and new Chinese from 2026-11-21).
Before publishing: pick the version, replace every {VERSION}, fill in the sizes and the two sha256 lines,
rename this file to RELEASE_NOTES_v{VERSION}.md, delete this comment.
-->

Spool is a small Mac and Windows app for work that takes weeks — an application, a dissertation, a decision you keep weighing up. When you find something worth keeping in any app, copy it, tap ⌥ twice (Ctrl on Windows), and write a line on what you make of it; it's saved to the project with where it came from. When you're ready, hand the whole project to any AI: paste it, or let an AI app read it directly over MCP.

**v{VERSION} is about finding your way around a long project**: a new rail beside the timeline, search that takes your words one by one, and ⌘F that starts in the project in front of you.

## Download

**macOS** — `Spool_{VERSION}_aarch64.dmg` · {SIZE} MB · Apple Silicon (M1 or later), macOS 11 or newer

The macOS build is signed and notarized with a Developer ID, so it opens without the "unidentified developer" warning. `Spool-macOS-arm64.dmg` is the same file under a fixed name, for direct-download links — either name works.

**Windows** — `Spool_{VERSION}_x64-setup.exe` · {SIZE} MB · Windows 10 or 11, x64

The Windows installer is **not code-signed**, so SmartScreen warns once before it will install (*More info → Run anyway*). It installs for your user only and needs no administrator rights. `Spool-windows-x64-setup.exe` is the same file under a fixed name.

```
sha256  {SHA256}  Spool_{VERSION}_aarch64.dmg
sha256  {SHA256}  Spool_{VERSION}_x64-setup.exe
```

**Upgrading changes nothing in your database** — it stays at schema v39. AI apps that are already connected keep running the old version until you quit and reopen them.

## New

**Getting around a long project**

- **A new rail beside the timeline.** One tick per block: the longest are what you wrote, shorter ones what you captured, the shortest what an AI wrote. Drag along it and the timeline moves with your hand; click a tick to go to that block. Rest the pointer on it and a list opens, showing each block by the first line of your note, or of the block itself if you left none.
- **In a block longer than the screen, a line at the top says which one you are in** — its number and your note. Click it to go back to where the block starts.
- **↓ and ↑ carry on from the block in front of you**, instead of jumping back to the one you last clicked.

**Search**

- **Several words are looked for one by one.** `letters deadline` finds blocks that hold both words, wherever they are; before, the two had to stand side by side. Blocks with the words together come first, then blocks with all of them, then blocks with only some — those say which word is missing. The same goes for an AI searching your library over MCP.
- **⌘F (Ctrl+F) looks in the project you have open.** Press it again to look in every project. While you are editing a block, it looks in that block.
- **The result you are on opens up.** In the list for every project, it shows the whole paragraph around the match, up to 12 lines, so you can tell whether it is the one you want before you go there.

**Capture**

- **Capture a screenshot straight after taking it (macOS).** Double-tap ⌥ while the small preview is still in the corner of the screen: the card opens at once, you can write your note, and the picture is added when macOS has saved it, even if you have pressed Enter by then. Until now you had to wait for the preview to go away.

**Working with an AI**

- **What Spool tells an AI when it connects now arrives whole.** That text had grown to 18,500 characters, and at least one widely used AI app keeps only the first 4,096, so Spool's rules for writing back never reached it. It is now under 4,000, with the six that matter most at the top — among them: say which block a new one builds on, offer to attach a file you wrote, and "waiting for your click" is not "done".
- **If MCP is off, Spool asks once whether to turn it on.** A card explains what it does and takes you to the setting; whichever button you choose, it does not ask again. The MCP switches no longer say "experimental". Their defaults have not changed.

## Changed

- **Pressing a key or clicking between the two taps cancels a double-tap of ⌥ (macOS).** Typing two special characters in a row, or ⌥-clicking quickly, no longer opens the capture card. Windows already worked this way.
- **Double-tap ⇧ to switch the capture target is now off unless you turn it on**, in Settings → Shortcuts. If you never touched that switch, it is off after this upgrade.
- **In the app, an English word matches from its start**: `plan` finds *plans* and *planning*, and no longer *explanation*. An AI's search matches whole words.
- **When the out-of-date check quotes a linked folder, it stores the quote once per project**, as a whole sentence, with the section it came from. Before, one sentence that overturned three blocks was stored three times.
- **The Chinese interface and sample projects have been translated again** from the English.

## Fixed

- **Finding a word in a block longer than the screen** could leave the word out of sight. The timeline now stops on the word itself, and a match inside a link is marked like any other.
- **The green dot beside a project** now goes out once you have seen the new block, even if that block is very long or was folded into a line of corrections. Splitting a project no longer lights up every part, and moving or copying an AI's old blocks no longer lights the project they go to.
- **Clicking ▲ or ▼ in the find bar** no longer takes the keyboard away from it: Enter goes on to the next match, and typing changes the word.
- **The library checkup** no longer reports a picture's own name as a leaked internal ID.
- **The capture card** writes out a picture's size in full; for large pictures it was cut off.
- **The explanation under "Pause the capture gesture"** said the opposite of what the switch does.

---

**Spool's main process still makes no network connections.** Content leaves this machine on exactly three routes, all of them yours to switch on: an MCP client you connected, a CLI engine subprocess on macOS (Claude Code, Codex CLI — including the copy inside the ChatGPT desktop app — or Gemini CLI), and the `spool-ai` subprocess, if you gave it a key.
