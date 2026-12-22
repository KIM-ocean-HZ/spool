use serde::{Deserialize, Serialize};
#[cfg(target_os = "macos")]
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc;
#[cfg(target_os = "macos")]
use std::sync::Mutex;
use std::thread;
use std::time::Duration;
#[cfg(target_os = "macos")]
use std::time::Instant;
use tauri::menu::{CheckMenuItemBuilder, MenuBuilder, MenuItemBuilder, SubmenuBuilder};
use tauri::{AppHandle, Emitter, Manager, Monitor, PhysicalPosition, Runtime};

// Short-lived cache for the frontmost-app query. Each rapid double-tap capture would
// otherwise spawn its own osascript subprocess — across 5+ captures/sec the kernel
// schedules them aggressively, which lengthens CGEventTap callback latency on our
// run-loop thread and breaks the double-tap window detection. 2s is tight enough that
// a user who switches apps gets a fresh value within the next-capture window.
// ⚠️ 2026-10-18 (Ocean, 〈HAI- Lecture5〉): the clock alone is not enough — two windows of one
// browser are one app but two sources, and a capture from the other window inside the 2 s took
// the first one's tab title. The cache is also keyed on the window server's front window.
#[cfg(target_os = "macos")]
const FRONTMOST_CACHE_MS: u128 = 2000;

// Foreground-app attribution, split into two fields so one query can serve both uses
// without conflict:
//   - `app`    : the plain app name, fed to `tell application "X" to activate` for
//                focus-restore — must stay a valid app name.
//   - `source` : the provenance label stored on the block. For Safari / Chromium
//                browsers this is the active tab's title; for everything else (and
//                whenever the tab title can't be read) it falls back to the app name.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ForegroundApp {
    pub app: String,
    pub source: String,
}

#[cfg(target_os = "macos")]
struct FrontmostCache {
    value: Option<ForegroundApp>,
    at: Instant,
    /// The front ordinary window (owner pid, window number) when the value was read.
    window: Option<(i32, u32)>,
}

#[cfg(target_os = "macos")]
static FRONTMOST_CACHE: Mutex<Option<FrontmostCache>> = Mutex::new(None);

// Foreground-app attribution. The AppleScript carries a built-in `with timeout` so a
// stuck System Events bridge can't freeze capture, and the outer thread+channel adds a
// hard wall-clock cap so even an unkillable osascript can't block beyond the budget.
// Caller (JS) also has its own 800ms race, but defense in depth keeps the §16 hot-path
// SLO ("<200ms keypress → toast") realistic even when this returns slowly.
// ⚠️ `(async)`：下面那个 `recv_timeout` **最长等 2200ms**。放在主线程上就是 2.2 秒的
// 冻窗口 —— 和 `probe_browser_automation` 上面那段说的是同一件事，那条早就加了，这条漏了。
#[tauri::command(async)]
pub fn get_foreground_app() -> Option<ForegroundApp> {
    #[cfg(target_os = "macos")]
    {
        let now = Instant::now();
        let window = onscreen_windows().first().map(|w| (w.pid, w.number));
        // Cache hit: avoid spawning a fresh osascript subprocess. Critical for
        // rapid-fire captures — see FRONTMOST_CACHE_MS comment for why this matters
        // for double-tap CGEventTap reliability.
        if let Ok(cache) = FRONTMOST_CACHE.lock() {
            if let Some(c) = cache.as_ref() {
                if now.duration_since(c.at).as_millis() < FRONTMOST_CACHE_MS && c.window == window {
                    return c.value.clone();
                }
            }
        }
        // Cache miss: query osascript (with the existing thread+timeout guard so
        // a stuck osascript can't freeze the calling IPC thread). The budget allows
        // for two sequential osascript calls — frontmost process, then browser tab.
        let (tx, rx) = mpsc::channel::<Option<ForegroundApp>>();
        thread::spawn(move || {
            let _ = tx.send(macos_frontmost_via_osascript());
        });
        let result = rx.recv_timeout(Duration::from_millis(2200)).ok().flatten();
        // Update cache even on None — a known-broken osascript shouldn't be re-tried
        // every capture; let it cool down for FRONTMOST_CACHE_MS.
        if let Ok(mut cache) = FRONTMOST_CACHE.lock() {
            *cache = Some(FrontmostCache {
                value: result.clone(),
                at: now,
                window,
            });
        }
        result
    }
    // Windows: the Win32 foreground chain, no cache and no subprocess — it is three
    // syscalls, so the reason the macOS path needs a cache does not exist here.
    //
    // ⚠️ `source` is the WINDOW CAPTION, not a browser tab read: for a browser the caption
    // already ends in the tab title, and for everything else it is the document name. It
    // is not the same guarantee as the macOS AppleScript tab read, and the port does not
    // pretend otherwise (INVESTIGATION_WINDOWS_PORT §4.1 #5).
    #[cfg(target_os = "windows")]
    {
        let (app, caption) = crate::win32::foreground_app()?;
        let source = browser_caption(&app, &caption);
        Some(ForegroundApp { app, source })
    }
    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    {
        None
    }
}

/// Windows: a browser's window caption is the page title plus the browser's own tail
/// (P13, DISCOVERED-20261106-8: 「P13 Edge 复制测试 and 2 more pages - Profile 1 - Microsoft​ Edge」).
/// Cut only the tails seen on real captions, and only for those browsers; anything else — another
/// program, a caption that does not end in the brand, a title that would come out empty — comes
/// back untouched. Edge writes `Microsoft\u{200B} Edge` (a zero-width space in its own name): that
/// character is matched only there, never stripped from a page title.
#[cfg_attr(not(target_os = "windows"), allow(dead_code))]
fn browser_caption(exe: &str, caption: &str) -> String {
    let edge = exe.eq_ignore_ascii_case("msedge");
    let brands: &[&str] = if edge {
        &[" - Microsoft\u{200B} Edge", " - Microsoft Edge"]
    } else if exe.eq_ignore_ascii_case("chrome") {
        &[" - Google Chrome"]
    } else if exe.eq_ignore_ascii_case("firefox") {
        &[" \u{2014} Mozilla Firefox", " - Mozilla Firefox"]
    } else {
        return caption.to_string();
    };
    let Some(mut rest) = brands.iter().find_map(|b| caption.strip_suffix(b)) else {
        return caption.to_string();
    };
    let number = |n: &str| !n.is_empty() && n.bytes().all(|c| c.is_ascii_digit());
    if edge {
        // `… - Profile 2`: Edge's name for a profile nobody named. A profile the user named stays —
        // it cannot be told apart from the end of a page title.
        if let Some((head, tail)) = rest.rsplit_once(" - ") {
            if tail.strip_prefix("Profile ").is_some_and(number) {
                rest = head;
            }
        }
        // `… and 2 more pages` / `… and 1 more page`: the window's other tabs.
        if let Some((head, tail)) = rest.rsplit_once(" and ") {
            if tail.strip_suffix(" more pages").or_else(|| tail.strip_suffix(" more page")).is_some_and(number) {
                rest = head;
            }
        }
    }
    let rest = rest.trim();
    if rest.is_empty() {
        caption.to_string()
    } else {
        rest.to_string()
    }
}

#[cfg(target_os = "macos")]
fn macos_frontmost_via_osascript() -> Option<ForegroundApp> {
    // DISCOVERED-20261112-10: System Events does not answer while macOS's 「Spool wants to control
    // System Events」 dialog is still up (or at all, once refused) — and wait_for_consent below keeps
    // the capture on its 1 s, so the first capture after a fresh install used to land with no source.
    // The window server names the app whose window is in front without any grant (owner names need
    // none; only window titles are Screen Recording's), so that block now carries the app's name.
    let (app, pid) = macos_frontmost_process().or_else(frontmost_window_owner)?;
    // Browser tab title when available, else the app name. A failed/absent tab read
    // (no window, Automation permission not yet granted, unsupported app) just falls
    // back — capture still gets a usable source.
    let source = browser_tab_title(&app, pid).unwrap_or_else(|| app.clone());
    Some(ForegroundApp { app, source })
}

/// The frontmost process's name, and its pid when System Events gave one (the pid is what finds
/// the process's windows in the window server — browser_tab_title).
#[cfg(target_os = "macos")]
fn macos_frontmost_process() -> Option<(String, Option<i32>)> {
    let out = osascript(&[
        // ⚠️ The parentheses matter: without them AppleScript reads `{…} of first process` first
        // and then fails on the `whose` (-1728). osacompile does not catch it — only a run does.
        "tell application \"System Events\" to get {name, unix id} of (first process whose frontmost is true)",
    ])?;
    name_and_pid(&out)
}

/// `Google Chrome, 49341` (an AppleScript list as osascript prints it) → name and pid. Output
/// without a pid on the end is taken whole as the name.
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
fn name_and_pid(out: &str) -> Option<(String, Option<i32>)> {
    let out = out.trim();
    if out.is_empty() {
        return None;
    }
    match out.rsplit_once(", ").map(|(name, pid)| (name, pid.trim().parse::<i32>())) {
        Some((name, Ok(pid))) if !name.is_empty() => Some((name.to_string(), Some(pid))),
        _ => Some((out.to_string(), None)),
    }
}

/// Run an AppleScript (one line per `-e`) under a 1 s Apple-event timeout; its trimmed output,
/// None on failure or when it printed nothing.
#[cfg(target_os = "macos")]
fn osascript(lines: &[&str]) -> Option<String> {
    let started = Instant::now();
    let output = osascript_within(1, lines).output().ok()?;
    if !output.status.success() {
        // Ran out its time: errAETimeout, or — not hanging on how osascript words it — a failure
        // that took the whole second.
        let timed_out = String::from_utf8_lossy(&output.stderr).contains("(-1712)")
            || started.elapsed() >= Duration::from_millis(950);
        if timed_out {
            wait_for_consent(lines);
        }
        return None;
    }
    let text = String::from_utf8(output.stdout).ok()?;
    let trimmed = text.trim();
    (!trimmed.is_empty()).then(|| trimmed.to_string())
}

#[cfg(target_os = "macos")]
fn osascript_within(secs: u32, lines: &[&str]) -> std::process::Command {
    let mut cmd = std::process::Command::new("osascript");
    cmd.args(["-e", &format!("with timeout of {secs} seconds")]);
    for line in lines {
        cmd.args(["-e", line]);
    }
    cmd.args(["-e", "end timeout"]);
    cmd
}

// DISCOVERED-20261030-2: the first Apple event Spool sends to System Events (or to a browser)
// makes macOS ask the user for Automation, and macOS takes that dialog down when the event's own
// timeout runs out — after 1 s here, before anyone can click it (SIGSTOP on osascript changes
// nothing; only a longer timeout in the script keeps it up, P0 dry run 10-30). So the capture
// keeps its 1 s and goes on without a source, and the same script is sent once more in the
// background with time to answer. One at a time: a System Events that is merely stuck costs one
// waiting osascript, not one per capture.
#[cfg(target_os = "macos")]
static CONSENT_WAIT: AtomicBool = AtomicBool::new(false);
#[cfg(target_os = "macos")]
const CONSENT_WAIT_SECS: u32 = 120;

#[cfg(target_os = "macos")]
fn wait_for_consent(lines: &[&str]) {
    if CONSENT_WAIT.swap(true, Ordering::SeqCst) {
        return;
    }
    let lines: Vec<String> = lines.iter().map(|l| l.to_string()).collect();
    thread::spawn(move || {
        let lines: Vec<&str> = lines.iter().map(String::as_str).collect();
        let _ = osascript_within(CONSENT_WAIT_SECS, &lines).output();
        CONSENT_WAIT.store(false, Ordering::SeqCst);
    });
}

// Read the active tab's title for a supported browser. Returns None for any other app,
// when the browser has no open window, or when macOS Automation permission hasn't been
// granted for that browser yet (first read triggers the system prompt). The browser
// name reaching `tell application` is always one of the hard-coded match arms — never
// raw osascript output — so there is no command-injection surface.
//
// ⭐ 2026-10-18 (Ocean, 〈HAI- Lecture5〉): **which window** is not the browser's `front window`.
// With several Chrome windows open, the first captures out of the lecture PDF were all labelled
// with another window's tab, 「Sign in successful | Claude Platform」. The browser's own window
// order is its idea, not the screen's; the window server's front-to-back order is what the user
// sees. So: every window's frame + active tab from the browser, and the one whose frame is the
// frontmost of this browser's windows on screen wins. `front window` stays as the fallback — a
// browser that cannot give frames (or no frame matched) behaves exactly as before.
#[cfg(target_os = "macos")]
fn browser_tab_title(app: &str, pid: Option<i32>) -> Option<String> {
    let (tab_of_w, tab_of_front) = match app {
        "Safari" => ("name of current tab of w", "name of current tab of front window"),
        "Google Chrome" | "Microsoft Edge" | "Brave Browser" | "Arc" => {
            ("title of active tab of w", "title of active tab of front window")
        }
        _ => return None,
    };
    let tell = format!("tell application \"{app}\"");
    let record = format!(
        "set out to out & (item 1 of b) & \",\" & (item 2 of b) & \",\" & (item 3 of b) & \",\" & (item 4 of b) & (character id 31) & ({tab_of_w}) & (character id 30)"
    );
    let windows = osascript(&[
        &tell,
        "set out to \"\"",
        "repeat with w in windows",
        "try",
        "set b to bounds of w",
        &record,
        "end try",
        "end repeat",
        "return out",
        "end tell",
    ])
    .map(|out| browser_windows(&out))
    .unwrap_or_default();
    let on_screen: Vec<Frame> = match pid {
        Some(pid) => onscreen_windows().into_iter().filter(|w| w.pid == pid).map(|w| w.bounds).collect(),
        None => Vec::new(),
    };
    if let Some(w) = window_the_user_is_in(&on_screen, &windows).or(windows.first()) {
        return (!w.title.is_empty()).then(|| w.title.clone());
    }
    // No frames at all (a browser that does not script `bounds`): the old single question.
    osascript(&[&format!("{tell} to get {tab_of_front}")])
}

/// x, y, width, height in global points, top-left origin — both the window server's
/// `kCGWindowBounds` and AppleScript's `bounds` (as left, top, right, bottom) use that space.
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
type Frame = (f64, f64, f64, f64);

