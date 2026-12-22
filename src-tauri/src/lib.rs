// ⚠️ Q2 (2026-08-25)：`mcp.rs` 的 tools/list 是一整个 `json!` 字面量，一张表 21 个工具
// 之后撞到了 `json_internal!` 的默认展开上限(128)。⛔ 别为此把那张表拆成几段拼起来 ——
// 一个工具的 schema 和它的描述放在一起是这个文件唯一能读的形态。抬上限就是了。
#![recursion_limit = "512"]

mod api_engine;
// 第二轮压缩实测台（WORKPLAN §9.6.3）。⚠️ 只在测试构建里存在 —— 发布出去的 Spool 里没有它。
#[cfg(test)]
mod compress_sweep;
mod capture;
#[cfg(target_os = "macos")]
mod double_tap;
mod file_follow;
mod file_identity;
// P9Y: a project linked to a folder on disk, and the SPOOL.md it keeps there.
mod folder_link;
mod images;
// P15-4: the gesture decisions, platform-free so the Mac's `cargo test` covers the Windows ones too.
mod modifier_gestures;
// P15-4: the capture-target switcher (双击 ⇧), main-process half.
mod switcher;
// Windows peer of double_tap: the same double-tap-modifier gesture (Ctrl there, ⌥ on
// macOS), built on Raw Input instead of a CGEventTap. Cfg'd out everywhere else.
#[cfg(target_os = "windows")]
mod double_tap_win;
pub mod engine;
pub mod mcp;
pub mod overlay;
pub mod pack;
// Calendar time, split so that only the local-zone half needs the operating system —
// see the module header for why mcp.rs no longer calls libc directly.
mod systime;
pub mod transfer;
// P10: the weekly review's JSON — read, gated, matched to projects.
mod weekly_review;
// The Windows syscalls that have no portable expression. Whole module is cfg'd out
// elsewhere, like double_tap is off Windows.
#[cfg(target_os = "windows")]
mod win32;

// Tests only. `HOME` (`USERPROFILE` / `APPDATA` on Windows) is process-wide, and the test
// harness runs tests on parallel threads: `mcp::one_click_client_config_status_merge_backup`
// points it at a temp dir. ⚠️ Every test that reads `HOME` — itself, or through the
// function under test — holds this lock, or it can read the real home first and the temp
// one a moment later (that was the occasional red `candidate_paths_…`, 2026-10-07).
#[cfg(test)]
pub(crate) fn home_lock() -> std::sync::MutexGuard<'static, ()> {
    static HOME: std::sync::Mutex<()> = std::sync::Mutex::new(());
    // One test failing while it holds the lock must not fail every later one with it.
    HOME.lock().unwrap_or_else(|e| e.into_inner())
}

use tauri::Manager;

// §20.12: the Settings panel shows a copy-paste MCP client config pointing at THIS
// binary — resolved at runtime so dev builds and the installed .app both show a path
// that actually works.
#[tauri::command]
fn mcp_exe_path() -> Result<String, String> {
    std::env::current_exe()
        .map(|p| p.to_string_lossy().into_owned())
        .map_err(|e| e.to_string())
}

// DESIGN_AI_ENGINE §1.4 / §2.1: the settings status line and the render gate for the
// "let AI maintain" actions. Absent CLI is the default state, not an error — the caller
// simply renders nothing (§0).
//
// §7.4: `preferred` is the user's engine pick from settings, and it matters only when both
// CLIs are installed. An unrecognised name is treated as "no preference" rather than
// refused: this value crosses from JS, and the cost of being strict about it is a settings
// page that says no engine is available while one sits installed on the machine.
// ⚠️ `(async)` on a SYNCHRONOUS function, and it is the whole fix for Ocean's 2026-08-18 #3
// (「点设置的按钮和点 AI 引擎、第一次点右边栏展开时卡顿明显」).
//
// A plain `#[tauri::command]` runs on the MAIN thread, which on macOS is the UI thread —
// so every caller of this froze the window for as long as detection took. Detection is up
// to six subprocess spawns (`which` + `--version`, three engines), and the CLIs here are
// Node programs: measured 0.67s on this machine with all three installed, with a 5s
// per-probe ceiling behind it. The right rail probes when it first mounts and the engine
// settings page probes on every open, which is exactly the three places he named.
//
// `(async)` on a sync body puts it on the runtime's thread pool instead (tauri-macros:
// `sync_threadpool`). Nothing about the function changes — it touches no window and no
// menu, so it has no business on the main thread in the first place.
#[tauri::command(async)]
fn ai_engine_status(
    preferred: Option<String>,
    manual_path: Option<String>,
) -> engine::EngineStatus {
    engine::detect(
        preferred.as_deref().and_then(engine::EngineKind::parse),
        manual_path.as_deref(),
    )
}

