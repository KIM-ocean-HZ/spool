import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  FIX_CARD_COMMAND,
  OVERLAY_BREAK_EVENT,
  OVERLAY_LANGUAGE_EVENT,
  OVERLAY_SCHEME_EVENT,
  OVERLAY_SHOT_EVENT,
  OVERLAY_THEME_EVENT,
  UPDATE_OVERLAY_SHOT_COMMAND,
} from './overlayProtocol';

// 情人节限定版 (2026-08-19). The 经典-toast-in-a-情人节-build bug (Ocean:「捕捉浮窗仍然是
// classic的ui啊」) had one property that makes it worth a test at all: it was invisible to every
// check we run. It compiled, it type-checked, every test passed, and the only place it showed up
// was a cream card floating over someone's screen — because the theme had been wired to a
// broadcast that cannot cross the overlay's process boundary.
//
// What actually keeps the toast themed now is a Rust emit, so that is what these pin: the two
// halves of the wire are still called the same thing, and the theme is still pushed in the SAME
// handler as the language. Deleting either emit — or renaming one side — turns the toast 经典
// again with nothing else going red.
const rust = (file: string) =>
  readFileSync(fileURLToPath(new URL(`../../../src-tauri/src/${file}`, import.meta.url)), 'utf8');
const overlayRs = rust('overlay.rs');

describe('overlay wire protocol ↔ overlay.rs', () => {
  it('names the same events on both sides', () => {
    expect(overlayRs).toContain(`const LANGUAGE_EVENT: &str = "${OVERLAY_LANGUAGE_EVENT}";`);
    expect(overlayRs).toContain(`const THEME_EVENT: &str = "${OVERLAY_THEME_EVENT}";`);
    // P9B-1 (2026-10-14): 深浅色 rides the same wire, for the same reason.
    expect(overlayRs).toContain(`const SCHEME_EVENT: &str = "${OVERLAY_SCHEME_EVENT}";`);
  });

  it('pushes the theme with every show, alongside the language', () => {
    // The one arm of on_main_message every displayable kind goes through, so an emit here
    // reaches the toast, the notice, the undo card and the break card alike.
    // ⚠️ Matched by its shape rather than by a literal list, so ADDING a kind cannot break
    // this test — while dropping a kind OUT of the arm still can, which is the failure that
    // matters: a card shown from its own arm would render 经典 in a 情人节 build, exactly the
    // 2026-08-19 bug above.
    const arm = /"show"(?: \| "[a-z-]+")+ =>/.exec(overlayRs);
    expect(arm, 'the show/notice/undo/break arm of on_main_message').not.toBeNull();
    const handler = overlayRs.slice(arm!.index, overlayRs.indexOf('fn ui_language'));
    expect(handler).toContain('LANGUAGE_EVENT');
    expect(handler).toContain('THEME_EVENT');
    // P9B-1: and so is 深浅色 — a card shown without it would be light on a dark system.
    expect(handler).toContain('SCHEME_EVENT');
    // 休息提醒 (2026-08-22): the break card is themed by being in that same arm, not by an
    // emit of its own — so what is pinned is its membership.
    expect(arm![0]).toContain('"break"');
    expect(handler).toContain(`"${OVERLAY_BREAK_EVENT}"`);
  });

  // P3-3 (2026-10-02). The 「固定窗口」 switch only flips a colour on the card; what keeps a fixed
  // card up is the main process hearing it. If the command drops out of the helper's handler
  // list the invoke fails into a console.warn, the card still LOOKS fixed — and the next click
  // outside closes it. Nothing else would go red.
  it('registers the 固定窗口 command and relays it to the main process', () => {
    const handlers = /generate_handler!\[([\s\S]*?)\]/.exec(overlayRs);
    expect(handlers, 'the helper process invoke_handler').not.toBeNull();
    expect(handlers![1]).toContain(FIX_CARD_COMMAND);
    expect(overlayRs).toContain(`fn ${FIX_CARD_COMMAND}(fixed: bool)`);
    expect(overlayRs).toContain('"fixed" => crate::capture::on_overlay_fixed(');
  });

  // P32-10 (2026-12-22). The card that waits for its screenshot is told how that ended by the main
  // window, through Rust. A name that no longer matches fails into a console.warn, and the card says
  // 「图还在存」 for ever while the picture is already in the project.
  it('carries the late screenshot from the main window to the card', () => {
    const handlers = /generate_handler!\[([\s\S]*?)\]/.exec(rust('lib.rs'));
    expect(handlers![1]).toContain(`capture::${UPDATE_OVERLAY_SHOT_COMMAND},`);
    expect(rust('capture.rs')).toMatch(
      new RegExp(`fn ${UPDATE_OVERLAY_SHOT_COMMAND}\\(payload: [\\s\\S]{0,120}"t": "shot", "payload": payload`),
    );
    expect(overlayRs).toMatch(new RegExp(`"shot" => \\{[\\s\\S]{0,200}"${OVERLAY_SHOT_EVENT}"`));
  });
});