/// One of a browser's windows as its scripting interface reported it.
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
#[derive(Debug, Clone, PartialEq)]
struct BrowserWindow {
    frame: Frame,
    title: String,
}

/// Parse browser_tab_title's script output: records split by U+001E, each
/// `left,top,right,bottom` U+001F `title`. In the browser's own window order.
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
fn browser_windows(out: &str) -> Vec<BrowserWindow> {
    out.split('\u{1e}')
        .filter_map(|rec| {
            let (bounds, title) = rec.split_once('\u{1f}')?;
            let n: Vec<f64> = bounds.trim().split(',').filter_map(|v| v.trim().parse().ok()).collect();
            let [l, t, r, b] = n[..] else { return None };
            Some(BrowserWindow { frame: (l, t, r - l, b - t), title: title.trim().to_string() })
        })
        .collect()
}

/// The browser window the user is in: the frontmost of the browser's on-screen windows
/// (`on_screen`, front to back) that is one of `windows`, recognised by its frame. Frames
/// that match none (a find bar, a bubble, a Stage Manager thumbnail) are stepped over.
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
fn window_the_user_is_in<'a>(on_screen: &[Frame], windows: &'a [BrowserWindow]) -> Option<&'a BrowserWindow> {
    let close = |a: f64, b: f64| (a - b).abs() <= 1.0;
    on_screen.iter().find_map(|&(x, y, w, h)| {
        windows.iter().find(|bw| {
            let (bx, by, bwid, bh) = bw.frame;
            close(bx, x) && close(by, y) && close(bwid, w) && close(bh, h)
        })
    })
}

#[derive(Debug, Deserialize)]
pub struct TrayTarget {
    pub id: String,
    pub label: String,
    pub is_current: bool,
}

// UI copy for the fixed tray items, pushed from JS (lib/i18n) so the menu follows the
// language setting. Defaults (used for the pre-webview menu at setup()) are Chinese —
// the product default; useTrayMenu re-pushes localized labels as soon as settings load.
#[derive(Debug, Clone, Deserialize)]
pub struct TrayLabels {
    pub current_none: String,
    pub current_prefix: String,
    pub switch_target: String,
    pub no_threads: String,
    // 2026-08-22: 「暂停捕捉手势」那一项的字。⚠️ 兜底那份(下面 Default)不提按键名 ——
    // 它是 webview 起来之前的菜单,而两个平台的手势不是同一个键(⌥ / Ctrl)。
    // JS 那侧按平台把键名补进去(useTrayMenu)。
    pub pause_capture: String,
    pub open: String,
    pub new_thread: String,
    pub settings: String,
    pub quit: String,
}

// The same words useTrayMenu sends once the webview is up (P22A: English too, by the UI
// language the app last saved, so an English install never flashes a Chinese menu).
impl Default for TrayLabels {
    fn default() -> Self {
        let l = |zh: &str, en: &str| crate::mcp::zh_en(zh, en);
        Self {
            current_none: l("当前目标：（无）", "Current target: (none)"),
            current_prefix: l("当前目标：", "Current target:  "),
            switch_target: l("切换捕捉目标", "Switch capture target"),
            no_threads: l("（暂无项目）", "(no projects yet)"),
            pause_capture: l("暂停捕捉手势", "Pause the capture gesture"),
            open: l("打开 Spool", "Open Spool"),
            new_thread: l("新建项目", "New project"),
            settings: l("设置", "Settings"),
            quit: l("退出 Spool", "Quit Spool"),
        }
    }
}

const TRAY_ID: &str = "main";
const SET_TARGET_PREFIX: &str = "set_target:";

#[tauri::command]
pub fn set_tray_targets<R: Runtime>(
    app: AppHandle<R>,
    current_label: String,
    targets: Vec<TrayTarget>,
    labels: Option<TrayLabels>,
) -> Result<(), String> {
    let tray = app.tray_by_id(TRAY_ID).ok_or("tray not found")?;
    let labels = labels.unwrap_or_default();
    let menu =
        build_tray_menu(&app, &current_label, &targets, &labels).map_err(|e| e.to_string())?;
    tray.set_menu(Some(menu)).map_err(|e| e.to_string())?;
    Ok(())
}

pub fn build_tray_menu<R: Runtime>(
    app: &AppHandle<R>,
    current_label: &str,
    targets: &[TrayTarget],
    labels: &TrayLabels,
) -> tauri::Result<tauri::menu::Menu<R>> {
    let label_text = if current_label.is_empty() {
        labels.current_none.clone()
    } else {
        format!("{}{current_label}", labels.current_prefix)
    };
    let current_item = MenuItemBuilder::with_id("current_label", label_text)
        .enabled(false)
        .build(app)?;

    let mut switch = SubmenuBuilder::new(app, &labels.switch_target);
    if targets.is_empty() {
        let empty = MenuItemBuilder::with_id("targets_empty", &labels.no_threads)
            .enabled(false)
            .build(app)?;
        switch = switch.item(&empty);
    } else {
        for t in targets {
            let marker = if t.is_current { "● " } else { "    " };
            let label = format!("{marker}{}", t.label);
            let id = format!("{SET_TARGET_PREFIX}{}", t.id);
            let item = MenuItemBuilder::with_id(id, label).build(app)?;
            switch = switch.item(&item);
        }
    }
    let switch_sub = switch.build()?;

    // 「暂停捕捉手势」(2026-08-22)。勾是从 CAPTURE_DISABLED 现读的,不是 JS 推上来的一份
    // 副本 —— 菜单上写着的就是手势此刻的处境,两边对不上是不可能的。状态变了以后菜单由
    // JS 重推一次(useTrayMenu 的依赖里有它),和「切换捕捉目标」那个 ● 是同一条路。
    let pause = CheckMenuItemBuilder::with_id("toggle_capture", &labels.pause_capture)
        .checked(capture_disabled())
        .build(app)?;

    let open = MenuItemBuilder::with_id("open", &labels.open).build(app)?;
    let new_thread = MenuItemBuilder::with_id("new_thread", &labels.new_thread).build(app)?;
    let settings = MenuItemBuilder::with_id("settings", &labels.settings).build(app)?;
    let quit = MenuItemBuilder::with_id("quit", &labels.quit).build(app)?;

    let menu = MenuBuilder::new(app)
        .item(&current_item)
        .separator()
        .item(&switch_sub)
        .item(&pause)
        .separator()
        .items(&[&open, &new_thread, &settings])
        .separator()
        .item(&quit)
        .build()?;
    Ok(menu)
}

pub fn handle_menu_event<R: Runtime>(app: &AppHandle<R>, id: &str) {
    if let Some(thread_id) = id.strip_prefix(SET_TARGET_PREFIX) {
        // Pure state toggle (§9.2 v2.10): emit so the store flips is_capture_target, but do
        // NOT show/focus the main window — toggling the target while working elsewhere must
        // never pull Spool forward (§14.3). The hidden main window's listener still applies it.
        let _ = app.emit(
            "tray-action",
            serde_json::json!({ "kind": "set_target", "id": thread_id }),
        );
        return;
    }
    match id {
        // ⭐ 这一项才是 D-k 的重点:真实场景是人正在别的 app 里被抢,让他先切回主窗翻设置
        // 等于没做。所以和 set_target 一样 —— ⛔ 只翻状态,绝不把主窗拉到前面来。
        "toggle_capture" => {
            let next = !capture_disabled();
            apply_capture_disabled(app, next);
            // 新值由 Rust 算好带过去,JS 照单存下来。让 JS 自己 !current 会有一个真实的
            // 错法:它手上那份可能还是上一次点击之前的。
            let _ = app.emit(
                "tray-action",
                serde_json::json!({ "kind": "capture_disabled", "value": next }),
            );
        }
        "open" => show_main_window(app),
        "new_thread" => {
            show_main_window(app);
            let _ = app.emit("tray-action", serde_json::json!({ "kind": "new_thread" }));
        }
        "settings" => {
            show_main_window(app);
            let _ = app.emit("tray-action", serde_json::json!({ "kind": "settings" }));
        }
        "quit" => app.exit(0),
        _ => {}
    }
}

pub fn show_main_window<R: Runtime>(app: &AppHandle<R>) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.show();
        let _ = w.unminimize();
        let _ = w.set_focus();
    }
}

// Global full-text-search shortcut (PLAN_EN.md §9.10 / Phase 7): ⌘⇧F on macOS,
// Ctrl+⇧F elsewhere. Registered and re-registered alongside the capture shortcut;
// pressing it surfaces the main window and emits `search-trigger` so the in-window
// search overlay opens even when Spool was hidden.
#[cfg(desktop)]
pub fn search_accelerator() -> tauri_plugin_global_shortcut::Shortcut {
    use tauri_plugin_global_shortcut::{Code, Modifiers, Shortcut};
    #[cfg(target_os = "macos")]
    let mods = Modifiers::SUPER | Modifiers::SHIFT;
    #[cfg(not(target_os = "macos"))]
    let mods = Modifiers::CONTROL | Modifiers::SHIFT;
    Shortcut::new(Some(mods), Code::KeyF)
}

// §9.13 frictionless undo: the *preferred* global undo accelerator — ⌘Z (Ctrl+Z off
// macOS). Registered only while the capture toast is showing (see register_undo_shortcut)
// so it doesn't shadow every other app's Cmd+Z; for those few seconds it lets the user
// undo a mis-capture without switching back to Spool.
#[cfg(desktop)]
pub fn undo_accelerator() -> tauri_plugin_global_shortcut::Shortcut {
    use tauri_plugin_global_shortcut::{Code, Modifiers, Shortcut};
    #[cfg(target_os = "macos")]
    let mods = Modifiers::SUPER;
    #[cfg(not(target_os = "macos"))]
    let mods = Modifiers::CONTROL;
    Shortcut::new(Some(mods), Code::KeyZ)
}

// Fallback global undo accelerator — ⌥Z (Option+Z) — used only if ⌘Z can't be grabbed.
// ⌥ is rarely a primary modifier, so this never collides with another app's undo.
#[cfg(desktop)]
pub fn undo_fallback_accelerator() -> tauri_plugin_global_shortcut::Shortcut {
    use tauri_plugin_global_shortcut::{Code, Modifiers, Shortcut};
    Shortcut::new(Some(Modifiers::ALT), Code::KeyZ)
}

// =============================================================================
// Runtime-configurable shortcuts (PLAN_EN.md §19.1)
// =============================================================================
//
// The capture/search accelerators are user-configurable from the Settings panel.
// `ShortcutConfig` is Tauri managed state holding the *currently registered* pair —
// the global-shortcut handler matches presses against it (not hard-coded defaults),
// and `set_shortcuts` swaps the registration at runtime. Capture is an Option since
// 2026-07-07: ⌘⇧C is retired, double-tap ⌥ is the capture trigger, and a capture
// shortcut exists only when the user binds one in Settings (it stays the §20.9
// direct-write escape hatch while the collect panel is open).

#[cfg(desktop)]
pub struct ShortcutConfig {
    // ⚠️ 2026-08-22 起有一个例外:捕捉总开关(CAPTURE_DISABLED)关着的时候,这里记着用户绑的
    // 那个键,但它没有被注册。再打开时由 apply_capture_disabled 照这份记录注册回去。
    pub capture: std::sync::Mutex<Option<tauri_plugin_global_shortcut::Shortcut>>,
    pub search: std::sync::Mutex<tauri_plugin_global_shortcut::Shortcut>,
    // §9.13: the undo accelerator currently registered (Some while the capture toast is
    // visible), or None when no toast is up. Time-boxed registration keeps ⌘Z usable in
    // every other app outside the toast window.
    pub undo: std::sync::Mutex<Option<tauri_plugin_global_shortcut::Shortcut>>,
    // True while the Settings recorder is waiting for a chord (`set_shortcut_recording`).
    // Everything that registers a global shortcut on its own schedule has to consult this,
    // or it would hand the OS back the very keys the recorder is trying to read.
    pub recording: std::sync::atomic::AtomicBool,
}

// Register the global undo shortcut while the capture toast is visible. Tries ⌘Z first
// (the user's stated preference); if the OS refuses it, falls back to ⌥Z. Idempotent —
// a second capture while one toast is already up is a no-op.
#[cfg(desktop)]
pub fn register_undo_shortcut<R: Runtime>(app: &AppHandle<R>) {
    use tauri_plugin_global_shortcut::GlobalShortcutExt;
    let Some(cfg) = app.try_state::<ShortcutConfig>() else {
        return;
    };
    // Not while the user is recording a chord: ⌘Z/Ctrl+Z is exactly the key the recorder
    // has to be able to refuse out loud, and a global claim takes it before the webview.
    if cfg.recording.load(std::sync::atomic::Ordering::SeqCst) {
        return;
    }
    let mut slot = cfg.undo.lock().unwrap();
    if slot.is_some() {
        return;
    }
    let gs = app.global_shortcut();
    let primary = undo_accelerator();
    let chosen = if gs.register(primary).is_ok() {
        Some(primary)
    } else {
        let fallback = undo_fallback_accelerator();
        if gs.register(fallback).is_ok() {
            eprintln!("[undo] ⌘Z unavailable — registered ⌥Z fallback for global undo");
            Some(fallback)
        } else {
            eprintln!("[undo] failed to register any global undo shortcut");
            None
        }
    };
    *slot = chosen;
}

// Release the global undo shortcut once the toast is gone, so ⌘Z returns to the
// foreground app. No-op if nothing was registered.
#[cfg(desktop)]
pub fn unregister_undo_shortcut<R: Runtime>(app: &AppHandle<R>) {
    use tauri_plugin_global_shortcut::GlobalShortcutExt;
    let Some(cfg) = app.try_state::<ShortcutConfig>() else {
        return;
    };
    let mut slot = cfg.undo.lock().unwrap();
    if let Some(acc) = slot.take() {
        let _ = app.global_shortcut().unregister(acc);
    }
}