/// What one finished run hands back to the GUI (DESIGN_WORKBENCH §4.1).
///
/// It used to be a bare `String`, and the frontend threw that string away for every action
/// but one — so a weekly review the AI had fully written was reported to the user as
/// "跑完了，没有新增块" (§1.1: the prompts say "say it to the user and store it only once
/// they agree", and nobody is there to agree in a headless run). The text is the product of
/// two of the three maintenance actions, so it travels as a named field now, beside what it
/// cost and which model spent it.
#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct EngineRunResult {
    /// The AI's final message — a conclusion, a review, a checkup report.
    result: String,
    /// P10: the run finished and spent what it spent, but its answer cannot be used — a weekly
    /// review that did not come back as one complete JSON object. Travels beside the usage
    /// rather than as an `Err`, because an `Err` arrives with no usage and the money would
    /// vanish from the record. `result` is empty then: ⛔ never half an answer.
    error: Option<String>,
    /// Which engine actually ran. Resolved in Rust, because a preference naming an
    /// uninstalled engine falls back (DESIGN_AI_ENGINE §7.4).
    engine: String,
    usage: engine::RunUsage,
    /// P16-3: a follow-up's 「建议你关」 / 「这条要你自己答」 / rechecked blocks, taken out of its last message
    /// (`mcp::split_follow_up_review`) — the run card puts a button on each. Empty for every other action.
    follow_up_review: Vec<serde_json::Value>,
}

// DESIGN_AI_ENGINE §5 M2: all three actions. The prompt comes from mcp.rs's
// guidance_text — the same constant source as the MCP prompts of the same names (§2.2),
// never a copy, so re-wording one reaches both surfaces.
// Runs on a blocking thread: the CLI takes minutes, and the UI stays live throughout
// (§1.2 — no modal, the user can keep working or switch away).
/// DESIGN_WORKBENCH §9.3 #4 — what the rail shows while the run is still going.
///
/// One event name for the whole feature: the frontend appends deltas and swaps the caption
/// on a tool. Emitted from the reader thread, so it arrives while the CLI is still typing —
/// that is the entire difference from before, when the first thing the UI heard about a run
/// was that it had finished.
const PROGRESS_EVENT: &str = "engine:progress";

#[tauri::command]
async fn ai_engine_run(
    app: tauri::AppHandle,
    action: String,
    project: String,
    timeout_secs: u64,
    engine: Option<String>,
    model: Option<String>,
    effort: Option<String>,
    // The hand-typed CLI path from settings, if any — passed on the run for the same reason
    // the probe takes it: the engine the settings page found must be the engine that runs.
    manual_path: Option<String>,
) -> Result<EngineRunResult, String> {
    // An unknown name is refused outright rather than falling through to a default: a
    // typo that silently ran a different action against the user's library would be worse
    // than an error nobody sees.
    if !matches!(
        action.as_str(),
        "distill" | "thread_health" | "weekly_review" | "follow_up_brief" | "follow_up"
    ) {
        return Err(format!("unsupported action: {action}"));
    }
    // DESIGN_FOLLOW_UP §2.5-3: reaching the open web is granted to ONE action and nothing
    // else. Decided HERE, from the action name, rather than passed in from JS — a caller
    // that could ask for web access would be a caller that could ask for it while running
    // 去重. Note that drafting the brief does NOT get it: that job is "read this project
    // and say what about it needs outside evidence", which is answerable from the library
    // alone.
    let web = action == "follow_up";
    tauri::async_runtime::spawn_blocking(move || {
        // 周回顾 is the one action that is not about the thread it was started from —
        // it reads the whole library's digest (§1.1). Passing a project would not narrow
        // it, it would just be ignored, so it is not passed.
        let args = if action == "weekly_review" {
            serde_json::json!({})
        } else {
            serde_json::json!({ "project": project })
        };
        // §11.2-C: the headless wording. Nobody is at the screen for an engine-slot run, so
        // the prompt must not end by asking for a yes — the run card is where the user says it.
        // P10: a weekly review keeps the digest its prompt carried — the answer is checked
        // against exactly that (`weekly_structured`).
        let (prompt, digest) = if action == "weekly_review" {
            let (prompt, digest) = mcp::weekly_review_headless()?;
            (prompt, Some(digest))
        } else {
            (mcp::guidance_text_headless(&action, &args)?, None)
        };
        // max_turns: the agentic loop needs a few turns (read the material, then write one
        // block); 12 is generous for that and still a hard stop. A follow-up spends turns
        // searching before it has anything to propose, so it gets more — still a ceiling,
        // just one that fits the job. Reaches claude only: codex has no equivalent flag,
        // so there the timeout is the whole ceiling (§7.3).
        let max_turns = if web { 24 } else { 12 };
        // P16-0: resolved the same way the prompt above resolved it, so the two name one project.
        let only = if web { Some(mcp::engine_project_id(&project)?) } else { None };
        let preferred = engine.as_deref().and_then(engine::EngineKind::parse);
        // W3-c: an unrecognised model name is dropped rather than passed on. This value
        // crosses from settings.json, which the user edits by hand, and a typo reaching
        // `--model` would fail the run with a CLI error about a flag they never typed.
        // ⚠️ The check itself lives in `run_action` now that each engine has its own
        // catalogue — only the engine that actually runs knows which names are valid, and a
        // preference naming an uninstalled engine falls back to a different one (§7.4).
        // §9.13, same rule as the model above and for the same reason — settings.json is
        // hand-editable. Unlike `--model`, a bad effort value would not even fail: claude
        // silently ignores anything outside its three words, so a typo would just quietly
        // not do what the user asked. Filtered here so the picker's promise is the truth.
        let effort = effort.filter(|e| engine::CLAUDE_EFFORTS.contains(&e.as_str()));
        let emit = std::sync::Arc::new(move |p: engine::Progress| {
            use tauri::Emitter;
            let _ = app.emit(PROGRESS_EVENT, p);
        });
        engine::run_action(
            preferred,
            manual_path.as_deref(),
            &prompt,
            timeout_secs,
            max_turns,
            web,
            // P10 验收第一轮: 「已完成的项目不允许进周回顾」 — its Spool server hides them.
            digest.is_some(),
            // P16-0 (HANDOFF 第 279 条): a follow-up's Spool server sees only the project it follows up.
            only.as_deref(),
            model.as_deref(),
            effort.as_deref(),
            emit,
            None,
        )
            .map(|(kind, env)| {
                // P10-1: the review is read here, in Rust, before anything is stored. ⛔ A reply
                // that does not read is a failed run, not a review shown half.
                let (result, error) = match &digest {
                    Some(digest) => match mcp::weekly_structured(&env.result, digest, true) {
                        Ok(json) => (json, None),
                        Err(e) => (String::new(), Some(e)),
                    },
                    None => (env.result, None),
                };
                // P16-3: a follow-up's review list comes off the end of its message; the card shows the rest.
                let (result, follow_up_review) = match only.as_deref() {
                    Some(id) => mcp::split_follow_up_review(id, &result),
                    None => (result, Vec::new()),
                };
                EngineRunResult { result, error, engine: kind.as_str().to_string(), usage: env.usage, follow_up_review }
            })
    })
    .await
    .map_err(|e| e.to_string())?
}