// =============================================================================
// 捕捉总开关 —— 一键禁用 (2026-08-22, Ocean)
// =============================================================================
//
// 他的原话:「禁用当前快捷键,放在设置里和系统顶部菜单栏的 Spool icon 里(方便在其他 app
// 里禁用快捷键)。这样能够防止使用其他带有 option 快捷键的 app 被 spool 抢占。」
//
// 一个开关同时按住两样东西:
//   ① 双击 ⌥ 手势(double_tap.rs;Windows 上是双击 Ctrl)。⭐ 被抢的感觉是从这来的:
//      两个权限都拿到之后那个 tap 是 ACTIVE 的,会把第二下 ⌥ 从事件流里删掉。
//   ② 用户自己在设置里绑的那个全局捕捉快捷键(默认没有 —— 2026-07-07 起 ⌘⇧C 就退休了,
//      所以多数人身上这一样本来就是关的)。
//
// ⛔ 停的只有这两样。MCP、主窗、右侧栏、休息提醒全部照常 —— 它不是「退出 Spool」的近义词。
// 一个因为别的 app 也要用 ⌥ 而来关它的人,不该为此把整个 Spool 关掉。
//
// ⚠️ 和「系统把 tap 关了」那条自愈路径(double_tap.rs 里的 capture-disabled 事件)不是一
// 回事:那条是「坏了,修一下」,这条是「用户故意关的,别修」。⛔ 两条永远不要合并 —— 自愈
// 去「修好」一个用户故意关掉的开关,是这块最容易犯的错。
static CAPTURE_DISABLED: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);

// 手势侧唯一的判定点在 double_tap.rs 的 on_event 开头。
// ⚠️⚠️ 那里暂停必须 `return true`(放行事件):`return false` 是把事件删掉,而那正是这个
// 开关要禁掉的行为 —— 写反一个字,功能就变成它的反面。
pub fn capture_disabled() -> bool {
    CAPTURE_DISABLED.load(std::sync::atomic::Ordering::Relaxed)
}

// 落地一次状态变化:标志 → 全局快捷键 → 菜单栏图标。设置页和菜单栏两个入口都走这里,
// 所以两边不可能各自实现出一半。
//
// 菜单里那个勾不在这儿改:它由 build_tray_menu 现读 CAPTURE_DISABLED,而状态一变 JS 那侧
// 就会重推一次菜单(useTrayMenu 的依赖里有它)。和「切换捕捉目标」那个 ● 是同一条路。
pub fn apply_capture_disabled<R: Runtime>(app: &AppHandle<R>, disabled: bool) {
    CAPTURE_DISABLED.store(disabled, std::sync::atomic::Ordering::Relaxed);
    #[cfg(desktop)]
    {
        use tauri_plugin_global_shortcut::GlobalShortcutExt;
        if let Some(cfg) = app.try_state::<ShortcutConfig>() {
            // 录制器开着的时候全局注册本来就全撤了(set_shortcut_recording),这里别去动 ——
            // 一注册就又把录制器正等着读的那个键从 webview 手里抢走了。
            if !cfg.recording.load(std::sync::atomic::Ordering::SeqCst) {
                if let Some(acc) = *cfg.capture.lock().unwrap() {
                    let gs = app.global_shortcut();
                    let _ = gs.unregister(acc);
                    if !disabled {
                        let _ = gs.register(acc);
                    }
                }
            }
        }
    }
    update_tray_icon(app, disabled);
}

// 设置页那个开关走这条。菜单栏那一项不走 —— 它在 handle_menu_event 里直接调
// apply_capture_disabled,那一下必须当场生效,不能等一个 webview 往返。
#[tauri::command]
pub fn set_capture_disabled<R: Runtime>(app: AppHandle<R>, disabled: bool) {
    apply_capture_disabled(&app, disabled);
}

// 启动时读一次。⚠️ 不能等 webview 起来再推:关着的人重开 Spool,主窗渲染完之前有一两秒的
// 空档,那段时间手势又是活的 —— 而这功能存在的理由正是「人在别的 app 里被抢」,那一两秒
// 正好是最可能撞上的时候。读法和 mcp.rs 的两个开关一样,直接读 settings.json;读不到或者
// 解析不了都算「没关」(手势照常,和这个键从来没写过是一个结果)。
pub fn load_capture_disabled() -> bool {
    let Some(dir) = crate::mcp::app_data_dir() else {
        return false;
    };
    let Ok(raw) = std::fs::read_to_string(dir.join("settings.json")) else {
        return false;
    };
    let Ok(v) = serde_json::from_str::<serde_json::Value>(&raw) else {
        return false;
    };
    let disabled = v
        .get("captureDisabled")
        .and_then(serde_json::Value::as_bool)
        .unwrap_or(false);
    CAPTURE_DISABLED.store(disabled, std::sync::atomic::Ordering::Relaxed);
    disabled
}

// 2026-07-13(新 logo):应用图标是一块不透明的圆角方块,它的 alpha 蒙版模板化之后是一坨
// 实心 —— 菜单栏用的是另一张黑色透明底的线头标(从 logo 的小号那一档来的),不是窗口图标。
// 直接存成原始 RGBA(tray.rgba,要改就从 tray.png 重新生成),省得为解 png 多拉一个 feature。
const TRAY_RGBA: &[u8] = include_bytes!("../icons/tray.rgba");
const TRAY_RGBA_SIDE: u32 = 44;

// 关着的时候菜单栏图标要看得出来。
// ⭐ 理由:这个开关会持久化,所以「关了之后忘了」是必然会发生的一件事;到那时候屏幕上唯一
// 还能说话的就是这个图标。只在菜单里打个勾不算 —— 人得先点开菜单才看得见。
//
// 做法是把 alpha 整体压到 40%:mac 上它是模板图(alpha 就是笔画),压低就是变淡;
// Windows 上那份是彩色应用图标,压低同样是变淡。⚠️ 这样就不用第二份图片资源,
// 也不用为了解码 png 把 image feature 拉进来。
pub fn tray_image<R: Runtime>(app: &AppHandle<R>, disabled: bool) -> tauri::image::Image<'static> {
    let fallback = tauri::image::Image::new(TRAY_RGBA, TRAY_RGBA_SIDE, TRAY_RGBA_SIDE);
    // ⚠️ Windows 没有模板图这回事:`icon_as_template` 是 macOS 的概念,在那边直接被忽略,
    // 所以上面那张标会被原样画出来 —— 黑的,而 Windows 11 的托盘默认就是深色。托盘图标
    // 看不见在这里不是好不好看的问题:关掉窗口只是把它藏起来,托盘是回到 app 的路,也是
    // 退出它的唯一入口。打包的应用图标是彩色的,而且 Tauri 为了窗口已经解过一次了。
    #[cfg(not(target_os = "macos"))]
    let base = app.default_window_icon().cloned().map(|i| i.to_owned()).unwrap_or(fallback);
    #[cfg(target_os = "macos")]
    let base = {
        let _ = app;
        fallback
    };
    if !disabled {
        return base;
    }
    let (w, h) = (base.width(), base.height());
    let mut rgba = base.rgba().to_vec();
    for px in rgba.chunks_exact_mut(4) {
        px[3] = (u16::from(px[3]) * 2 / 5) as u8;
    }
    tauri::image::Image::new_owned(rgba, w, h)
}

fn update_tray_icon<R: Runtime>(app: &AppHandle<R>, disabled: bool) {
    let Some(tray) = app.tray_by_id(TRAY_ID) else {
        return;
    };
    let _ = tray.set_icon(Some(tray_image(app, disabled)));
}

// Parse an accelerator in the frontend's grammar (see src/lib/capture/shortcut.ts):
// `+`-joined lowercase modifier tokens then a W3C KeyboardEvent.code, e.g.
// "meta+shift+KeyC". Kept deliberately small — we control both ends of this string.
#[cfg(desktop)]
fn parse_shortcut(spec: &str) -> Result<tauri_plugin_global_shortcut::Shortcut, String> {
    use std::str::FromStr;
    use tauri_plugin_global_shortcut::{Code, Modifiers, Shortcut};
    let mut mods = Modifiers::empty();
    let mut code: Option<Code> = None;
    for tok in spec.split('+').map(str::trim).filter(|t| !t.is_empty()) {
        match tok.to_ascii_lowercase().as_str() {
            "meta" | "super" | "cmd" | "command" => mods |= Modifiers::SUPER,
            "control" | "ctrl" => mods |= Modifiers::CONTROL,
            "alt" | "option" => mods |= Modifiers::ALT,
            "shift" => mods |= Modifiers::SHIFT,
            _ => {
                if code.is_some() {
                    return Err(format!("shortcut has more than one key: {spec}"));
                }
                // Code::from_str is case-sensitive — pass the original-case token.
                code = Some(Code::from_str(tok).map_err(|_| format!("unknown key: {tok}"))?);
            }
        }
    }
    let code = code.ok_or_else(|| format!("shortcut has no key: {spec}"))?;
    if mods.is_empty() {
        return Err(format!("shortcut needs a modifier: {spec}"));
    }
    Ok(Shortcut::new(Some(mods), code))
}

// Re-register the global capture/search shortcuts at runtime (§19.1). Unregisters the
// current pair and installs the new one; on any failure the old pair is restored, so a
// rejected accelerator never leaves the user without a working shortcut. The frontend
// persists the value only after this returns Ok. `capture` is optional — None means
// "no capture shortcut bound" (the default since 2026-07-07; double-tap ⌥ captures).
#[tauri::command]
pub fn set_shortcuts<R: Runtime>(
    app: AppHandle<R>,
    capture: Option<String>,
    search: String,
) -> Result<(), String> {
    #[cfg(desktop)]
    {
        use tauri_plugin_global_shortcut::GlobalShortcutExt;
        let new_capture = capture.as_deref().map(parse_shortcut).transpose()?;
        let new_search = parse_shortcut(&search)?;
        if new_capture == Some(new_search) {
            return Err("两个快捷键不能相同".into());
        }
        let cfg = app.state::<ShortcutConfig>();
        let old_capture = *cfg.capture.lock().unwrap();
        let old_search = *cfg.search.lock().unwrap();
        if new_capture == old_capture && new_search == old_search {
            return Ok(());
        }
        let gs = app.global_shortcut();
        // 2026-08-22:捕捉总开关关着的时候,这个键只记进 cfg、不注册 —— 关着就是关着,
        // 在设置里换一个捕捉键不该把它悄悄打开。再打开时 apply_capture_disabled 注册它。
        let want_capture = !capture_disabled();
        // Drop both, then install both — handles the case where only one changed and
        // the case where the two were swapped, without a transient double-registration.
        if let Some(acc) = old_capture {
            let _ = gs.unregister(acc);
        }
        let _ = gs.unregister(old_search);
        let restore = |gs: &tauri_plugin_global_shortcut::GlobalShortcut<R>| {
            if let Some(acc) = old_capture.filter(|_| want_capture) {
                let _ = gs.register(acc);
            }
            let _ = gs.register(old_search);
        };
        if let Some(acc) = new_capture.filter(|_| want_capture) {
            if let Err(e) = gs.register(acc) {
                restore(gs);
                return Err(format!("无法注册捕捉快捷键：{e}"));
            }
        }
        if let Err(e) = gs.register(new_search) {
            if let Some(acc) = new_capture {
                let _ = gs.unregister(acc);
            }
            restore(gs);
            return Err(format!("无法注册搜索快捷键：{e}"));
        }
        *cfg.capture.lock().unwrap() = new_capture;
        *cfg.search.lock().unwrap() = new_search;
        Ok(())
    }
    #[cfg(not(desktop))]
    {
        let _ = (app, capture, search);
        Err("global shortcuts are desktop-only".into())
    }
}

// Hand the keyboard back to the webview while the Settings recorder is armed.
//
// ⚠️ Ocean, Windows 验收 2026-08-18 #3: 「我在录制快捷键的时候点击原先的快捷键,spool 会调出
// 捕捉操作,而不是录入快捷键」, and the same for Ctrl+Z. That is not a bug in the recorder —
// it is what a global hotkey IS. `RegisterHotKey` takes the chord out of every program on
// the machine, Spool's own window included, so the one key the user is most likely to press
// at a recorder (the one they already bound, or the one they want to rebind away from) is
// precisely the one that never arrives as a keydown.
//
// So the registrations come down for as long as the recorder is up. Resume unregisters
// before it registers: the recorder calls `set_shortcuts` on success and then stops
// recording, so by the time we get here the new pair may already be live, and a second
// register of a live accelerator is an error we would have to guess our way past.
#[tauri::command]
pub fn set_shortcut_recording<R: Runtime>(app: AppHandle<R>, active: bool) -> Result<(), String> {
    #[cfg(desktop)]
    {
        use std::sync::atomic::Ordering;
        use tauri_plugin_global_shortcut::GlobalShortcutExt;
        let cfg = app.state::<ShortcutConfig>();
        cfg.recording.store(active, Ordering::SeqCst);
        let capture = *cfg.capture.lock().unwrap();
        let search = *cfg.search.lock().unwrap();
        let gs = app.global_shortcut();
        if active {
            // The toast-scoped ⌘Z too — it outlives its toast if a card is still on screen.
            unregister_undo_shortcut(&app);
            if let Some(acc) = capture {
                let _ = gs.unregister(acc);
            }
            let _ = gs.unregister(search);
        } else {
            if let Some(acc) = capture {
                let _ = gs.unregister(acc);
                // 总开关关着就不还回去 —— 录制结束不是「恢复原状」的理由。
                if !capture_disabled() {
                    let _ = gs.register(acc);
                }
            }
            let _ = gs.unregister(search);
            let _ = gs.register(search);
        }
        Ok(())
    }
    #[cfg(not(desktop))]
    {
        let _ = (app, active);
        Err("global shortcuts are desktop-only".into())
    }
}

// =============================================================================
// 「关掉窗口不等于退出」—— 说一次 (2026-08-18, Ocean, Windows 验收 #1)
// =============================================================================
//
// He clicked ✕ and reported 「托盘图标不在」. It was there — inside the `∧` overflow — and
// the app was running the whole time (the capture hotkey still fired, and left-clicking the
// icon brought the window back). So nothing was broken; what was missing is that **Windows
// hides a new tray icon by default and nothing tells the user where the app went**.
//
// ⚠️ We cannot fix that directly. Since Windows 7 an application may not promote its own
// notification-area icon out of the overflow — that is the user's choice, made by dragging
// it onto the taskbar or from 设置 → 个性化 → 任务栏. So the thing to fix is the not-knowing,
// and the moment to fix it is the first ✕, because that is when the question is asked.
//
// The first ✕ is spent on the sentence: the window stays, the frontend shows one card, and
// its 「知道了」 hides the window for real. Every ✕ after that is the plain hide it has always
// been — the flag is disarmed the moment it is read, so a wedged webview costs at most one
// extra click on ✕ rather than an unclosable window.
//
// macOS is deliberately out of it: the menu-bar item is always visible there, and an app
// that keeps running with its window closed is what every Mac app does.
#[cfg(target_os = "windows")]
pub const CLOSE_HINT_EVENT: &str = "close-to-tray-hint";

#[cfg(target_os = "windows")]
static CLOSE_HINT_PENDING: std::sync::atomic::AtomicBool =
    std::sync::atomic::AtomicBool::new(false);

/// Arm or disarm the one-time hint. The frontend owns the "已经说过了" bit (it is a
/// settings.json key) and pushes it here once settings load.
///
/// ⚠️ Starts DISARMED, so the couple of seconds before the frontend has read settings.json
/// behave exactly like every ✕ since the port began. The safe direction for a default here
/// is "just hide": the other one would let a first launch that never finished loading turn
/// ✕ into a button that does nothing.
#[tauri::command]
pub fn set_close_hint_pending(pending: bool) {
    #[cfg(target_os = "windows")]
    CLOSE_HINT_PENDING.store(pending, std::sync::atomic::Ordering::SeqCst);
    #[cfg(not(target_os = "windows"))]
    let _ = pending;
}

/// Hide the main window. The button on the hint card calls this — Rust let the ✕ through so
/// the card could be seen, so somebody has to finish the close.
#[tauri::command]
pub fn hide_main_window<R: Runtime>(app: AppHandle<R>) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.hide();
    }
}

/// True when this ✕ was spent showing the hint — the caller must NOT hide.
///
/// The swap is what makes it once-only, and it happens before the emit: an emit that fails
/// then falls through to the ordinary hide, which is the behaviour to degrade into.
#[cfg(target_os = "windows")]
pub fn consume_close_hint<R: Runtime>(window: &tauri::Window<R>) -> bool {
    use std::sync::atomic::Ordering;
    if !CLOSE_HINT_PENDING.swap(false, Ordering::SeqCst) {
        return false;
    }
    window.emit(CLOSE_HINT_EVENT, ()).is_ok()
}

// Test that macOS Automation permission is granted for a given browser (§19.7).
// Runs a benign read against the app via System Events — first call from a given
// browser triggers the standard permission prompt, subsequent calls reflect the
// current grant state. The browser name is matched against a hard-coded allowlist
// before reaching `tell application`, so there is no command-injection surface.
//
// ⚠️ `(async)` for the same reason as lib.rs's `ai_engine_status` (Ocean 2026-08-18 #3): a
// plain command runs on the main thread, and this one waits on osascript — on the main thread
// that is frozen window, including the 「测试中」 spinner this button sets, which would never get
// a frame to render in. Since 2026-10-30 it waits as long as the Automation dialog is up
// (CONSENT_WAIT_SECS, DISCOVERED-20261030-2): with 2 s macOS took the dialog down before the
// user could answer the very prompt this button exists to bring up.
#[tauri::command(async)]
pub fn probe_browser_automation(name: String) -> Result<(), String> {
    #[cfg(target_os = "macos")]
    {
        // Allowlist mirrors browser_tab_title's match arms — only browsers Spool can
        // actually read source from need a test surface.
        let script = match name.as_str() {
            "Safari" => "tell application \"Safari\" to get name of front window",
            "Google Chrome" | "Microsoft Edge" | "Brave Browser" | "Arc" => {
                // Unsupported safely — we only need to *trigger* the permission prompt;
                // chromium browsers all accept the same `title of active tab` form.
                return run_browser_probe(&name);
            }
            _ => return Err("不支持的浏览器".into()),
        };
        let output = osascript_within(CONSENT_WAIT_SECS, &[script])
            .output()
            .map_err(|e| e.to_string())?;
        if output.status.success() {
            Ok(())
        } else {
            Err(String::from_utf8_lossy(&output.stderr).trim().to_string())
        }
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = name;
        Err("仅 macOS 需要授权".into())
    }
}

#[cfg(target_os = "macos")]
fn run_browser_probe(app: &str) -> Result<(), String> {
    let script = format!("tell application \"{app}\" to get title of active tab of front window");
    let output = osascript_within(CONSENT_WAIT_SECS, &[&script])
        .output()
        .map_err(|e| e.to_string())?;
    if output.status.success() {
        Ok(())
    } else {
        Err(String::from_utf8_lossy(&output.stderr).trim().to_string())
    }
}

// Classify a dropped filesystem path as `file` or `folder` so the frontend can pick
// the right attachment kind and the right icon. Used by the drag-drop bridge in
// LogView (Phase 6). Returns `file` when the path doesn't exist — the caller will
// still persist it (paths can legitimately point to artifacts the user just moved)
// and openTarget will report the missing-target message at click time.
// ⚠️ `(async)`：`fs::metadata` 落在断开的网络卷 / 睡着的外置盘上会卡住，**没有上限**。
#[tauri::command(async)]
pub fn path_is_dir(path: String) -> bool {
    std::path::Path::new(&path).is_dir()
}

#[derive(Debug, Clone, Serialize)]
pub struct WebviewPoint {
    pub x: f64,
    pub y: f64,
}

// Cursor position relative to the main window's content area, in CSS (logical)
// pixels — the coordinate space document.elementFromPoint expects.
//
// The drag-drop bridge (Phase 6) uses this instead of onDragDropEvent's own
// `position`: that position's reference frame (whole window vs. content area; physical
// vs. logical) varies across Tauri/wry versions and is offset by the native title bar,
// which left block hit-testing landing above the real cursor. cursor_position() and
// inner_position() are both global desktop space — but on macOS not in the same scale when the
// displays differ (`cursor_logical`), so there each is taken back to logical points first.
#[tauri::command]
pub fn cursor_in_main_webview<R: Runtime>(app: AppHandle<R>) -> Option<WebviewPoint> {
    let win = app.get_webview_window("main")?;
    let cursor = win.cursor_position().ok()?;
    let origin = win.inner_position().ok()?;
    let scale = win.scale_factor().ok()?;
    if scale <= 0.0 {
        return None;
    }
    // macOS: the cursor is in the primary display's scale, the window's origin in its own
    // (`cursor_logical`) — each back to logical points first (DISCOVERED-20261103-1).
    #[cfg(target_os = "macos")]
    {
        let (cx, cy) = cursor_logical(&app, cursor);
        Some(WebviewPoint { x: cx - origin.x as f64 / scale, y: cy - origin.y as f64 / scale })
    }
    #[cfg(not(target_os = "macos"))]
    Some(WebviewPoint {
        x: (cursor.x - origin.x as f64) / scale,
        y: (cursor.y - origin.y as f64) / scale,
    })
}

// Open an attachment target (file / folder / URL) with the OS default application.
//
// We shell out instead of pulling in tauri-plugin-opener: PLAN_EN.md §4's dependency
// list does not include it, and §18.3 forbids adding dependencies without sign-off.
// The target is passed as a single argument (never through a shell), so there is no
// command-injection surface.
#[tauri::command]
pub fn open_target(target: String) -> Result<(), String> {
    let is_url = target.starts_with("http://") || target.starts_with("https://");
    // A missing file/folder must toast, not crash (§15). URLs have no filesystem
    // existence to check, so they go straight to the opener.
    if !is_url && !std::path::Path::new(&target).exists() {
        return Err("文件不存在或已被移动".into());
    }
    open_with_default_app(&target).map_err(|e| e.to_string())
}

/// Hand a URL (or path) to whatever the platform has registered for it. Exposed so
/// lib.rs's MCP-client download links go through the same per-OS branch as project files
/// instead of growing a second copy of it — the second copy was macOS-only, so every
/// "get this client" link on Windows answered "macOS only".
pub(crate) fn open_default_handler(target: &str) -> std::io::Result<()> {
    open_with_default_app(target)
}

#[cfg(target_os = "macos")]
fn open_with_default_app(target: &str) -> std::io::Result<()> {
    std::process::Command::new("open").arg(target).spawn().map(|_| ())
}

#[cfg(target_os = "windows")]
fn open_with_default_app(target: &str) -> std::io::Result<()> {
    std::process::Command::new("explorer").arg(target).spawn().map(|_| ())
}

#[cfg(target_os = "linux")]
fn open_with_default_app(target: &str) -> std::io::Result<()> {
    std::process::Command::new("xdg-open").arg(target).spawn().map(|_| ())
}

// =============================================================================
// Capture Overlay (Phase 5)
// =============================================================================
//
// A borderless, transparent, always-on-top window that hosts the CaptureToast over the
// user's *source* screen (PLAN_EN.md §Phase 5 / §9.4). Since 2026-08-01 that window
// lives in a SECOND PROCESS (`spool --overlay`, see overlay.rs) rather than being a
// window of this app — activation is per process, so the toast can take the foreground
// without dragging the main window up the stack with it. It is started at launch and
// stays resident, so the user never pays webview creation on the hot path (§16: <200ms
// keypress → toast).
//
// What stays here: geometry (this process arms the click-outside watch against the same
// frame), the focus stash, and the toast-scoped undo shortcut. This file talks to the
// overlay process through overlay::send / the on_overlay_* handlers below.
//
// macOS focus note: since note-first (2026-07-31) the capture toast deliberately DOES
// take the foreground, and gives it back on every dismiss path — see the "Note-first
// activation" section below for how, and why it is not set_focus(). The notice and undo
// overlays are untouched by that: they have nothing to type into, so they still appear
// without disturbing the user's foreground app.

pub(crate) const OVERLAY_WIDTH: u32 = 340;
pub(crate) const OVERLAY_HEIGHT_COLLAPSED: u32 = 100;
// Margin from screen edges, in logical pixels. Matches the visual padding the
// user expects from a system notification.
const OVERLAY_SCREEN_MARGIN: i32 = 20;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OverlayCapturePayload {
    pub block_id: String,
    pub thread_id: String,
    pub workspace_id: String,
    pub workspace_title: String,
    pub thread_title: String,
    pub preview: String,
    pub full_content: String,
    pub source: Option<String>,
    // Best-effort: the frontmost app at the moment of capture, queried by useCapture
    // before invoking show. Rust uses it to re-activate that app *after* show() so the
    // user's keyboard focus returns to where they were working — fixes the
    // "next ⌘C goes to Spool instead of the browser" bug on macOS where show() of a
    // background app's window steals app-level activation even with focus:false.
    pub prev_source_app: Option<String>,
    /// ⭐ 长按 ⌥ 那一路（2026-08-27）：浮窗里给人直接写，正文空着、来源留空。
    /// ⚠️ `#[serde(default)]` —— 捕捉那一路不传它。
    #[serde(default)]
    pub note_mode: bool,
    /// ⭐ P3-4：长按之前 2 秒内按过 ⌘C，正文框里带着刚复制的字。主窗按这个号记着那次的来源，
    /// 浮窗存完（字没被全删掉）时把号带回去，由主窗回填。⚠️ 不声明就会在这里被丢掉 ——
    /// 这个结构体是收进来再原样发给浮窗的。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub copy_id: Option<String>,
    /// P7 验收第一轮（第 1 条、10-09）：捕到的是图片 —— 卡片上那张小图、几张、「+ 图片注释」写给哪一张。
    /// ⚠️ 和 `copy_id` 同一个坑：不声明就在这里被丢掉，浮窗收到的就只剩原始的图片行
    /// （Ocean 10-08 验收时就是这么看到 `![](spool-image:…)` 的）。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub image: Option<OverlayCaptureImage>,
    /// P32 任务 10: the card is up before its screenshot is — the wall ms of the chord, which is how
    /// the two sides name this one (`update_overlay_shot` brings the picture). ⚠️ Same trap as above.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub shot_at: Option<u64>,
}

/// Mirrors `CaptureOverlayPayload.image` in overlayProtocol.ts.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct OverlayCaptureImage {
    pub thumb: Option<String>,
    pub count: u32,
    pub caption_for: Option<String>,
}

// macOS app names are short, human-readable strings (e.g. "Google Chrome", "Visual
// Studio Code"). Reject anything containing characters that could escape our osascript
// string literal — we'd never send those values legitimately, but defense in depth.
#[cfg(target_os = "macos")]
fn is_safe_app_name(name: &str) -> bool {
    !name.is_empty()
        && !name.contains('"')
        && !name.contains('\\')
        && !name.contains('\n')
        && !name.contains('\r')
}

// Find the monitor containing the system cursor — that's "the screen the user is
// looking at." Falls back to the primary monitor when cursor coords are unavailable
// (e.g. headless CI) or none of the available monitors contains the cursor.
// pub(crate) so the collect-panel window (collect.rs, §20.9) can anchor itself to the
// same "active screen" the capture overlay uses.
pub(crate) fn active_monitor<R: Runtime>(app: &AppHandle<R>) -> Option<Monitor> {
    // We need *some* window of this process to query cursor_position through; the main
    // window works even while hidden, which is the common capture case.
    let probe = app.get_webview_window("main")?;
    let cursor = probe.cursor_position().ok();
    let monitors = app.available_monitors().ok()?;
    if let Some(c) = cursor {
        // macOS: compare in logical points (see `cursor_logical`) — in tao's physical numbers a
        // pointer on a 2× screen beside a 1× primary fell outside every monitor (DISCOVERED-20261030-1).
        #[cfg(target_os = "macos")]
        let hit = {
            let rects: Vec<Rect> = monitors
                .iter()
                .map(|m| logical_rect(*m.position(), *m.size(), m.scale_factor()))
                .collect();
            rect_at(cursor_logical(app, c), &rects)
        };
        // Windows: cursor and monitors are physical pixels of one virtual desktop — compare as they are.
        #[cfg(not(target_os = "macos"))]
        let hit = {
            let rects: Vec<Rect> = monitors
                .iter()
                .map(|m| logical_rect(*m.position(), *m.size(), 1.0))
                .collect();
            rect_at((c.x, c.y), &rects)
        };
        if let Some(i) = hit {
            return Some(monitors[i].clone());
        }
    }
    app.primary_monitor().ok().flatten().or_else(|| monitors.into_iter().next())
}