// §1.2: the running pill is clickable, and this is what it calls. Returns whether there
// was anything to stop — a click that lands just after the run finished is not an error.
// Blocks the AI already wrote stay where they are (append-only, §2.3): stopping is not
// undoing, and the toast says so.
#[tauri::command]
fn ai_engine_cancel() -> bool {
    engine::request_cancel()
}

// §20.12 one-click MCP client hookup (2026-07-07) — see mcp.rs for the fs/JSON logic.
// Status probe for the Settings badge; write happens only on the user's button press.
// Same reason as `ai_engine_status` above: reads (and for `configure`, rewrites + backs up)
// several config files under the user's home. File IO is short but it is not free, and the
// MCP settings page fires two of these the moment it opens.
#[tauri::command(async)]
fn mcp_client_status(client: String) -> Result<String, String> {
    mcp::client_status(&client)
}

#[tauri::command(async)]
fn configure_mcp_client(client: String) -> Result<String, String> {
    mcp::configure_client(&client)
}

// §9.4 丙 (2026-08-11): when each client last actually connected. The badge beside it reads
// the client's config file, which only says an entry exists — this is the half that says
// somebody used it. Never fails: no file means nothing has ever connected.
#[tauri::command(async)]
fn mcp_clients_seen() -> serde_json::Value {
    mcp::clients_seen()
}

// Double-tap ⌥ needs the Input Monitoring TCC grant (see double_tap.rs module doc):
// a listen-only tap without it only sees Spool's own events. The main window asks
// this at startup / on focus to drive the quiet onboarding banner.
#[tauri::command]
fn input_monitoring_granted() -> bool {
    #[cfg(target_os = "macos")]
    {
        double_tap::input_monitoring_granted()
    }
    #[cfg(not(target_os = "macos"))]
    {
        true
    }
}

// The suppression tap (double_tap.rs, 2026-07-29) needs the Accessibility grant to
// delete a consumed double-tap from the event stream — without it the gesture is
// shared and Claude Desktop's quick-entry pops alongside every capture.
#[tauri::command]
fn accessibility_granted() -> bool {
    #[cfg(target_os = "macos")]
    {
        double_tap::accessibility_granted()
    }
    #[cfg(not(target_os = "macos"))]
    {
        true
    }
}

// false = macOS has never asked about Input Monitoring, so its dialog is still to come and
// the banner explains first (double_tap.rs `input_monitoring_asked`). Off macOS nothing asks.
#[tauri::command]
fn input_monitoring_asked() -> bool {
    #[cfg(target_os = "macos")]
    {
        double_tap::input_monitoring_asked()
    }
    #[cfg(not(target_os = "macos"))]
    {
        true
    }
}