/// x, y, width, height.
type Rect = (f64, f64, f64, f64);

/// A monitor's frame divided back by `scale` (1.0 = leave it physical).
fn logical_rect(pos: PhysicalPosition<i32>, size: tauri::PhysicalSize<u32>, scale: f64) -> Rect {
    let s = if scale > 0.0 { scale } else { 1.0 };
    (pos.x as f64 / s, pos.y as f64 / s, size.width as f64 / s, size.height as f64 / s)
}

/// The first of `rects` that holds `p` (all in one coordinate space).
fn rect_at(p: (f64, f64), rects: &[Rect]) -> Option<usize> {
    rects.iter().position(|&(x, y, w, h)| p.0 >= x && p.0 < x + w && p.1 >= y && p.1 < y + h)
}

/// macOS: the pointer in global logical points.
///
/// ⚠️ P20-5 (DISCOVERED-20261030-1 / 20261103-1 / 20261112-9): tao's `cursor_position` is
/// NSEvent.mouseLocation × the PRIMARY display's scale (tao `util::cursor_position`), while a
/// monitor's position and size, and a window's `inner_position`, are logical × THAT display's (that
/// window's) own scale. While every display has the same scale the two agree; with a 1× external
/// display as primary and the 2× laptop screen beside it they do not — the pointer on the laptop
/// screen landed outside every monitor (capture card on the wrong screen) and drag-and-drop hit
/// points went up and to the right. Each number goes back to logical points by its own scale.
#[cfg(target_os = "macos")]
pub(crate) fn cursor_logical<R: Runtime>(app: &AppHandle<R>, cursor: PhysicalPosition<f64>) -> (f64, f64) {
    let primary = app
        .primary_monitor()
        .ok()
        .flatten()
        .map(|m| m.scale_factor())
        .filter(|s| *s > 0.0)
        .unwrap_or(1.0);
    (cursor.x / primary, cursor.y / primary)
}

// Anchor the overlay at the top-right of the active monitor — bottom-right is
// hidden by the macOS dock, top-right matches the system notification convention.
// Since we anchor the *top* edge, window height doesn't enter the math (resizing
// for the picker grows the window downward instead of upward).
//
// The anchor is the monitor's *work area* (macOS: NSScreen.visibleFrame), not its full
// frame. Measuring the monitor origin instead put the toast 20pt from the top of the
// *screen*, which on a machine whose menu bar is taller than that (any notched Mac)
// left the card's top edge — its border and the upper half of both top corners —
// underneath the menu bar. Found by measuring S1, 2026-08-16 (BACKLOG §4.5).
//
// Computed here rather than in the overlay process because this process is the one that
// arms the click-outside dismiss watch (§9.13), and both must describe the same frame.
// The origin is in global logical points.
fn overlay_origin<R: Runtime>(app: &AppHandle<R>) -> Result<(f64, f64), String> {
    let monitor = active_monitor(app).ok_or_else(|| "no monitor available".to_string())?;
    let scale = monitor.scale_factor();
    let work = monitor.work_area();
    let m_left = work.position.x as f64 / scale;
    let m_top = work.position.y as f64 / scale;
    let m_width = work.size.width as f64 / scale;
    let target_x = m_left + m_width - OVERLAY_WIDTH as f64 - OVERLAY_SCREEN_MARGIN as f64;
    let target_y = m_top + OVERLAY_SCREEN_MARGIN as f64;
    Ok((target_x, target_y))
}

// Ask the overlay process to show `content` at the freshly-computed top-right anchor.
// Err means the overlay process is down — the caller decides what that costs; for a
// capture it costs the toast, never the block (already committed by the time we get here).
fn send_overlay_show<R: Runtime>(
    app: &AppHandle<R>,
    kind: &str,
    payload: serde_json::Value,
    // Windows only, and only ever true for the capture / note card: the helper tries to take
    // the foreground (with whatever right this process managed to hand it, win32.rs). A notice
    // and an undo card have nothing to type into, so they must not disturb the user's app.
    focus: bool,
) -> Result<(f64, f64), String> {
    let (x, y) = overlay_origin(app)?;
    let sent = crate::overlay::send(&serde_json::json!({
        "t": kind,
        "x": x,
        "y": y,
        "w": OVERLAY_WIDTH,
        "h": OVERLAY_HEIGHT_COLLAPSED,
        "focus": focus,
        "payload": payload,
    }));
    if sent {
        Ok((x, y))
    } else {
        Err("capture overlay process is not running".to_string())
    }
}

// Note-first (2026-07-31, DESIGN_CAPTURE_NOTE_FIRST): the toast now opens with its
// note box focused, so the overlay TAKES keyboard focus on show and gives it back on
// hide. This is the app we hand focus back to — stashed by show_capture_overlay,
// consumed by hide_capture_overlay (every dismiss path funnels through it).
//
// Two stashes for the two routes below: the pid one is used whenever Accessibility is
// granted (see the AX section), the name one is the fallback for when it isn't. Exactly
// one of them is ever set for a given capture.
//
// ⚠️ Both stashes are macOS-only, and this one has to say so: `Mutex` is imported under
// the same gate, so an ungated declaration here is a Windows compile error and nothing
// else — every read and write below already sits inside a macOS block.
#[cfg(target_os = "macos")]
static RESTORE_FOCUS_APP: Mutex<Option<String>> = Mutex::new(None);
#[cfg(target_os = "macos")]
static RESTORE_FOCUS_PID: Mutex<Option<i32>> = Mutex::new(None);

// The Windows half of the same idea: the window the keyboard goes back to, as a raw HWND.
// An atomic rather than a Mutex because `Mutex` is imported under the macOS gate above, and
// because there is exactly one value with no invariant to hold across it. 0 means "nowhere
// to go back to" — a capture from a screen with no foreground window at all.
#[cfg(target_os = "windows")]
static RESTORE_FOCUS_HWND: std::sync::atomic::AtomicIsize =
    std::sync::atomic::AtomicIsize::new(0);

// Cache-only read of the frontmost app — never spawns osascript, so it is free on the
// capture hot path. useCapture starts get_foreground_app() at the top of every capture
// but only waits FRONTMOST_HOT_PATH_MS (80ms) for it before shipping the payload, and
// an osascript round trip rarely beats that; the answer lands in FRONTMOST_CACHE a few
// hundred ms later, still well inside the 2s window. Without this fallback
// `prev_source_app` is null on most captures, the stash below stays empty, and nothing
// ever hands the keyboard back to the app the user was working in.
#[cfg(target_os = "macos")]
fn frontmost_from_cache() -> Option<String> {
    let cache = FRONTMOST_CACHE.lock().ok()?;
    let entry = cache.as_ref()?;
    if Instant::now().duration_since(entry.at).as_millis() >= FRONTMOST_CACHE_MS {
        return None;
    }
    entry.value.as_ref().map(|v| v.app.clone())
}

// A click outside the toast dismisses it, but that click also picked a new frontmost
// app — the user's own choice. Drop the stash so hide_capture_overlay doesn't pull them
// back to where they were before the capture.
#[cfg(target_os = "macos")]
pub(crate) fn forget_restore_focus() {
    *RESTORE_FOCUS_APP.lock().unwrap() = None;
    *RESTORE_FOCUS_PID.lock().unwrap() = None;
}

// True between sending a capture toast and hearing it is on screen, when that toast is
// one we mean to hand the foreground to. Notices and undo cards never set it.
#[cfg(target_os = "macos")]
static ACTIVATE_ON_SHOWN: AtomicBool = AtomicBool::new(false);

// P3-3 (2026-10-02): whether the capture card on screen is one that could not take the
// foreground, so the global ⌘Z was claimed on its behalf (show_capture_overlay /
// on_overlay_shown). Un-fixing the card reads this to put the claim back under today's rule.
// Every platform — the Windows branch of on_overlay_shown claims it too.
static CARD_CLAIMS_UNDO: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);

// P9F F4: whether the capture card on screen is the long-press one (`note_mode`) — or, P32 任务 10,
// one still waiting for its screenshot: neither has saved anything yet. Set by every
// show_capture_overlay, read by on_overlay_shown's late claim.
static NOTE_CARD: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);

/// Whether a capture card gets the global ⌘Z: only when it will not hold the keyboard (so its
/// note box can never answer the key itself), and ⛔ never for the long-press card (P9F F4,
/// Ocean 2026-10-11 #81 甲). That card has saved nothing yet — its block is only created at
/// 完成 — so the ⌘Z would undo whatever came before it (an earlier capture, a delete…) and the
/// half-written card would vanish with it. Its own note box ignores ⌘Z on an empty box for the
/// same reason (noteBoxUndo.ts). The double-tap card's rule is unchanged.
fn card_claims_undo(will_activate: bool, note_mode: bool) -> bool {
    !will_activate && !note_mode
}

// =============================================================================
// Note-first activation (2026-08-01, DESIGN_CAPTURE_NOTE_FIRST §3.6)
// =============================================================================
//
// Typing straight into the note box requires Spool to be the ACTIVE app. macOS delivers
// keystrokes only to the active app, so a key window inside a background app receives
// nothing — proved by the reverted NSPanel experiment, which got `isKeyWindow=true` and
// still no keyboard. Ocean confirmed the other half by hand on 2026-08-01: when Spool
// already owns the foreground the note box takes the cursor and typing works; the only
// broken case is capturing from another app.
//
// The AppKit route to activation is closed. `activateIgnoringOtherApps:` from a
// background app is neither honoured nor refused — it is DEFERRED, and cashed in the
// next time Spool has a key-eligible window, which is the "main window flashes to the
// front on dismiss" bug measured in §3.5. Calling it earlier does not change that; the
// request itself is what misbehaves, so we never make it.
//
// The accessibility route is open, and costs no new grant: the suppressing event tap
// (double_tap.rs) already requires Accessibility. Setting `AXFrontmost` on an
// application element is exactly what `System Events`' `set frontmost of process` does,
// it applies immediately rather than being queued, and it works on any pid — so the
// same call serves both directions: take the foreground on show, give it back on hide.
// Restoring by pid also drops the two hazards of the name route (an app whose
// LaunchServices name differs from what we observed, and `tell application "Spool"`
// launching a second instance against the live database).
//
// Without the Accessibility grant nothing here fires and capture behaves exactly as it
// did before: no activation, and focus restored by app name through osascript.

#[cfg(target_os = "macos")]
type AXUIElementRef = *const std::ffi::c_void;

// The AX attribute names are CFSTR() macros in the SDK headers, not exported symbols —
// hence the string literals rather than `extern static` declarations.
#[cfg(target_os = "macos")]
#[link(name = "ApplicationServices", kind = "framework")]
extern "C" {
    fn AXUIElementCreateSystemWide() -> AXUIElementRef;
    fn AXUIElementCreateApplication(pid: i32) -> AXUIElementRef;
    fn AXUIElementCopyAttributeValue(
        element: AXUIElementRef,
        attribute: core_foundation::string::CFStringRef,
        value: *mut core_foundation::base::CFTypeRef,
    ) -> i32;
    fn AXUIElementSetAttributeValue(
        element: AXUIElementRef,
        attribute: core_foundation::string::CFStringRef,
        value: core_foundation::base::CFTypeRef,
    ) -> i32;
    fn AXUIElementGetPid(element: AXUIElementRef, pid: *mut i32) -> i32;
}

#[cfg(target_os = "macos")]
const AX_ERROR_SUCCESS: i32 = 0;

// pid of the app the user is currently working in, read straight from the accessibility
// server — synchronous, no subprocess, so it is free on the capture hot path (unlike
// get_foreground_app's osascript, which the frontend can only afford to wait 80ms for).
#[cfg(target_os = "macos")]
fn ax_focused_app_pid() -> Option<i32> {
    use core_foundation::base::{CFRelease, CFTypeRef, TCFType};
    use core_foundation::string::CFString;
    unsafe {
        let system = AXUIElementCreateSystemWide();
        if system.is_null() {
            return None;
        }
        let attr = CFString::from_static_string("AXFocusedApplication");
        let mut value: CFTypeRef = std::ptr::null();
        let err = AXUIElementCopyAttributeValue(system, attr.as_concrete_TypeRef(), &mut value);
        CFRelease(system as CFTypeRef);
        if err != AX_ERROR_SUCCESS || value.is_null() {
            return None;
        }
        let mut pid: i32 = 0;
        let err = AXUIElementGetPid(value as AXUIElementRef, &mut pid);
        CFRelease(value);
        if err != AX_ERROR_SUCCESS || pid <= 0 {
            None
        } else {
            Some(pid)
        }
    }
}

// Who owns the frontmost ORDINARY window, straight from the window server.
//
// ⚠️⚠️ **Why this exists next to ax_focused_app_pid, which looks like it answers the same
// question.** Measured 2026-08-15 with both grants in place: `AXFocusedApplication` is None
// whenever a browser is frontmost, and None for our own overlay helper. It answered
// correctly only for Spool's main window. Capture out of a browser is the single most common
// capture there is, so leaning on AX alone left note-first broken in exactly the place it
// was built for — and silently, because None is indistinguishable from "nothing to do".
//
// The window server has no such blind spot: it knows who owns the front window whether or
// not that app implements accessibility, and it needs no grant to say so (owner pid and
// layer are not the screen contents that Screen Recording gates).
//
// `kCGWindowListOptionOnScreenOnly` returns windows front-to-back, and layer 0 is the
// ordinary window layer — skipping everything above steps over floating panels, menu-bar
// extras and the toast itself (always-on-top), so the answer is "the app whose real window
// the user is looking at".
#[cfg(target_os = "macos")]
fn frontmost_window_owner_pid() -> Option<i32> {
    onscreen_windows().first().map(|w| w.pid)
}

/// The same window's app, by name — the source a capture falls back to when System Events gives none.
#[cfg(target_os = "macos")]
fn frontmost_window_owner() -> Option<(String, Option<i32>)> {
    let w = onscreen_windows().into_iter().next()?;
    (!w.owner.is_empty()).then(|| (w.owner, Some(w.pid)))
}