// Decision ③ (2026-07-31): clients that are not installed stay listed in gray, with a
// pointer to where to get them. Fixed key→URL table — no user input reaches `open`.
// URLs checked alive 2026-07-31; they are external facts, re-verify before editing.
#[tauri::command]
fn open_mcp_client_page(client: String) -> Result<(), String> {
    let url = match client.as_str() {
        "claude" => "https://claude.ai/download",
        "claude-code" => "https://claude.com/claude-code",
        "cursor" => "https://cursor.com",
        "vscode" => "https://code.visualstudio.com",
        "windsurf" => "https://windsurf.com",
        "codex" => "https://developers.openai.com/codex",
        "gemini" => "https://github.com/google-gemini/gemini-cli",
        other => return Err(format!("unknown MCP client: {other}")),
    };
    // Same opener the project-file rows use, so the URL takes the platform's registered
    // handler rather than a second hand-rolled route per OS. Windows needs this to work:
    // "MCP 接得上" is in the first release, and a client the user has not installed yet
    // starts with the download page.
    capture::open_default_handler(url).map_err(|e| e.to_string())
}

// §2.1 route A (2026-07-31): a fresh Input Monitoring grant never becomes visible to
// the already-running process — probe evidence: same signed binary, a new process
// preflights granted=1 while the pre-grant process polls 0 for 90+ minutes. So the
// tap can only come alive through a full relaunch; this gives the banner a one-click
// way to do it instead of narrating "tray icon → Quit → reopen".
#[tauri::command]
fn restart_app(app: tauri::AppHandle) {
    app.restart();
}

// The banner's button for one of the two switches capture needs (DISCOVERED-20261030-5, Ocean
// 10-30:「需要在提示中清晰指出，并且每次一键引导用户去设置打开」). Asking first is what puts Spool
// in that list — a pane without Spool in it is a dead end — and the first time ever it is also
// macOS's own dialog (DESIGN_FIRST_RUN 拍板点 3: startup never asks, this press does). Then
// System Settings at that pane, so every press lands on the switch whether or not a dialog
// came up. Fixed names and URLs, no user input reaches `open` — no injection surface.
#[tauri::command]
fn open_capture_permission(which: String) -> Result<(), String> {
    #[cfg(target_os = "macos")]
    {
        let pane = match which.as_str() {
            "input_monitoring" => {
                double_tap::request_input_monitoring();
                "Privacy_ListenEvent"
            }
            "accessibility" => {
                double_tap::request_accessibility();
                "Privacy_Accessibility"
            }
            other => return Err(format!("unknown permission: {other}")),
        };
        std::process::Command::new("open")
            .arg(format!("x-apple.systempreferences:com.apple.preference.security?{pane}"))
            .spawn()
            .map(|_| ())
            .map_err(|e| e.to_string())
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = which;
        Err("macOS only".into())
    }
}

// Single call site for `generate_context!`, which embeds the whole frontend bundle —
// invoking the macro once per entry point would embed it twice.
fn context() -> tauri::Context<tauri::Wry> {
    tauri::generate_context!()
}

// `spool --overlay`: the capture toast's own process (overlay.rs).
pub fn run_overlay() {
    overlay::run_helper(context());
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let mut builder = tauri::Builder::default();

    // Single-instance MUST be the first plugin: when a second Spool process is launched
    // (a stray `open -a Spool` / `tell application "Spool"`, an old bundle, a double-
    // click), it hands off to the already-running instance and exits BEFORE opening
    // sqlite:spool.db. That makes it impossible for two processes to contend for the DB —
    // the root of the "database is locked" + data-wipe incident (2026-05-29). The
    // callback just surfaces the existing window.
    #[cfg(desktop)]
    {
        builder = builder.plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            capture::show_main_window(app);
        }));
    }

    builder = builder
        .plugin(tauri_plugin_sql::Builder::default().build())
        .plugin(tauri_plugin_store::Builder::default().build())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_clipboard_manager::init())
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![
            capture::get_foreground_app,
            capture::set_tray_targets,
            capture::open_target,
            capture::path_is_dir,
            capture::cursor_in_main_webview,
            capture::show_capture_overlay,
            capture::show_undo_overlay,
            capture::update_overlay_source,
            capture::update_overlay_shot,
            capture::show_capture_notice,
            capture::set_shortcuts,
            capture::set_shortcut_recording,
            capture::set_capture_disabled,
            switcher::set_switcher_gesture,
            switcher::show_target_switcher,
            capture::set_close_hint_pending,
            capture::hide_main_window,
            capture::probe_browser_automation,
            capture::system_idle_ms,
            capture::show_break_reminder,
            capture::show_review_notice,
            capture::raise_main_window,
            overlay::overlay_db_reply,
            pack::write_pack_folder,
            pack::write_pack_file,
            pack::pack_source_sizes,
            pack::write_pack_export,
            pack::open_nearest_folder,
            file_follow::locate_files,
            file_follow::find_same_name,
            file_follow::relocate_file,
            file_follow::keep_file_identities,
            file_follow::restore_file_identities,
            folder_link::folder_inspect,
            folder_link::folder_state_file_choice,
            folder_link::folder_connect,
            folder_link::folder_view,
            folder_link::folder_view_workspace,
            folder_link::folder_privacy_changed,
            folder_link::folder_linked_workspaces,
            folder_link::folder_mark_synced,
            folder_link::folder_set_state_files,
            folder_link::folder_set_primary,
            folder_link::folder_disconnect,
            folder_link::folder_refresh_protocols,
            folder_link::folder_rewrite_protocol,
            folder_link::folder_protocol_diff,
            folder_link::folder_relocate,
            folder_link::folder_cache_text,
            folder_link::folder_set_pointers,
            folder_link::folder_global_hint,
            folder_link::folder_linked_paths,
            folder_link::file_stamp,
            transfer::export_library,
            transfer::stage_import_db,
            transfer::discard_import_staging,
            transfer::count_missing_targets,
            images::block_image_preview,
            images::block_image_full,
            images::add_block_image,
            images::add_block_images_from_paths,
            images::add_block_image_from_clipboard,
            images::clipboard_image_size,
            images::find_new_screenshot,
            images::clipboard_changed_since_shot,
            images::screenshot_goes_to_clipboard,
            images::cached_block_images,
            images::clipboard_image_files,
            images::clipboard_text_html,
            images::block_image_thumb,
            api_engine::compress_pack_via_api,
            api_engine::compress_pack_via_cli,
            api_engine::stale_scan_via_cli,
            api_engine::compress_cancel,
            api_engine::compress_sidecar_present,
            api_engine::compress_duplicate_probe,
            api_engine::forward_duplicate_check,
            api_engine::stale_scan_via_api,
            api_engine::stale_scan_ws_via_cli,
            api_engine::stale_scan_ws_via_api,
            api_engine::repo_check_via_cli,
            api_engine::repo_check_via_api,
            api_engine::weekly_review_via_api,
            api_engine::api_balance,
            api_engine::api_models,
            api_engine::follow_up_via_api,
            api_engine::follow_up_brief_via_api,
            api_engine::api_key_save,
            api_engine::api_key_load,
            api_engine::api_key_present,
            ai_engine_status,
            ai_engine_run,
            ai_engine_cancel,
            mcp_exe_path,
            mcp_client_status,
            mcp_clients_seen,
            configure_mcp_client,
            open_mcp_client_page,
            input_monitoring_granted,
            input_monitoring_asked,
            accessibility_granted,
            open_capture_permission,
            restart_app,
        ]);

    #[cfg(desktop)]
    {
        use tauri::Emitter;
        use tauri_plugin_global_shortcut::ShortcutState;

        // Launch at login (§9.12). Desktop-only; the LaunchAgent backend on macOS.
        builder = builder.plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            None::<Vec<&str>>,
        ));

        builder = builder.plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(|app, shortcut, event| {
                    // Match against the *currently registered* accelerators (§19.1),
                    // which the user can re-bind at runtime — not the hard-coded
                    // defaults. try_state can only be None before setup() runs, which
                    // is before any shortcut is registered, so a press can't reach here.
                    let Some(cfg) = app.try_state::<capture::ShortcutConfig>() else {
                        return;
                    };
                    let capture_acc = *cfg.capture.lock().unwrap();
                    let search_acc = *cfg.search.lock().unwrap();
                    let undo_acc = *cfg.undo.lock().unwrap();
                    if Some(*shortcut) == undo_acc {
                        // §9.13 frictionless undo: registered only while the capture toast
                        // is up, so a press here means "undo the capture I just made" —
                        // works from any app without switching back to Spool.
                        if event.state() == ShortcutState::Pressed {
                            let _ = app.emit("undo-trigger", ());
                        }
                    } else if Some(*shortcut) == capture_acc {
                        // Log every state change (Pressed AND Released) so a missing
                        // capture can be triaged: if stderr shows neither, macOS dropped
                        // the keypress before us; if it shows Pressed but JS doesn't see
                        // [capture] trigger, the emit/listener path is the suspect.
                        eprintln!("[shortcut] capture state={:?}", event.state());
                        if event.state() == ShortcutState::Pressed {
                            // Payload `true` marks this as the user-bound capture shortcut
                            // (no default since 2026-07-07), distinguishing it from the
                            // double-tap ⌥ path (null payload) in the frontend's logs.
                            let _ = app.emit("capture-trigger", true);
                        }
                    } else if shortcut == &search_acc {
                        eprintln!("[shortcut] search state={:?}", event.state());
                        if event.state() == ShortcutState::Pressed {
                            // ⌘⇧F is system-global, so the main window may be hidden —
                            // surface it before the overlay (which lives inside it) opens.
                            capture::show_main_window(app);
                            let _ = app.emit("search-trigger", ());
                        }
                    }
                })
                .build(),
        );
    }

    builder
        .on_window_event(|window, event| {
            // Closing the main window hides it — the app stays resident in the tray so the
            // global shortcut keeps working.
            if window.label() == "main" {
                match event {
                    tauri::WindowEvent::CloseRequested { api, .. } => {
                        api.prevent_close();
                        // Windows only, and only the first time: ✕ is when 「Spool 去哪儿了」
                        // gets asked, so the first one is spent answering it and the window
                        // stays up until the card's button finishes the close. See
                        // capture.rs's CLOSE_HINT section for why the icon cannot simply be
                        // made visible instead.
                        #[cfg(target_os = "windows")]
                        let hinted = capture::consume_close_hint(window);
                        #[cfg(not(target_os = "windows"))]
                        let hinted = false;
                        if !hinted {
                            let _ = window.hide();
                        }
                    }
                    // macOS sometimes silently invalidates registered global shortcuts after
                    // sleep/wake or Spaces switches — the OS keeps the registration record
                    // but never fires the handler. Re-checking on every main-window focus is
                    // cheap insurance: if the registration is still live, is_registered short-
                    // circuits and we do nothing; if it's been lost we re-establish.
                    #[cfg(desktop)]
                    tauri::WindowEvent::Focused(true) => {
                        use tauri_plugin_global_shortcut::GlobalShortcutExt;
                        let app = window.app_handle();
                        let gs = app.global_shortcut();
                        if let Some(cfg) = app.try_state::<capture::ShortcutConfig>() {
                            // …unless the user is recording a chord right now, in which case
                            // the registrations are DOWN on purpose (capture.rs
                            // set_shortcut_recording) and re-establishing them here would
                            // take the keys back out of the recorder's hands.
                            if cfg.recording.load(std::sync::atomic::Ordering::SeqCst) {
                                return;
                            }
                            for acc in [
                                *cfg.capture.lock().unwrap(),
                                Some(*cfg.search.lock().unwrap()),
                            ]
                            .into_iter()
                            .flatten()
                            {
                                if !gs.is_registered(acc) {
                                    if let Err(e) = gs.register(acc) {
                                        eprintln!(
                                            "[shortcut] re-register on focus failed: {e}"
                                        );
                                    } else {
                                        eprintln!("[shortcut] re-registered on focus");
                                    }
                                }
                            }
                        }
                    }
                    _ => {}
                }
            }
        })
        .setup(|app| {
            // Ensure the directory the SQL plugin will open `sqlite:spool.db` against
            // exists *before* it tries. Some Tauri 2 plugin-sql versions don't
            // auto-create the parent dir on first launch and the frontend hangs forever
            // on `Database.load(...)`.
            //
            // ⚠️ The plugin resolves a relative sqlite URL against the CONFIG dir — Roaming
            // AppData on Windows, not Local (on macOS the two are one folder) — and
            // `transfer::data_dir` IS that directory, the one every Rust-side connection opens
            // too. One definition, so the plugin and the Rust side can never again look in two
            // different folders (P13, DISCOVERED-20261106-7: on Windows they did, and every
            // image, folder link and library export went to an empty `spool.db` under Local).
            if let Ok(dir) = transfer::data_dir(app.handle()) {
                let _ = std::fs::create_dir_all(&dir);
            }

            fit_main_window_to_work_area(app.handle());


            #[cfg(desktop)]
            {
                use tauri::tray::TrayIconBuilder;
                use tauri_plugin_global_shortcut::GlobalShortcutExt;

                // 捕捉总开关(2026-08-22)。⚠️ 顺序是死的:先把 settings.json 里那个值读回来,
                // 再建菜单和图标 —— 菜单里的勾和图标的深浅都是照着它画的,而 webview 还要
                // 一两秒才起得来。图标和菜单的两份说明搬进了 capture.rs(tray_image /
                // build_tray_menu),因为暂停开关一变还要照同样的规则再画一次。
                let capture_off = capture::load_capture_disabled();
                switcher::load_gesture_setting();
                let initial_menu =
                    capture::build_tray_menu(app.handle(), "", &[], &Default::default())?;
                let icon = capture::tray_image(app.handle(), capture_off);
                let tray = TrayIconBuilder::with_id("main")
                    .icon(icon)
                    .icon_as_template(cfg!(target_os = "macos"))
                    .tooltip("Spool · 思簿")
                    .menu(&initial_menu)
                    .on_menu_event(|app, event| {
                        capture::handle_menu_event(app, event.id.as_ref());
                    });
                // ⚠️ Windows convention, and on Windows it is not decoration: closing the
                // window only hides it, so the tray is the way back — and a Windows user
                // reaches for a LEFT click to get a window back (右键 is for the menu).
                // Tauri's default shows the menu on either button, which on Windows reads
                // as "the app is gone and the icon does nothing useful".
                // macOS keeps the default: a menu-bar item there opens its menu on click.
                #[cfg(not(target_os = "macos"))]
                let tray = tray.show_menu_on_left_click(false).on_tray_icon_event(
                    |tray, event| {
                        use tauri::tray::{MouseButton, MouseButtonState, TrayIconEvent};
                        if let TrayIconEvent::Click {
                            button: MouseButton::Left,
                            button_state: MouseButtonState::Up,
                            ..
                        } = event
                        {
                            capture::show_main_window(tray.app_handle());
                        }
                    },
                );
                tray.build(app)?;

                // Live shortcut config (§19.1): search starts at its platform default;
                // capture has NO default binding since 2026-07-07 (⌘⇧C retired —
                // double-tap ⌥ is the trigger; a user-bound shortcut from Settings is
                // re-applied via `set_shortcuts` once the frontend loads settings).
                // Registering search here means it works from the first launch
                // instant, before the webview is even ready.
                app.manage(capture::ShortcutConfig {
                    capture: std::sync::Mutex::new(None),
                    search: std::sync::Mutex::new(capture::search_accelerator()),
                    // §9.13: registered on demand while the capture toast is visible.
                    undo: std::sync::Mutex::new(None),
                    recording: std::sync::atomic::AtomicBool::new(false),
                });
                if let Err(e) = app
                    .global_shortcut()
                    .register(capture::search_accelerator())
                {
                    eprintln!("failed to register search shortcut: {e}");
                }
            }

            // macOS only: install the double-tap ⌥ listener on its own thread (it
            // runs CFRunLoopRun() which blocks). Missing Input Monitoring permission
            // is preflighted/prompted inside (see double_tap.rs module doc); the UI
            // shows an onboarding banner until the grant lands.
            #[cfg(target_os = "macos")]
            double_tap::install(app.handle().clone());

            // Windows: the same gesture, double-tap Ctrl, on its own Raw Input message
            // pump (double_tap_win.rs). No permission to preflight — Raw Input needs no
            // grant — so it either arms and logs it, or logs the OS error and leaves the
            // Settings capture chord as the way in.
            #[cfg(target_os = "windows")]
            double_tap_win::install(app.handle().clone());

            // The capture toast's own process (overlay.rs). Started here, not on the
            // first capture: a webview cold start on the hot path would blow the
            // <200ms keypress → toast budget.
            #[cfg(desktop)]
            overlay::spawn_helper(app.handle().clone());

            Ok(())
        })
        .build(context())
        .expect("error while building tauri application")
        // ⚠️ Ocean, Windows 验收 #13: clicking ✕ closed the whole app. On macOS an app with
        // no visible window keeps running by itself; everywhere else the event loop ends
        // when the last window goes, and the tray icon goes with it — which takes the only
        // way back to a hidden window AND the only way to quit, and leaves the shortcut
        // dead. `CloseRequested` above hides instead of closing, so this should not be
        // reachable; it is here because the cost of being wrong about that is the app
        // vanishing on the platform where the tray IS the app.
        //
        // `code.is_none()` is what keeps a real quit real: 退出 in the tray menu goes
        // through `app.exit(0)` and restart_app through `AppHandle::restart()`, and both
        // arrive here with a code — only an exit nobody asked for is prevented.
        .run(|_app, event| {
            if let tauri::RunEvent::ExitRequested { code: None, api, .. } = event {
                api.prevent_exit();
            }
        });
}