/// An ordinary (layer 0) window on screen, as the window server describes it.
#[cfg(target_os = "macos")]
struct OnscreenWindow {
    pid: i32,
    number: u32,
    bounds: Frame,
    /// The owning app's name (kCGWindowOwnerName — no grant needed, unlike the window's title).
    owner: String,
}

/// The ordinary windows on screen, front to back — the reading frontmost_window_owner_pid
/// takes its first entry from, and browser_tab_title picks the user's browser window from
/// (window numbers and frames need no grant either; only titles are Screen Recording's).
#[cfg(target_os = "macos")]
fn onscreen_windows() -> Vec<OnscreenWindow> {
    use core_foundation::base::{CFType, TCFType};
    use core_foundation::dictionary::CFDictionary;
    use core_foundation::number::CFNumber;
    use core_foundation::string::CFString;
    use core_graphics::window::{
        copy_window_info, kCGNullWindowID, kCGWindowBounds, kCGWindowLayer,
        kCGWindowListOptionOnScreenOnly, kCGWindowNumber, kCGWindowOwnerName, kCGWindowOwnerPID,
    };

    let Some(info) = copy_window_info(kCGWindowListOptionOnScreenOnly, kCGNullWindowID) else {
        return Vec::new();
    };
    let layer_key = unsafe { CFString::wrap_under_get_rule(kCGWindowLayer) };
    let pid_key = unsafe { CFString::wrap_under_get_rule(kCGWindowOwnerPID) };
    let number_key = unsafe { CFString::wrap_under_get_rule(kCGWindowNumber) };
    let bounds_key = unsafe { CFString::wrap_under_get_rule(kCGWindowBounds) };
    let owner_key = unsafe { CFString::wrap_under_get_rule(kCGWindowOwnerName) };
    let num = |d: &CFDictionary<CFString, CFType>, k: &CFString| -> Option<f64> {
        d.find(k).and_then(|v| v.downcast::<CFNumber>()).and_then(|n| n.to_f64())
    };
    let mut out = Vec::new();
    for raw in info.iter() {
        let dict = unsafe {
            CFDictionary::<CFString, CFType>::wrap_under_get_rule(*raw as *const _)
        };
        if num(&dict, &layer_key) != Some(0.0) {
            continue;
        }
        let Some(pid) = num(&dict, &pid_key).map(|p| p as i32).filter(|p| *p > 0) else {
            continue;
        };
        let bounds = dict
            .find(&bounds_key)
            .and_then(|v| v.downcast::<CFDictionary>())
            .map(|b| unsafe { CFDictionary::<CFString, CFType>::wrap_under_get_rule(b.as_concrete_TypeRef()) })
            .and_then(|b| {
                let f = |k: &'static str| num(&b, &CFString::from_static_string(k));
                Some((f("X")?, f("Y")?, f("Width")?, f("Height")?))
            })
            .unwrap_or((0.0, 0.0, 0.0, 0.0));
        let number = num(&dict, &number_key).map(|n| n as u32).unwrap_or(0);
        let owner = dict
            .find(&owner_key)
            .and_then(|v| v.downcast::<CFString>())
            .map(|s| s.to_string())
            .unwrap_or_default();
        out.push(OnscreenWindow { pid, number, bounds, owner });
    }
    out
}

// Make `pid` the active app. Returns false when the accessibility server refuses (no
// grant, or the target has no AX presence) — every caller treats that as "leave focus
// where it is", never as an error worth surfacing.
#[cfg(target_os = "macos")]
fn ax_set_frontmost(pid: i32) -> bool {
    use core_foundation::base::{CFRelease, CFTypeRef, TCFType};
    use core_foundation::boolean::CFBoolean;
    use core_foundation::string::CFString;
    unsafe {
        let element = AXUIElementCreateApplication(pid);
        if element.is_null() {
            return false;
        }
        let attr = CFString::from_static_string("AXFrontmost");
        let yes = CFBoolean::true_value();
        let err =
            AXUIElementSetAttributeValue(element, attr.as_concrete_TypeRef(), yes.as_CFTypeRef());
        CFRelease(element as CFTypeRef);
        err == AX_ERROR_SUCCESS
    }
}

// The app to take the foreground from and hand it back to, or None when there is nothing
// to do: Accessibility isn't granted (fall back to the name route), or the toast already
// holds the foreground — a re-capture while one is still up finds the OVERLAY frontmost,
// and "restoring" focus to the toast would strand the user there.
//
// ⚠️⚠️ **The main process is deliberately NOT an exception here. Do not add one back.**
// It was one until 2026-08-15, justified by a test Ocean ran on 2026-08-01 at 02:01 — when
// the toast was still a window of THIS process, so "Spool is already active" did mean the
// note box would receive keystrokes. `74b87f1` moved the toast into its own process at
// 12:20 the same day and the exception outlived its premise: activation is per PROCESS, so
// the main window being active says nothing about whether the helper gets the keyboard. The
// symptom was narrow enough to survive two weeks of dogfooding — capture from any other app
// worked, and only capturing from inside Spool dropped the user's typing into the main
// window. Ocean 2026-08-15: 「我需要让 spool 抢占所有」.
// ⚠️ Two sources, in this order, because neither alone is enough (both measured 2026-08-15):
// `AXFocusedApplication` is the more precise question — it names the app the keyboard is
// actually going to — but it answers None for whole classes of app, browsers among them.
// The window server always answers; it just answers a slightly coarser question. Falling
// back rather than replacing keeps the precise answer wherever it exists.
#[cfg(target_os = "macos")]
fn ax_source_app_pid() -> Option<i32> {
    if !crate::double_tap::accessibility_granted() {
        return None;
    }
    let pid = ax_focused_app_pid().or_else(frontmost_window_owner_pid)?;
    if Some(pid) == crate::overlay::helper_pid() {
        None
    } else {
        Some(pid)
    }
}

// Show the overlay over the user's active screen with a fresh capture payload.
// Sequencing in the overlay process: size → position → push data → show. Its React
// listener swaps the toast state in <16ms, so by the time show() repaints the user
// sees the new content with no flash of the prior capture.
#[tauri::command]
pub fn show_capture_overlay<R: Runtime>(
    app: AppHandle<R>,
    payload: OverlayCapturePayload,
) -> Result<(), String> {
    // Stash the source app *before* the toast appears: once it has the foreground, the
    // query would only ever answer "Spool". Never stash "Spool" itself — activating it
    // by name makes LaunchServices launch a SECOND instance against the same SQLite file
    // (the 2026-05-29 incident pattern), and there is nothing to restore anyway.
    // Whether this capture will hand the toast the foreground. Kept as a LOCAL rather than
    // re-read from ACTIVATE_ON_SHOWN further down: the helper's "shown" reply is processed on
    // the stdout reader thread, so by the time this function reaches the undo decision the
    // atomic may already have been swapped back to false by on_overlay_shown — a race that
    // silently reinstated the global ⌘Z on exactly the captures that had just taken focus.
    #[cfg(target_os = "macos")]
    let will_activate = {
        let source_pid = ax_source_app_pid();
        // Name route (no Accessibility grant): restore-only, no activation. Skipped
        // entirely when we have a pid, so the two stashes never both hold a value.
        let stash = if source_pid.is_some() {
            None
        } else {
            payload
                .prev_source_app
                .clone()
                .or_else(frontmost_from_cache)
                .filter(|name| !name.eq_ignore_ascii_case("spool"))
        };
        *RESTORE_FOCUS_PID.lock().unwrap() = source_pid;
        *RESTORE_FOCUS_APP.lock().unwrap() = stash;
        // Note-first: keystrokes reach a window only while its app is active, so
        // capturing from another app means activating the overlay process. That waits
        // for its "shown" reply — activating an app whose window isn't up yet would
        // leave the note box unfocused (see on_overlay_shown).
        ACTIVATE_ON_SHOWN.store(source_pid.is_some(), Ordering::SeqCst);
        source_pid.is_some()
    };
    // Windows note-first (2026-08-17, Ocean 验收 #24 「esc 不能关闭」 → 「要，做成和 Mac
    // 一样」). Same shape as the macOS branch above, by a different mechanism: there the
    // main process activates the helper by pid, here it hands the helper the right to
    // activate ITSELF (win32.rs has the why). Both are only ever reachable from a keypress
    // the user just made, which is exactly when either OS allows it.
    #[cfg(target_os = "windows")]
    let will_activate = {
        use std::sync::atomic::Ordering::SeqCst;
        // ⚠️ The helper is the only window excluded — NOT the main window. Activation is
        // per process on Windows too, so a capture made from inside Spool still has to hand
        // the keyboard to the helper, and still has to give it back to the main window
        // afterwards. (The macOS branch above carries the long version of this warning; it
        // was a real bug there for two weeks.) The helper is excluded because a re-capture
        // while a toast is still up would otherwise "restore" focus to the toast itself.
        let helper = crate::overlay::helper_pid();
        let source = crate::win32::foreground_window()
            .filter(|(_, pid)| helper.map(|h| h as u32) != Some(*pid));
        RESTORE_FOCUS_HWND.store(source.map_or(0, |(hwnd, _)| hwnd), SeqCst);
        // The card is up to be typed into whether or not this grant is honoured. Windows only lets
        // a process that received the last input pass the foreground on, and a Raw Input sink does
        // not count (P13, DISCOVERED-20261106-6): after a double-tap or a long-press Ctrl the grant
        // always failed, and the helper — told focus:false — never even tried. The grant stays (it
        // is what lets the helper's own attempt succeed outright when Spool is in front); what the
        // helper actually got comes back in its "shown" reply (on_overlay_shown).
        let granted = helper.is_some_and(|pid| crate::win32::allow_foreground(pid as u32));
        eprintln!(
            "[capture] card up ({}), foreground grant: {granted}",
            if payload.note_mode { "note" } else { "capture" }
        );
        helper.is_some()
    };
    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    let will_activate = false;
    let note_mode = payload.note_mode || payload.shot_at.is_some();
    NOTE_CARD.store(note_mode, std::sync::atomic::Ordering::SeqCst);
    let payload = serde_json::to_value(payload).map_err(|e| e.to_string())?;
    let (origin_x, origin_y) = send_overlay_show(&app, "show", payload, will_activate)?;
    // §9.13: arm the click-outside dismiss watch over the toast's frame, and grab the
    // global undo shortcut for the toast's lifetime. The ResizeObserver in the overlay
    // refines the height moments later via resize_capture_overlay.
    #[cfg(target_os = "macos")]
    crate::double_tap::arm_overlay_dismiss(
        origin_x,
        origin_y,
        OVERLAY_WIDTH as f64,
        OVERLAY_HEIGHT_COLLAPSED as f64,
    );
    #[cfg(not(target_os = "macos"))]
    let _ = (origin_x, origin_y); // click-outside dismiss is macOS-only (CGEventTap)
    // ⌘Z is claimed GLOBALLY only when the note box will not be able to answer it itself.
    //
    // Ocean 2026-08-15 picked 丙: with text in the box ⌘Z is the ordinary "undo my typing"
    // every app has; with the box empty it means the capture. The first half can only be
    // honoured by the textarea, and a global shortcut would take the key before the webview
    // ever sees it — so when the toast is about to take the foreground we do NOT register,
    // and CaptureOverlay's own key handler decides (both halves, one place).
    //
    // When we are not taking the foreground the user cannot type into the box at all, so it
    // is necessarily empty and 丙's second half is the only reachable case — exactly what
    // the global shortcut does. `on_overlay_shown` registers it late if activation is
    // refused, which is the same situation arriving by a different route.
    // P9F F4: never for the long-press card — see card_claims_undo.
    let claims = card_claims_undo(will_activate, note_mode);
    CARD_CLAIMS_UNDO.store(claims, std::sync::atomic::Ordering::SeqCst);
    if claims {
        register_undo_shortcut(&app);
    }
    Ok(())
}

// The overlay process reports its window is on screen. Hand it the foreground if this
// was a capture toast raised from another app — see the "Note-first activation" section.
// Activating the OVERLAY's pid (not ours) is what leaves the main window untouched.
pub fn on_overlay_shown<R: Runtime>(app: &AppHandle<R>, focused: bool) {
    // Windows: the helper answers whether it actually got the keyboard, rather than us
    // assuming it from a call that returned TRUE. Same fallback as the macOS branch below —
    // no focus means nobody can type into the note box, so the undo key has to be claimed
    // globally or an undo from the source app has no route at all.
    #[cfg(target_os = "windows")]
    {
        // P13: the answer is written down either way — for the note card too, which never
        // claims the undo key and so used to leave no trace of a card nobody could type into.
        if focused {
            eprintln!("[capture] the card has the keyboard");
        } else {
            eprintln!("[capture] the toast did not get the foreground — note box needs a click");
        }
        // ⚠️ P9F F4: the long-press card skips the claim (card_claims_undo); the double-tap
        // card takes it exactly as before.
        if !focused && card_claims_undo(false, NOTE_CARD.load(std::sync::atomic::Ordering::SeqCst)) {
            CARD_CLAIMS_UNDO.store(true, std::sync::atomic::Ordering::SeqCst);
            register_undo_shortcut(app);
        }
    }
    #[cfg(not(target_os = "windows"))]
    let _ = focused;
    #[cfg(target_os = "macos")]
    {
        if !ACTIVATE_ON_SHOWN.swap(false, Ordering::SeqCst) {
            return;
        }
        let Some(pid) = crate::overlay::helper_pid() else {
            return;
        };
        if !ax_set_frontmost(pid) {
            // Focus stays with the source app: the toast is still fully usable by
            // clicking into the note box, which is a legitimate activation the OS
            // always honours.
            eprintln!("[capture] AXFrontmost refused — note box needs a click to type into");
            // …but the keyboard never reaches the box, so nobody can type into it and the
            // webview will never see a ⌘Z. show_capture_overlay skipped the global claim on
            // the strength of an activation that did not happen; make it now, or an undo
            // from the source app has no route at all.
            // ⛔ This branch is a red line (HANDOFF §10.6) and stays: P9F F4 only keeps the
            // long-press card out of it (card_claims_undo) — that card has nothing to undo.
            if card_claims_undo(false, NOTE_CARD.load(Ordering::SeqCst)) {
                CARD_CLAIMS_UNDO.store(true, Ordering::SeqCst);
                register_undo_shortcut(app);
            }
        }
    }
    #[cfg(not(target_os = "macos"))]
    let _ = app;
}