// Open inside the screen the user actually has.
//
// Ocean, 2026-08-17 (2560×1600 laptop): 「打开之后底部一小部分被 windows 的程序坞挡住了」.
// The configured 1600×1000 is a LOGICAL size, and Windows laptops ship scaled — at 150%
// that display is 1706×1066 logical, of which the taskbar takes the bottom ~48. So the
// window is taller than the space it is allowed to occupy and the last rows land under the
// taskbar.
//
// ⚠️⚠️ **2026-08-21: this stopped being a Windows problem, and the gate came off.** It shipped
// as `#[cfg(target_os = "windows")]`, reasoned as "nothing on macOS reports this". That was
// true the day it was written — Ocean's Mac was on More Space (1800×1169), where 1600×1000
// fits. He moved to the default scaling (1512×982) and it does not: measured on the running
// app, the main window sat at (100, 51) at 1600×1000, i.e. **188pt off the right edge and
// 69pt off the bottom, with 55% of the right rail off-screen** — every launch, since nothing
// persists window state. The two most common Mac laptops (14" 1512×982, 13" Air 1470×956)
// both fail it. Full measurement in `docs/CHECK-DISPLAY-2026-08-21.md`.
//
// So the reason was never "Windows"; it was "the window is bigger than the work area", and
// that is platform-independent. `work_area()` is implemented on macOS too (NSScreen's
// `visibleFrame` — menu bar and Dock already excluded), so the body needs no per-OS branch.
//
// The work area is the taskbar/Dock-excluded rectangle of the monitor the window opened on —
// asking the OS for it is the only way to be right on every DPI, taskbar edge and monitor.
// Chrome (title bar + borders) is measured rather than assumed: `set_size` sets the INNER
// size, and the difference is what would otherwise still hang off the bottom.
//
// ⚠️⚠️ **P9F F7 (Ocean 2026-10-11 #85): the window now ALWAYS takes its size from the screen**,
// not only when 1600×1000 does not fit. His words: 「spool打开后的默认长宽比不对，现在近似一个正方形，
// 不好看，需要改成和电脑窗口一致的长宽比，并且放大，保留小部分缝隙」. On his 2560×1440 external
// (work area 2560×1352) the old rule left a 1600×1000 window — it fitted, so nothing moved —
// which reads as a small near-square in a wide screen. See `main_window_size`.
//
// Once per launch, from `setup` only: reopening from the tray, or a size the user dragged to,
// is never touched again. Nothing about the window is persisted (separate question).
// The window should not be seen at 1600×1000 first: `setup` runs inside the event loop's Ready
// callback right after the config window is built, before the run loop draws anything (the same
// place the shrink-to-fit has run since 08-21). Checked by eye on a cold start, not measured.
fn fit_main_window_to_work_area(app: &tauri::AppHandle) {
    use tauri::{LogicalSize, PhysicalPosition, PhysicalSize};
    let Some(win) = app.get_webview_window("main") else {
        return;
    };
    let (Ok(Some(monitor)), Ok(outer), Ok(inner)) =
        (win.current_monitor(), win.outer_size(), win.inner_size())
    else {
        return;
    };
    let work = *monitor.work_area();
    let chrome = (outer.width.saturating_sub(inner.width), outer.height.saturating_sub(inner.height));
    // The floor is the configured minimum (860×560 logical): a work area smaller than that
    // has no answer, and shrinking past it would just move the clipping inside the app.
    let min = LogicalSize::new(860.0, 560.0).to_physical::<u32>(monitor.scale_factor());
    let (w, h) = main_window_size((work.size.width, work.size.height), chrome, (min.width, min.height));
    if win.set_size(PhysicalSize::new(w, h)).is_err() {
        return;
    }
    // ⚠️ Re-positioning is NOT cosmetic and not optional: a window resized but left at its old
    // x can hang off an edge (1600→1512 at x=100 is still 100pt over). Centring is simply the
    // position that is always inside, on every edge, and it is what makes the gap even.
    // Re-read: the resize is what decides how much room is left to centre in.
    let Ok(outer) = win.outer_size() else { return };
    let (x, y) = centred(
        (work.position.x, work.position.y),
        (work.size.width, work.size.height),
        (outer.width, outer.height),
    );
    let _ = win.set_position(PhysicalPosition::new(x, y));
}

/// The gap left on EACH side of the main window, as a share of the work area's own length on
/// that axis. ⚠️ One share for both axes is what keeps the window's shape the screen's shape
/// (Ocean: 「和电脑窗口一致的长宽比」). 4% is the starting value from the taskbook — on his
/// external that is about 100pt left/right and 54pt top/bottom; he may ask for more or less.
const MAIN_WINDOW_GAP: f64 = 0.04;

/// P9F F7: the main window's INNER size (what `set_size` sets) for a work area — the whole
/// window, title bar included, is the work area shrunk by `MAIN_WINDOW_GAP` on every side; the
/// chrome comes off that. Never below the configured minimum. All in physical pixels.
fn main_window_size(work: (u32, u32), chrome: (u32, u32), min: (u32, u32)) -> (u32, u32) {
    let keep = |len: u32| (f64::from(len) * (1.0 - 2.0 * MAIN_WINDOW_GAP)).round() as u32;
    (
        keep(work.0).saturating_sub(chrome.0).max(min.0),
        keep(work.1).saturating_sub(chrome.1).max(min.1),
    )
}

/// Top-left that centres a window of `outer` size in the work area (never left of / above it).
fn centred(work_pos: (i32, i32), work: (u32, u32), outer: (u32, u32)) -> (i32, i32) {
    (
        work_pos.0 + ((work.0 as i32 - outer.0 as i32) / 2).max(0),
        work_pos.1 + ((work.1 as i32 - outer.1 as i32) / 2).max(0),
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    // P9F F7 (Ocean 2026-10-11 #85) on his two screens, in physical pixels at 2× (a 28pt title
    // bar = 56px of chrome), and on a screen too small for the minimum.
    #[test]
    fn the_main_window_takes_the_screens_shape_with_a_small_even_gap() {
        let chrome = (0, 56);
        let min = (1720, 1120); // 860×560 logical
        for (work, gap_pt) in [((5120, 2704), (102.5, 54.0)), ((3024, 1900), (60.5, 38.0))] {
            let (w, h) = main_window_size(work, chrome, min);
            let outer = (w + chrome.0, h + chrome.1);
            // Same shape as the work area (to rounding), whole window included.
            let ratio = |a: (u32, u32)| f64::from(a.0) / f64::from(a.1);
            assert!((ratio(outer) - ratio(work)).abs() < 0.002, "{outer:?} vs {work:?}");
            // An even gap, centred: about 4% of each side's own length.
            let (x, y) = centred((0, 0), work, outer);
            assert_eq!((f64::from(x as u32) / 2.0, f64::from(y as u32) / 2.0), gap_pt, "{work:?}");
            assert_eq!(x as u32 * 2 + outer.0, work.0);
        }
        // Too small a screen: the minimum wins, as before.
        assert_eq!(main_window_size((1800, 1200), chrome, min), min);
        // A work area that does not start at 0 (a second display, a top/left taskbar).
        assert_eq!(centred((2560, 40), (1000, 600), (900, 500)), (2610, 90));
    }
}