// Every dismiss path in the overlay (Enter / Esc / ✕ / click-outside / the 8s dwell)
// ends up here. Focus goes back BEFORE the toast is ordered out: hiding the frontmost
// app's only window first would let macOS pick the next app itself.
pub fn on_overlay_hide<R: Runtime>(app: &AppHandle<R>) {
    // §9.13: tear down the toast-scoped undo machinery, so ⌘Z returns to the foreground
    // app and a stray click no longer dismisses a now-hidden toast.
    #[cfg(target_os = "macos")]
    crate::double_tap::disarm_overlay_dismiss();
    unregister_undo_shortcut(app);
    // Note-first: give the keyboard back to where the user was working. The stash is
    // empty when the user was already in Spool (nothing to restore) and when a
    // click-outside dismissal cleared it — that click moved focus to an app the USER
    // chose, and yanking them to the stashed one would fight them.
    #[cfg(target_os = "macos")]
    {
        // A toast dismissed before it was ever shown must not activate anything.
        ACTIVATE_ON_SHOWN.store(false, Ordering::SeqCst);
        // Accessibility route: hand the foreground back by pid. Synchronous, so the
        // source app is active again before we ask for the hide.
        if let Some(pid) = RESTORE_FOCUS_PID.lock().unwrap().take() {
            ax_set_frontmost(pid);
            hide_overlay_now(false);
            return;
        }
        let stashed = RESTORE_FOCUS_APP.lock().unwrap().take();
        if let Some(name) = stashed.filter(|n| is_safe_app_name(n)) {
            // Off-thread so this returns at once; React has already unmounted the toast
            // and the window is transparent, so the ~100ms it stays up is invisible.
            // .status() (not .spawn()) so the osascript child is reaped.
            std::thread::spawn(move || {
                let script = format!("tell application \"{}\" to activate", name);
                let _ = std::process::Command::new("osascript")
                    .args(["-e", &script])
                    .status();
                hide_overlay_now(false);
            });
            return;
        }
        // Neither route knows where the user came from (both grants refused). If they
        // clicked the toast, the overlay process is the ACTIVE app — and hiding its only
        // window would leave the foreground held by an app with nothing to type into,
        // measured 2026-08-01. Ask it to step down so macOS hands the foreground to the
        // next app in order, which is the one they clicked away from.
        hide_overlay_now(true);
    }
    #[cfg(not(target_os = "macos"))]
    hide_overlay_now(false);
}

// `release_foreground` asks the overlay process to stop being the active app, not just
// to order its window out — see the last branch of on_overlay_hide.
fn hide_overlay_now(release_foreground: bool) {
    // Windows: the handle travels to the helper because the helper is the process holding
    // the foreground at this moment, and Windows only honours SetForegroundWindow from the
    // process that has it. Taken (not read) — one dismissal, one restore.
    #[cfg(target_os = "windows")]
    let restore = match RESTORE_FOCUS_HWND.swap(0, std::sync::atomic::Ordering::SeqCst) {
        0 => serde_json::Value::Null,
        hwnd => serde_json::json!(hwnd as i64),
    };
    #[cfg(not(target_os = "windows"))]
    let restore = serde_json::Value::Null;
    crate::overlay::send(&serde_json::json!({
        "t": "hide-now",
        "release": release_foreground,
        "restore": restore,
    }));
}

// §9.13: show the undo/redo confirmation in the overlay so it floats over the user's
// current window (not just the hidden main app). Mirrors show_capture_overlay's geometry
// and re-arms the click-outside dismiss watch; the undo shortcut stays registered so the
// user can keep pressing ⌘Z to chain-undo without switching back to Spool. The payload is
// forwarded verbatim to the overlay (OverlayUndoPayload).
#[tauri::command]
pub fn show_undo_overlay<R: Runtime>(
    app: AppHandle<R>,
    payload: serde_json::Value,
) -> Result<(), String> {
    let (origin_x, origin_y) = send_overlay_show(&app, "undo", payload, false)?;
    #[cfg(target_os = "macos")]
    crate::double_tap::arm_overlay_dismiss(
        origin_x,
        origin_y,
        OVERLAY_WIDTH as f64,
        OVERLAY_HEIGHT_COLLAPSED as f64,
    );
    #[cfg(not(target_os = "macos"))]
    let _ = (origin_x, origin_y);
    register_undo_shortcut(&app);
    Ok(())
}

// The user started dragging the capture toast: its on-screen frame is about to change,
// so the §9.13 armed frame would go stale and a click on the relocated toast would read
// as "outside" and wrongly dismiss it. A deliberately-repositioned toast keeps itself up
// — ✕ / Esc / the auto-dismiss timer still close it. No-op when nothing is armed.
pub fn on_overlay_disarm() {
    #[cfg(target_os = "macos")]
    crate::double_tap::disarm_overlay_dismiss();
}

// ⭐ P3-3 (2026-10-02, Ocean: 「捕捉窗口长期固定」). The card's 「固定窗口」 switch, one card at a
// time — the next capture's arm_overlay_dismiss clears it on this side, a fresh show clears
// it on the card's.
//
// Fixed: a click outside no longer dismisses (macOS; Windows never had click-outside, so
// there the switch only stops the card's own 8s timer), and the global ⌘Z comes down. ⚠️ The
// second half is the one that matters: today a card is up for seconds, a fixed one can be up
// all day, and a claimed ⌘Z would spend that day taking every other app's undo away — the
// user undoing their typing in a browser would undo this capture instead. The card's own
// 撤销 button keeps working.
// Un-fixed: today's rule again — the ⌘Z goes back only if this card is one that cannot take
// the foreground (CARD_CLAIMS_UNDO). ⛔ The claim in on_overlay_shown stays exactly as it is;
// this only lifts it for as long as the card is fixed.
pub fn on_overlay_fixed<R: Runtime>(app: &AppHandle<R>, fixed: bool) {
    #[cfg(target_os = "macos")]
    crate::double_tap::hold_overlay_dismiss(fixed);
    if fixed {
        unregister_undo_shortcut(app);
    } else if CARD_CLAIMS_UNDO.load(std::sync::atomic::Ordering::SeqCst) {
        register_undo_shortcut(app);
    }
}

// The overlay resized itself to its real rendered height (e.g. the Redirect dropdown
// opened). Since the window is top-anchored, growing the height extends downward and the
// origin stays put — only the dismiss frame's height needs to follow. No-op when not armed.
pub fn on_overlay_resize(height: f64) {
    #[cfg(target_os = "macos")]
    crate::double_tap::update_overlay_dismiss_height(height);
    #[cfg(not(target_os = "macos"))]
    let _ = height;
}

// Relay a freshly-resolved source label (from the main window's osascript backfill)
// into the overlay so the toast can update its attribution line in real time.
#[tauri::command]
pub fn update_overlay_source(block_id: String, source: String) -> Result<(), String> {
    crate::overlay::send(&serde_json::json!({
        "t": "source-update",
        "payload": { "blockId": block_id, "source": source },
    }));
    Ok(())
}

// P32 任务 10: the picture a card was waiting for — stored by the main window, or not coming. Passed on
// as it is: both ends are ours (overlayProtocol.ts `OverlayShotUpdate`).
#[tauri::command]
pub fn update_overlay_shot(payload: serde_json::Value) -> Result<(), String> {
    crate::overlay::send(&serde_json::json!({ "t": "shot", "payload": payload }));
    Ok(())
}

// Show a failure notice in the overlay (clipboard empty / no capture target / generic
// error). Routing failure feedback through the overlay — not the main window — is what
// makes capture reliable even when the main window is hidden, which is the dominant
// "capture-while-working-in-another-app" case.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OverlayNoticePayload {
    pub kind: String, // "empty" | "no-target" | "error" | "late-shot"
    pub msg: Option<String>,
}

#[tauri::command]
pub fn show_capture_notice<R: Runtime>(
    app: AppHandle<R>,
    payload: OverlayNoticePayload,
) -> Result<(), String> {
    let payload = serde_json::to_value(payload).map_err(|e| e.to_string())?;
    send_overlay_show(&app, "notice", payload, false)?;
    Ok(())
}

// ── 休息提醒的浮窗 (Ocean 2026-08-22) ────────────────────────────────────────────────────
//
// 「跳弹窗，提示需要休息了，不跳主窗（点击弹窗再回到主窗，然后弹窗自动消失）」.
//
// ⚠️⚠️ **This is what makes the rewritten focus criterion shippable.** The criterion now
// measures sittings spent in OTHER applications (§9 第 2 步) — which is the point of it — so
// the five-minute window lock could no longer be justified by 「Spool was frontmost anyway」.
// The choice was between a lock that covers whatever the person is actually doing (breaks
// 「主窗永不跳前」) and a reminder that waits for them to look at Spool (arrives late, possibly
// never). Ocean's answer is neither: the OVERLAY says it, on time, over whatever they are in,
// and the main window moves only when they click — which makes it their action, not Spool's.
//
// ⛔ It goes out as a `notice`-class show, NOT a `show`-class one: `show` is the only kind
// that takes the foreground, and a break card has nothing to type into. See overlay.rs.
/// `work_minutes` is the interval that just elapsed, so the card can name it
/// («已经专注 60 分钟了») instead of hard-coding an hour — Settings owns that number.
///
/// ⚠️ `mainPid` rides along and is filled in HERE, not by the caller: this command runs in the
/// main process, so the pid is simply ours. It has to travel at all because of the direction
/// the Windows grant runs in — `AllowSetForegroundWindow` may only be called by the process
/// that HOLDS the foreground, and after the click that is the overlay, while the window that
/// needs to come up belongs to this process. So we say who to let in, and the overlay spends
/// the grant at the moment of the click (overlay.rs).
#[tauri::command]
pub fn show_break_reminder<R: Runtime>(app: AppHandle<R>, work_minutes: u32) -> Result<(), String> {
    let payload = serde_json::json!({
        "workMinutes": work_minutes,
        "mainPid": std::process::id(),
    });
    send_overlay_show(&app, "break", payload, false)?;
    Ok(())
}

// ── 周回顾更新了 (P10-4, Ocean 2026-10-26 第 220 条) ──────────────────────────────────────────
//
// 「每次周回顾更新弹一个消息，点它跳到周回顾」, answered as 「用捕捉那张浮窗卡的位置弹一张小卡」:
// the break card's way exactly (任务书 §6.2). A `notice`-class show — over whatever the user is in,
// taking no keyboard and moving no window — and a click comes back as `review-open`, which the main
// window answers with `raise_main_window` and the weekly review page. ⛔ Nothing here raises
// anything: the click is the only thing that may, and the card says what it will do.
//
// The payload is the two numbers the card prints, worked out by the main window. The language,
// theme and scheme ride in from settings.json on the show itself (overlay.rs) — the overlay
// process reads no settings of its own.
#[tauri::command]
pub fn show_review_notice<R: Runtime>(app: AppHandle<R>, mut payload: serde_json::Value) -> Result<(), String> {
    // Same reason as the break card's: on Windows the overlay spends the foreground grant at the
    // click, and only this process knows whom to let in.
    if let Some(p) = payload.as_object_mut() {
        p.insert("mainPid".into(), serde_json::json!(std::process::id()));
    }
    send_overlay_show(&app, "review", payload, false)?;
    Ok(())
}

/// Bring the main window up, because the user asked for it by clicking the break card (or, since
/// P10-4, the weekly review card — the same kind of click on the same kind of card).
///
/// ⚠️⚠️ **Read `capture-note-first` before touching this.** 「主窗永不跳前」 is a standing rule
/// and this does not bend it: the rule is about Spool raising itself, and every call here is
/// downstream of a click on a card that says what it will do. What the rule DOES still forbid
/// is the two routes that were measured dead in 2026-08-01:
///
///   ⛔ `activateIgnoringOtherApps:` / a bare `set_focus()` from the background — not refused,
///      SUSPENDED, and cashed in later at the worst moment (the main window darted forward as
///      the overlay closed). It is called below only AFTER the app is already active.
///   ⛔ Waking Spool by NAME (`tell application "Spool" to activate`) — LaunchServices starts a
///      SECOND instance against the same database, which is the 2026-05-29 wipe pattern.
///
/// The route that works is `AXFrontmost` on a pid: immediate, never queued, and never refused
/// on your OWN pid (measured, zero refusals). This runs in the main process, so the pid is
/// ours and that is exactly the safe case.
///
/// ⚠️⚠️ **It also puts the card away, and that is not tidiness — it is the fix for a race.**
/// The obvious shape (card calls `hideOverlay()` on click, main raises its window when the
/// action arrives) sets two focus operations running against each other: the ordinary hide
/// path is `on_overlay_hide`, whose whole job is handing the foreground BACK — to a stashed
/// pid if there is one, and otherwise by stepping the helper down so macOS gives it to the
/// next app in order, i.e. the app the user was in. That is right for a capture toast and
/// exactly wrong here, where the user just asked to go to Spool. So the click does not hide
/// anything; this does, after the foreground is already ours, with `release_foreground:
/// false` — nothing to hand back, because nothing is being taken away from anyone.
/// ⛔ Do not "simplify" this by calling `hideOverlay()` from the card as the other cards do.
#[tauri::command]
pub fn raise_main_window<R: Runtime>(app: AppHandle<R>) {
    #[cfg(target_os = "macos")]
    {
        // Order matters: make the APP active first, then order the window up inside it.
        // macOS hands the keyboard to the active application, not to a window, so a window
        // raised inside an inactive app is a window nobody can type into.
        ax_set_frontmost(std::process::id() as i32);
    }
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.show();
        let _ = w.unminimize();
        let _ = w.set_focus();
    }
    hide_overlay_now(false);
}

// ── 系统空闲 (WORKPLAN-2026-08-20 §9 第 2 步 / 施工细节 A) ────────────────────────────────
//
// How long the MACHINE has gone without a HID event, in milliseconds. This is the input the
// break-reminder criterion was missing: the old rule measured input inside Spool's own
// window, and Spool's whole design premise is that the user is working in some OTHER app —
// the criterion and the product premise were pointing opposite ways.
//
// ⚠️ It is a QUERY, deliberately, not a listener. The reducer in lib/breakReminder.ts is a
// pure function with no timers and no I/O; the tick asks for this value and hands it in, so
// every awkward case (the machine slept, the value is unavailable) stays testable without a
// machine to sit at.
//
// ⚠️ `None` means "could not tell", and the caller must treat that as NOT working rather
// than as working. The reminder locks the window for five minutes; a lock earned by a
// measurement that never happened is the one failure this feature cannot afford.
//
// ⛔ Not a privacy surface, and worth stating because it looks like one: both APIs return a
// duration since the last event. Neither says which key, which app, or where the pointer is.
#[tauri::command(async)]
pub fn system_idle_ms() -> Option<u64> {
    #[cfg(target_os = "macos")]
    {
        // CombinedSessionState = HID hardware plus events posted into this login session,
        // which is what "the person is here" means. HIDSystemState alone misses a user
        // driving the machine through, say, an accessibility tool.
        const COMBINED_SESSION_STATE: u32 = 0;
        // kCGAnyInputEventType — the sentinel that means "any of them", not a real type.
        const ANY_INPUT_EVENT: u32 = !0;
        #[link(name = "CoreGraphics", kind = "framework")]
        extern "C" {
            fn CGEventSourceSecondsSinceLastEventType(state: u32, event_type: u32) -> f64;
        }
        let secs = unsafe { CGEventSourceSecondsSinceLastEventType(COMBINED_SESSION_STATE, ANY_INPUT_EVENT) };
        // A negative or non-finite answer is the API saying it does not know. Rounding that
        // to 0 would read as "the user just typed", which is the wrong direction to guess.
        if !secs.is_finite() || secs < 0.0 {
            return None;
        }
        return Some((secs * 1000.0) as u64);
    }
    #[cfg(target_os = "windows")]
    {
        return crate::win32::system_idle_ms();
    }
    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    {
        None
    }
}

#[cfg(all(test, desktop))]
mod tests {
    use super::*;

    // P22A（第 396 条）：webview 起来之前的菜单也跟界面语言走，英文装机不再闪一下中文。
    #[test]
    fn the_fallback_tray_menu_follows_the_ui_language() {
        assert_eq!(TrayLabels::default().quit, "Quit Spool");
        assert_eq!(TrayLabels::default().switch_target, "Switch capture target");
        crate::mcp::set_test_lang(crate::mcp::Lang::Zh);
        let zh = TrayLabels::default();
        crate::mcp::set_test_lang(crate::mcp::Lang::En);
        assert_eq!(zh.quit, "退出 Spool");
        assert_eq!(zh.current_prefix, "当前目标：");
    }

    // P20-5 (DISCOVERED-20261030-1): a 2560×1440 1× display as primary, the 2× laptop screen
    // (1512×982 points) beside it — tao's numbers as tao produces them on macOS.
    #[test]
    fn the_pointer_on_a_2x_screen_beside_a_1x_primary_finds_that_screen() {
        let primary_scale = 1.0;
        let external = logical_rect(PhysicalPosition::new(0, 0), tauri::PhysicalSize::new(2560, 1440), 1.0);
        // Laptop to the right: origin 2560 pt → tao position 5120 px, size 3024×1964 px.
        let laptop = logical_rect(PhysicalPosition::new(5120, 0), tauri::PhysicalSize::new(3024, 1964), 2.0);
        assert_eq!(laptop, (2560.0, 0.0, 1512.0, 982.0));
        // The pointer at (3000, 500) pt on the laptop: tao reports it × the primary's scale.
        let cursor = (3000.0 * primary_scale, 500.0 * primary_scale);
        let to_logical = |c: (f64, f64)| (c.0 / primary_scale, c.1 / primary_scale);
        assert_eq!(rect_at(to_logical(cursor), &[external, laptop]), Some(1));
        // The old comparison, physical against physical, found no screen (→ primary).
        let physical = [(0.0, 0.0, 2560.0, 1440.0), (5120.0, 0.0, 3024.0, 1964.0)];
        assert_eq!(rect_at(cursor, &physical), None);

        // Laptop to the left (origin −1512 pt → −3024 px), pointer at (−700, 300) pt.
        let left = logical_rect(PhysicalPosition::new(-3024, 0), tauri::PhysicalSize::new(3024, 1964), 2.0);
        assert_eq!(rect_at(to_logical((-700.0, 300.0)), &[external, left]), Some(1));
        assert_eq!(rect_at(to_logical((100.0, 100.0)), &[external, left]), Some(0));
        assert_eq!(rect_at((5000.0, 5000.0), &[external, left]), None);
    }

    // P13 (DISCOVERED-20261106-8): the browser's tail goes, the page title stays whole.
    #[test]
    fn a_browser_caption_loses_only_the_browsers_own_tail() {
        let zw = "Microsoft\u{200B} Edge";
        // The caption Edge really wrote in the VM (copied from the back one of two windows).
        assert_eq!(
            browser_caption("msedge", &format!("P13 Edge 复制测试 and 2 more pages - Profile 1 - {zw}")),
            "P13 Edge 复制测试"
        );
        assert_eq!(browser_caption("msedge", &format!("Notes and 1 more page - {zw}")), "Notes");
        // A " - " inside the page title is the title's own.
        assert_eq!(browser_caption("msedge", &format!("Rust - Wikipedia - {zw}")), "Rust - Wikipedia");
        // A profile the user named cannot be told from the title: kept.
        assert_eq!(browser_caption("msedge", &format!("Plan - Work - {zw}")), "Plan - Work");
        assert_eq!(browser_caption("MSEDGE", "Plan - Microsoft Edge"), "Plan");
        assert_eq!(browser_caption("chrome", "Plan - Google Chrome"), "Plan");
        assert_eq!(browser_caption("firefox", "Plan \u{2014} Mozilla Firefox"), "Plan");
        // No brand at the end ⇒ untouched, even when the words look like Edge's.
        for raw in ["Plans and 2 more pages", "Trip - Profile 1", "Profile 1 - Microsoft Edgy"] {
            assert_eq!(browser_caption("msedge", raw), raw);
        }
        // Nothing left but the brand ⇒ the caption as it was; other programs never touched.
        assert_eq!(browser_caption("msedge", &format!(" - {zw}")), format!(" - {zw}"));
        assert_eq!(browser_caption("notepad", "a.txt - Notepad"), "a.txt - Notepad");
        assert_eq!(browser_caption("WINWORD", "Plan - Google Chrome"), "Plan - Google Chrome");
        // A zero-width character in the page title itself stays.
        assert_eq!(browser_caption("msedge", &format!("a\u{200B}b - {zw}")), "a\u{200B}b");
    }

    // P9F F4 (Ocean 2026-10-11 #81 甲): the long-press card never takes the global ⌘Z; the
    // double-tap card takes it exactly when it will not hold the keyboard (08-15 丙, unchanged).
    #[test]
    fn only_a_double_tap_card_that_cannot_hold_the_keyboard_claims_undo() {
        assert!(card_claims_undo(false, false), "double-tap card, no keyboard: claims");
        assert!(!card_claims_undo(true, false), "double-tap card holding the keyboard: its box answers");
        assert!(!card_claims_undo(false, true), "long-press card: never");
        assert!(!card_claims_undo(true, true), "long-press card: never");
    }

    // The shipped Windows/Linux capture default (src/lib/capture/shortcut.ts
    // DEFAULT_CAPTURE_ACCEL) is the one accelerator no human ever types into the recorder,
    // so nothing else would catch it being unparseable here — and the failure is silent:
    // App.tsx only console.warns, so every install would show 「Ctrl+Space」 in Settings and
    // capture nothing, forever. This is the shared-grammar half of that string; the
    // TypeScript half is pinned in shortcut.test.ts.
    #[test]
    fn the_default_capture_accelerator_parses() {
        use tauri_plugin_global_shortcut::{Code, Modifiers, Shortcut};
        assert_eq!(
            parse_shortcut("control+alt+Space").unwrap(),
            Shortcut::new(Some(Modifiers::CONTROL | Modifiers::ALT), Code::Space)
        );
    }

    // 连续专注判据 (WORKPLAN §9 第 2 步). Not a behaviour test — the value depends on whoever is
    // at the machine — but it does catch the two ways this call fails silently: a wrong
    // event-source constant (which returns a plausible-looking number that never moves) and a
    // wrong unit (seconds reported as milliseconds would read as a machine idle for hours).
    //
    // ⚠️ Tolerant of None on purpose: a headless runner has no window server to ask. What it
    // will not tolerate is an answer that is not a duration a person could have produced.
    #[test]
    fn the_system_idle_clock_answers_in_milliseconds_or_not_at_all() {
        if let Some(ms) = system_idle_ms() {
            assert!(ms < 30 * 24 * 60 * 60 * 1000, "idle of {ms}ms is not a plausible duration");
        }
    }

    // Same for the search default, which Rust ALSO builds itself (search_accelerator) —
    // the two spellings have to agree or a launch registers one and the frontend replaces
    // it with the other on every settings load.
    #[test]
    fn the_search_default_matches_the_frontend_spelling() {
        #[cfg(target_os = "macos")]
        let spec = "meta+shift+KeyF";
        #[cfg(not(target_os = "macos"))]
        let spec = "control+shift+KeyF";
        assert_eq!(parse_shortcut(spec).unwrap(), search_accelerator());
    }

    // P7 验收第一轮：这个结构体是「收进来、再原样发给浮窗」的，没声明的字段会被静默丢掉。
    #[test]
    fn the_overlay_payload_carries_every_field_the_card_reads() {
        let sent = serde_json::json!({
            "blockId": "b", "threadId": "t", "workspaceId": "w", "workspaceTitle": "W",
            "threadTitle": "T", "preview": "一张图片（4×3）", "fullContent": "![](spool-image:i1)",
            "source": null, "prevSourceApp": null, "copyId": "c1", "shotAt": 1_800_000_000_123_u64,
            "image": { "thumb": "data:image/png;base64,AA==", "count": 1, "captionFor": "i1" }
        });
        let payload: OverlayCapturePayload = serde_json::from_value(sent.clone()).unwrap();
        let back = serde_json::to_value(payload).unwrap();
        assert_eq!(back["image"], sent["image"]);
        assert_eq!(back["copyId"], sent["copyId"]);
        assert_eq!(back["shotAt"], sent["shotAt"]);
        // A text capture has no `image` (or screenshot on its way) and sends none.
        let text: OverlayCapturePayload = serde_json::from_value(serde_json::json!({
            "blockId": "b", "threadId": "t", "workspaceId": "w", "workspaceTitle": "W",
            "threadTitle": "T", "preview": "p", "fullContent": "p", "source": null, "prevSourceApp": null
        }))
        .unwrap();
        let text = serde_json::to_value(text).unwrap();
        assert!(text.get("image").is_none() && text.get("shotAt").is_none());
    }

    // 2026-10-18 (〈HAI- Lecture5〉): what System Events prints for `{name, unix id}`.
    #[test]
    fn the_frontmost_process_line_gives_its_name_and_pid() {
        assert_eq!(name_and_pid("Google Chrome, 49341\n"), Some(("Google Chrome".into(), Some(49341))));
        assert_eq!(name_and_pid("Code"), Some(("Code".into(), None)), "no pid: the whole line is the name");
        assert_eq!(name_and_pid("A, B"), Some(("A, B".into(), None)), "a tail that is not a number stays in the name");
        assert_eq!(name_and_pid("  "), None);
    }

    // DISCOVERED-20261030-2: the timeout written into the script is what keeps macOS's
    // Automation dialog up — the hot path's 1 s and the consent wait's 120 s differ only there.
    #[cfg(target_os = "macos")]
    #[test]
    fn the_apple_event_timeout_wraps_every_line_of_the_script() {
        let cmd = osascript_within(CONSENT_WAIT_SECS, &["tell application \"System Events\"", "end tell"]);
        let args: Vec<_> = cmd.get_args().map(|a| a.to_string_lossy().into_owned()).collect();
        assert_eq!(
            args,
            [
                "-e", "with timeout of 120 seconds",
                "-e", "tell application \"System Events\"",
                "-e", "end tell",
                "-e", "end timeout",
            ]
        );
        assert_eq!(cmd.get_program(), "osascript");
    }

    // The source of a capture out of a browser is the window the user is in — the frontmost of
    // the browser's windows on screen — not the browser's own `front window` (Ocean 2026-10-18).
    #[test]
    fn the_browser_window_is_the_frontmost_one_on_screen_not_the_browsers_first() {
        // As browser_tab_title's script prints it, in the browser's own order: the sign-in window
        // first (the browser's idea of front), the lecture behind it.
        let out = "240,0,2320,1352\u{1f}Sign in successful | Claude Platform\u{1e}0,25,1512,982\u{1f}HAI-Lecture5\u{1e}";
        let windows = browser_windows(out);
        assert_eq!(windows.len(), 2);
        assert_eq!(windows[1], BrowserWindow { frame: (0.0, 25.0, 1512.0, 957.0), title: "HAI-Lecture5".into() });
        // The window server: a small bubble of the lecture window in front, then the lecture window.
        let on_screen = [(1200.0, 40.0, 300.0, 120.0), (0.0, 25.0, 1512.0, 957.0), (240.0, 0.0, 2080.0, 1352.0)];
        assert_eq!(window_the_user_is_in(&on_screen, &windows).map(|w| w.title.as_str()), Some("HAI-Lecture5"));
        // Nothing of the browser on screen (another Space): no answer here — the caller falls back
        // to the browser's first window, which is what it always did.
        assert_eq!(window_the_user_is_in(&[], &windows), None);
        // A window server frame a point off still counts (fractional points round differently).
        assert!(window_the_user_is_in(&[(240.4, 0.0, 2080.6, 1351.5)], &windows).is_some());
        // Records that do not parse are skipped, not fatal.
        assert_eq!(browser_windows("junk\u{1e}1,2,3\u{1f}t\u{1e}\n").len(), 0);
    }
}
