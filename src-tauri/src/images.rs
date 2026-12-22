//! P7-6 (Ocean 2026-09-30 §9.2 第 11 条 + 10-07 第 43、44 条) — images inside blocks.
//!
//! The bytes live in the library file (`block_images`, v32): an export is one `VACUUM INTO`
//! and the images go with it, an import merges them like any other row. A block may hold
//! several; `position` orders them.
//!
//! Why this is Rust and not the webview: tauri-plugin-sql moves values as JSON, so a BLOB
//! comes back as an array of numbers and cannot be bound at all. Everything that touches the
//! bytes — storing, scaling a preview, handing over the original — happens here, on its own
//! SQLite connection, and the webview only ever receives a `data:` URL: the content security
//! policy allows `img-src 'self' data:` and ⛔ that is not changed by one character.
//!
//! ⛔ No network anywhere in this file, and the `image` crate pulls none in (`cargo tree`).

use std::io::Cursor;

use base64::Engine as _;
use image::{GenericImageView, ImageFormat, ImageReader, Limits};
use rusqlite::{Connection, OpenFlags, OptionalExtension};
use serde::Serialize;

/// One image, at most this many bytes (as stored). A full-screen Retina screenshot is a few
/// megabytes; 20 MB leaves room for a large photo and refuses what is really a file.
pub const MAX_IMAGE_BYTES: usize = 20 * 1024 * 1024;
/// Decoding guard: an image claiming more pixels than this is refused rather than allocated.
const MAX_EDGE_PX: u32 = 20_000;
/// The preview's longer edge, in device pixels (a block shows it at most ~480 CSS px wide).
pub const PREVIEW_EDGE_PX: u32 = 960;

/// What gets stored: the original bytes (TIFF converted to PNG — the macOS clipboard hands
/// screenshots over as TIFF, and a webview on Windows cannot draw one), and what they are.
#[derive(Debug)]
pub struct Prepared {
    pub format: &'static str,
    pub width: u32,
    pub height: u32,
    pub bytes: Vec<u8>,
}

/// The webview's view of one stored image — never the bytes.
#[derive(Debug, Serialize, Clone, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ImageMeta {
    pub id: String,
    pub block_id: String,
    pub position: i64,
    pub format: String,
    pub width: i64,
    pub height: i64,
    pub size_bytes: i64,
    pub created_at: i64,
}

fn limits() -> Limits {
    let mut l = Limits::default();
    l.max_image_width = Some(MAX_EDGE_PX);
    l.max_image_height = Some(MAX_EDGE_PX);
    l
}

/// Errors come back as codes, never sentences: the webview writes the words in the user's
/// language (`too_large:<bytes>` / `unsupported`).
pub fn prepare(bytes: Vec<u8>) -> Result<Prepared, String> {
    let bytes = if is_heic(&bytes) { heic_to_jpeg(&bytes)? } else { bytes };
    if bytes.len() > MAX_IMAGE_BYTES {
        return Err(format!("too_large:{}", bytes.len()));
    }
    let mut reader = ImageReader::new(Cursor::new(&bytes))
        .with_guessed_format()
        .map_err(|_| "unsupported".to_string())?;
    reader.limits(limits());
    let format = match reader.format() {
        Some(ImageFormat::Png) => "png",
        Some(ImageFormat::Jpeg) => "jpeg",
        Some(ImageFormat::Gif) => "gif",
        Some(ImageFormat::WebP) => "webp",
        Some(ImageFormat::Tiff) => "tiff",
        _ => return Err("unsupported".into()),
    };
    // Decoded in full once, here: a file that only has a valid header must not get in and
    // then fail every time it is drawn.
    let img = reader.decode().map_err(|_| "unsupported".to_string())?;
    let (width, height) = img.dimensions();
    if format != "tiff" {
        return Ok(Prepared { format, width, height, bytes });
    }
    let mut png = Vec::new();
    img.write_to(&mut Cursor::new(&mut png), ImageFormat::Png)
        .map_err(|_| "unsupported".to_string())?;
    if png.len() > MAX_IMAGE_BYTES {
        return Err(format!("too_large:{}", png.len()));
    }
    Ok(Prepared { format: "png", width, height, bytes: png })
}

/// P9H-7 ② (DISCOVERED-20261008-3): an iPhone photo is HEIC, which the decoder here does not
/// read — it used to be 「这不是能放进块里的图片」. Told apart by its `ftyp` box brand.
fn is_heic(bytes: &[u8]) -> bool {
    const BRANDS: [&[u8; 4]; 8] = [b"heic", b"heix", b"hevc", b"hevx", b"heim", b"heis", b"mif1", b"msf1"];
    bytes.len() >= 12 && &bytes[4..8] == b"ftyp" && BRANDS.iter().any(|b| &bytes[8..12] == *b)
}

/// HEIC → JPEG with the system's own converter (`sips`, part of every macOS — no crate, nothing
/// leaves the machine). Through two temporary files, removed either way. Anything it cannot
/// convert is `unsupported`, as before.
#[cfg(target_os = "macos")]
fn heic_to_jpeg(bytes: &[u8]) -> Result<Vec<u8>, String> {
    use std::sync::atomic::{AtomicU64, Ordering};
    static N: AtomicU64 = AtomicU64::new(0);
    let stem = std::env::temp_dir().join(format!("spool-heic-{}-{}", std::process::id(), N.fetch_add(1, Ordering::Relaxed)));
    let (src, out) = (stem.with_extension("heic"), stem.with_extension("jpg"));
    let converted = std::fs::write(&src, bytes)
        .ok()
        .and_then(|()| {
            std::process::Command::new("/usr/bin/sips")
                .args(["-s", "format", "jpeg"])
                .arg(&src)
                .arg("--out")
                .arg(&out)
                .stdin(std::process::Stdio::null())
                .stdout(std::process::Stdio::null())
                .stderr(std::process::Stdio::null())
                .status()
                .ok()
        })
        .filter(|st| st.success())
        .and_then(|_| std::fs::read(&out).ok());
    let _ = std::fs::remove_file(&src);
    let _ = std::fs::remove_file(&out);
    converted.ok_or_else(|| "unsupported".to_string())
}
#[cfg(not(target_os = "macos"))]
fn heic_to_jpeg(_bytes: &[u8]) -> Result<Vec<u8>, String> {
    Err("unsupported".into())
}

/// Appends after the block's last image, in the order given. Refuses a block that is not
/// there (an image with no block is invisible everywhere and would only take up space).
pub fn insert_images(
    conn: &Connection,
    block_id: &str,
    images: &[Prepared],
    now: i64,
) -> Result<Vec<ImageMeta>, String> {
    let exists: Option<i64> = conn
        .query_row("SELECT 1 FROM blocks WHERE id = ?1", [block_id], |r| r.get(0))
        .optional()
        .map_err(|e| e.to_string())?;
    if exists.is_none() {
        return Err("no_block".into());
    }
    let mut next: i64 = conn
        .query_row(
            "SELECT COALESCE(MAX(position), -1) + 1 FROM block_images WHERE block_id = ?1",
            [block_id],
            |r| r.get(0),
        )
        .map_err(|e| e.to_string())?;
    let mut out = Vec::with_capacity(images.len());
    for img in images {
        let id = crate::mcp::new_id()?;
        conn.execute(
            "INSERT INTO block_images (id, block_id, position, bytes, format, width, height,
                                       size_bytes, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
            rusqlite::params![
                id,
                block_id,
                next,
                img.bytes,
                img.format,
                img.width,
                img.height,
                img.bytes.len() as i64,
                now
            ],
        )
        .map_err(|e| e.to_string())?;
        out.push(ImageMeta {
            id,
            block_id: block_id.to_string(),
            position: next,
            format: img.format.to_string(),
            width: i64::from(img.width),
            height: i64::from(img.height),
            size_bytes: img.bytes.len() as i64,
            created_at: now,
        });
        next += 1;
    }
    Ok(out)
}

pub fn read_image(conn: &Connection, id: &str) -> Result<(String, Vec<u8>), String> {
    conn.query_row("SELECT format, bytes FROM block_images WHERE id = ?1", [id], |r| {
        Ok((r.get(0)?, r.get(1)?))
    })
    .map_err(|_| "no_image".to_string())
}

fn mime(format: &str) -> &'static str {
    match format {
        "jpeg" => "image/jpeg",
        "gif" => "image/gif",
        "webp" => "image/webp",
        _ => "image/png",
    }
}

fn data_url(mime: &str, bytes: &[u8]) -> String {
    format!("data:{mime};base64,{}", base64::engine::general_purpose::STANDARD.encode(bytes))
}

/// The original, untouched.
pub fn full_data_url(format: &str, bytes: &[u8]) -> String {
    data_url(mime(format), bytes)
}

/// Small enough to draw in a block. An image already within the edge is handed over as it is
/// (a small GIF keeps moving); a larger one is scaled down and re-encoded — PNG when it has
/// transparency, JPEG otherwise.
pub fn preview_data_url(format: &str, bytes: &[u8]) -> Result<String, String> {
    preview_data_url_at(format, bytes, PREVIEW_EDGE_PX)
}

fn preview_data_url_at(format: &str, bytes: &[u8], edge: u32) -> Result<String, String> {
    let mut reader = ImageReader::new(Cursor::new(bytes))
        .with_guessed_format()
        .map_err(|e| e.to_string())?;
    reader.limits(limits());
    let img = reader.decode().map_err(|e| e.to_string())?;
    let (w, h) = img.dimensions();
    if w.max(h) <= edge {
        return Ok(full_data_url(format, bytes));
    }
    let small = img.thumbnail(edge, edge);
    let mut out = Vec::new();
    if small.color().has_alpha() {
        small
            .write_to(&mut Cursor::new(&mut out), ImageFormat::Png)
            .map_err(|e| e.to_string())?;
        Ok(data_url("image/png", &out))
    } else {
        image::codecs::jpeg::JpegEncoder::new_with_quality(&mut out, 85)
            .encode_image(&small.to_rgb8())
            .map_err(|e| e.to_string())?;
        Ok(data_url("image/jpeg", &out))
    }
}

/// P9H-6: one picture handed to an AI is kept under this many bytes — a model rejects larger
/// image content outright (Claude's limit is 5 MB), and a reply carries several.
pub const AI_IMAGE_MAX_BYTES: usize = 3_500_000;

/// A picture for an AI: its media type, its bytes, and the width × height they are.
pub type ForAi = (&'static str, Vec<u8>, (u32, u32));

/// P9H-6 (Ocean 10-16 第 148 条) — a picture as an AI is handed it: long edge at most `edge`,
/// under AI_IMAGE_MAX_BYTES. One already small enough goes as it is stored (every stored format —
/// PNG, JPEG, GIF, WebP; TIFF became PNG on the way in — is one models take); a larger one is
/// scaled down and re-encoded, PNG when it has transparency (JPEG if that is still too big),
/// JPEG otherwise. Returns the media type, the bytes, and the size handed over.
pub fn for_ai(format: &str, bytes: &[u8], edge: u32) -> Result<ForAi, String> {
    let mut reader = ImageReader::new(Cursor::new(bytes))
        .with_guessed_format()
        .map_err(|e| e.to_string())?;
    reader.limits(limits());
    let img = reader.decode().map_err(|e| e.to_string())?;
    let (w, h) = img.dimensions();
    if w.max(h) <= edge && bytes.len() <= AI_IMAGE_MAX_BYTES {
        return Ok((mime(format), bytes.to_vec(), (w, h)));
    }
    let small = if w.max(h) > edge { img.thumbnail(edge, edge) } else { img };
    let dims = small.dimensions();
    let mut out = Vec::new();
    if small.color().has_alpha() {
        small.write_to(&mut Cursor::new(&mut out), ImageFormat::Png).map_err(|e| e.to_string())?;
        if out.len() <= AI_IMAGE_MAX_BYTES {
            return Ok(("image/png", out, dims));
        }
        out.clear();
    }
    image::codecs::jpeg::JpegEncoder::new_with_quality(&mut out, 85)
        .encode_image(&small.to_rgb8())
        .map_err(|e| e.to_string())?;
    Ok(("image/jpeg", out, dims))
}

// ---------------------------------------------------------------------------------------
// P7-8 — a file to point at. The bytes live in the library, so a pack (and get_blocks) can
// only name a picture once a copy of it sits on disk: `image-cache/<id>.<ext>` beside
// spool.db. It is a cache — deleting the folder loses nothing, the next pack writes it again.
// Ocean 2026-10-08 chose the full path in the pack line (a local AI can open it).
// ---------------------------------------------------------------------------------------

pub const IMAGE_CACHE_DIR: &str = "image-cache";

/// `image-cache/` beside the library file this connection has open — taken from the
/// connection itself (sqlite's own, symlink-resolved path), on BOTH sides: the GUI's pack and
/// the MCP server's must print the very same path. None for an in-memory library.
pub fn cache_dir_of(conn: &Connection) -> Option<std::path::PathBuf> {
    let db = conn.path().filter(|p| !p.is_empty())?;
    Some(std::path::Path::new(db).parent()?.join(IMAGE_CACHE_DIR))
}

fn cache_ext(format: &str) -> &'static str {
    match format {
        "jpeg" => "jpg",
        "gif" => "gif",
        "webp" => "webp",
        _ => "png",
    }
}

/// P8-1: the extension a copy of this stored picture takes — the cache's own, so a pack exported
/// to a folder names its pictures the way the cache does. `no_image` when it is no longer stored.
pub(crate) fn stored_ext(conn: &Connection, id: &str) -> Result<&'static str, String> {
    conn.query_row("SELECT format FROM block_images WHERE id = ?1", [id], |r| r.get::<_, String>(0))
        .map(|format| cache_ext(&format))
        .map_err(|_| "no_image".to_string())
}

/// One picture of a block, as the pack and get_blocks describe it.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CachedImage {
    pub id: String,
    pub block_id: String,
    pub path: String,
    pub format: String,
    pub width: i64,
    pub height: i64,
    pub size_bytes: i64,
}

/// How a pack line (and get_blocks) names a copy. On Windows with `/`: in a Markdown link a `\`
/// before punctuation is an escape (`\_`, `\#` …), so `C:\…` breaks wherever a folder name starts
/// with one, and Windows opens `C:/…` all the same (P9X, DISCOVERED-20261020-4). Elsewhere the
/// path as it is — a Mac's pack does not change by a byte.
fn shown_path(file: &std::path::Path) -> String {
    let s = file.to_string_lossy().into_owned();
    if cfg!(windows) {
        s.replace('\\', "/")
    } else {
        s
    }
}

/// The pictures of these blocks, in order, each with a copy on disk under `cache_dir`
/// (written now when missing). A copy that cannot be written still gets its path — the
/// line says where it would be, and the next call tries again.
pub fn cached_images_of(
    conn: &Connection,
    cache_dir: &std::path::Path,
    block_ids: &[&str],
) -> Result<Vec<CachedImage>, String> {
    if block_ids.is_empty() {
        return Ok(Vec::new());
    }
    let marks = vec!["?"; block_ids.len()].join(", ");
    let mut stmt = conn
        .prepare(&format!(
            "SELECT id, block_id, format, width, height, size_bytes FROM block_images
              WHERE block_id IN ({marks}) ORDER BY block_id, position"
        ))
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map(rusqlite::params_from_iter(block_ids.iter()), |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, String>(2)?,
                r.get::<_, i64>(3)?,
                r.get::<_, i64>(4)?,
                r.get::<_, i64>(5)?,
            ))
        })
        .map_err(|e| e.to_string())?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| e.to_string())?;
    let mut out = Vec::with_capacity(rows.len());
    for (id, block_id, format, width, height, size_bytes) in rows {
        let file = cache_dir.join(format!("{id}.{}", cache_ext(&format)));
        if !file.exists() {
            if let Ok((_, bytes)) = read_image(conn, &id) {
                let _ = std::fs::create_dir_all(cache_dir);
                let tmp = file.with_extension("partial");
                if std::fs::write(&tmp, &bytes).is_ok() {
                    let _ = std::fs::rename(&tmp, &file);
                }
            }
        }
        out.push(CachedImage {
            id,
            block_id,
            path: shown_path(&file),
            format,
            width,
            height,
            size_bytes,
        });
    }
    Ok(out)
}

/// The GUI's pack (PackDialog, a workspace export) asks for the same copies the MCP pack
/// writes — same folder, same names, so both renderers print the same line.
#[tauri::command(async)]
pub fn cached_block_images(app: tauri::AppHandle, block_ids: Vec<String>) -> Result<Vec<CachedImage>, String> {
    let conn = open_library(&app)?;
    let dir = cache_dir_of(&conn).ok_or_else(|| "no_library".to_string())?;
    let ids: Vec<&str> = block_ids.iter().map(String::as_str).collect();
    cached_images_of(&conn, &dir, &ids)
}

pub(crate) fn open_library(app: &tauri::AppHandle) -> Result<Connection, String> {
    open_library_at(&crate::transfer::data_dir(app)?)
}

/// ⛔ Never creates the file: the GUI's migrations own creating the library. The flags are
/// rusqlite's defaults minus CREATE, so a wrong folder is an error rather than a fresh empty
/// library that every later query fails on with "no such table" (P13, DISCOVERED-20261106-7).
fn open_library_at(dir: &std::path::Path) -> Result<Connection, String> {
    let path = dir.join("spool.db");
    let conn = Connection::open_with_flags(
        &path,
        OpenFlags::SQLITE_OPEN_READ_WRITE | OpenFlags::SQLITE_OPEN_URI | OpenFlags::SQLITE_OPEN_NO_MUTEX,
    )
    .map_err(|e| {
        crate::mcp::zh_en(
            format!("无法打开 Spool 资料库（{}）：{e}", path.display()),
            format!("Couldn't open Spool's library ({}): {e}", path.display()),
        )
    })?;
    // The webview holds its own connection to the same file (WAL); wait for it rather than
    // fail when both write at once.
    conn.busy_timeout(std::time::Duration::from_secs(5)).map_err(|e| e.to_string())?;
    crate::transfer::check_library(&conn)?;
    Ok(conn)
}

fn now_ms() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

/// P14 hotfix (Ocean 2026-11-06: Spool quit after a long-press ⌥). The system clipboard's objects are not
/// safe to touch from two threads at once: the crash report has `EXC_BAD_ACCESS` inside arboard's autorelease
/// pool, on a worker thread reading the clipboard's HTML while the clipboard plugin read its text on another
/// (a capture asked for both at once). A stand-alone check (6 threads, read-only) aborted 2 runs in 3 without
/// a lock and 0 in 3 with one. So EVERY clipboard read Spool does itself takes this one lock — including the
/// fingerprint the ⌥ listener's helper thread takes after a screenshot chord, which could always collide.
/// ⛔ Never call one of these from inside another (the lock is not re-entrant).
static PASTEBOARD: std::sync::Mutex<()> = std::sync::Mutex::new(());

pub(crate) fn pasteboard() -> std::sync::MutexGuard<'static, ()> {
    PASTEBOARD.lock().unwrap_or_else(|e| e.into_inner())
}

/// P7 验收第一轮 (Ocean 2026-10-08 第 2 条): image files copied in Finder (⌘C on the file). The
/// clipboard then holds a link to the file and its NAME as text — capturing the text saved only
/// the name. Only image files count; anything else falls through to the text as before.
#[tauri::command(async)]
pub fn clipboard_image_files() -> Vec<String> {
    let _one_at_a_time = pasteboard();
    let Ok(mut cb) = arboard::Clipboard::new() else { return Vec::new() };
    let Ok(files) = cb.get().file_list() else { return Vec::new() };
    files
        .into_iter()
        .filter(|p| p.is_file() && has_image_extension(p))
        .map(|p| p.to_string_lossy().into_owned())
        .collect()
}

/// What a capture reads off the clipboard: its plain text, and its HTML.
#[derive(serde::Serialize)]
pub struct ClipboardText {
    text: String,
    html: String,
}

/// P14 插队 (Ocean 2026-11-06, HANDOFF §9.2 第 250 条): the clipboard's plain text AND its HTML, so a capture
/// can keep what a copied answer looked like — its tables, lists and formulas, which the plain text has
/// already lost (lib/capture/htmlToMarkdown.ts). Either is empty when absent. arboard reads `public.html` on
/// macOS and "HTML Format" on Windows (whose header the TS side strips).
/// ⚠️ ONE command, one clipboard handle, the two reads one after the other, under the lock — the first
/// version read them as two commands at the same time, and that is what crashed (see PASTEBOARD).
#[tauri::command(async)]
pub fn clipboard_text_html() -> ClipboardText {
    let _one_at_a_time = pasteboard();
    let Ok(mut cb) = arboard::Clipboard::new() else {
        return ClipboardText { text: String::new(), html: String::new() };
    };
    let text = cb.get_text().unwrap_or_default();
    let html = cb.get().html().unwrap_or_default();
    ClipboardText { text, html }
}

/// A small preview for the capture card (第 1 条: 不知道存了什么图片) — its own size, not cached.
#[tauri::command(async)]
pub fn block_image_thumb(app: tauri::AppHandle, id: String, edge: u32) -> Result<String, String> {
    let conn = open_library(&app)?;
    let (format, bytes) = read_image(&conn, &id)?;
    preview_data_url_at(&format, &bytes, edge.clamp(64, PREVIEW_EDGE_PX))
}

/// The preview of one stored image, as a `data:` URL.
// ⚠️ `(async)`: decoding a large photo takes a noticeable fraction of a second, and a sync
// command runs on the main thread — the whole window would freeze (tauri-sync-commands).
#[tauri::command(async)]
pub fn block_image_preview(app: tauri::AppHandle, id: String) -> Result<String, String> {
    let conn = open_library(&app)?;
    let (format, bytes) = read_image(&conn, &id)?;
    preview_data_url(&format, &bytes)
}

/// The original of one stored image, as a `data:` URL — for 「点开看原图」.
#[tauri::command(async)]
pub fn block_image_full(app: tauri::AppHandle, id: String) -> Result<String, String> {
    let conn = open_library(&app)?;
    let (format, bytes) = read_image(&conn, &id)?;
    Ok(full_data_url(&format, &bytes))
}

/// Store one image into a block from raw bytes (the request body; the block id rides in the
/// `block-id` header). One call per image keeps every message to one image's size.
#[tauri::command]
pub async fn add_block_image(
    app: tauri::AppHandle,
    request: tauri::ipc::Request<'_>,
) -> Result<ImageMeta, String> {
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else {
        return Err("unsupported".into());
    };
    let block_id = request
        .headers()
        .get("block-id")
        .and_then(|v| v.to_str().ok())
        .ok_or_else(|| "no_block".to_string())?
        .to_string();
    let bytes = bytes.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let prepared = prepare(bytes)?;
        let conn = open_library(&app)?;
        let mut metas = insert_images(&conn, &block_id, &[prepared], now_ms())?;
        Ok(metas.remove(0))
    })
    .await
    .map_err(|e| e.to_string())?
}

// ---------------------------------------------------------------------------------------
// P7-7 — where images come in from: a screenshot that was just taken, files dragged onto the
// window, the clipboard.
// ---------------------------------------------------------------------------------------

/// Images a block can take, by extension, when they arrive as files (drag, screenshot). The
/// content decides in `prepare`; this only sorts a dropped batch before anything is read.
pub const IMAGE_EXTENSIONS: [&str; 7] = ["png", "jpg", "jpeg", "gif", "webp", "tif", "tiff"];

fn has_image_extension(p: &std::path::Path) -> bool {
    p.extension()
        .and_then(|e| e.to_str())
        .map(|e| IMAGE_EXTENSIONS.contains(&e.to_ascii_lowercase().as_str()) || e.eq_ignore_ascii_case("heic"))
        .unwrap_or(false)
}

/// The system marks every screenshot it writes with this attribute (names are localised —
/// 「Screenshot …」, 「截屏…」 — the attribute is not).
#[cfg(target_os = "macos")]
fn is_marked_screenshot(p: &std::path::Path) -> bool {
    use std::os::unix::ffi::OsStrExt;
    let Ok(path) = std::ffi::CString::new(p.as_os_str().as_bytes()) else { return false };
    let name = c"com.apple.metadata:kMDItemIsScreenCapture";
    // size query only (null buffer): ≥ 0 means the attribute is there.
    unsafe { libc::getxattr(path.as_ptr(), name.as_ptr(), std::ptr::null_mut(), 0, 0, 0) >= 0 }
}
/// P9H-7 ③: Win+PrtScn writes into a folder that holds only screenshots (the system's
/// 「图片\屏幕截图」), so there every picture counts — there is no mark to read.
#[cfg(target_os = "windows")]
fn is_marked_screenshot(_p: &std::path::Path) -> bool {
    true
}
#[cfg(not(any(target_os = "macos", target_os = "windows")))]
fn is_marked_screenshot(_p: &std::path::Path) -> bool {
    false
}

fn modified_ms(m: &std::fs::Metadata) -> u64 {
    m.modified()
        .ok()
        .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

/// How far before the chord a file may be dated and still count (clock granularity, and the
/// key-down being observed a beat after the system started writing).
const SHOT_SLACK_MS: u64 = 2_000;

/// When a screenshot was TAKEN (wall ms, to the second), from the time in its name — 「Screenshot … at
/// 22.40.46.png」, 「截屏… 下午10.40.46.png」 — and when the file landed. The file's own dates only say when
/// it landed, which the floating thumbnail holds back by seconds. Minutes and seconds are enough and are
/// the same in every language and on a 12-hour clock; counting in quarter hours needs no time zone either
/// (every zone is off UTC by a whole number of them). None = no time in the name.
fn taken_ms(name: &str, landed_ms: u64) -> Option<u64> {
    let named = name.split(|c: char| !c.is_ascii_digit() && c != '.').rev().find_map(|run| {
        let [_, m, s] = run.trim_matches('.').split('.').collect::<Vec<_>>()[..] else { return None };
        let two = |p: &str| (p.len() == 2).then(|| p.parse::<u64>().ok()).flatten().filter(|n| *n < 60);
        Some(two(m)? * 60 + two(s)?)
    })?;
    const QUARTER: u64 = 15 * 60;
    let landed = landed_ms / 1_000;
    Some((landed - (landed + QUARTER - named % QUARTER) % QUARTER) * 1_000)
}

/// 「刚截的那张」: in `dir`, the newest image file marked as a screenshot that belongs to the chord at
/// `since_ms` — `until_ms` is the next chord, if there has been one. `Err` only when the folder cannot
/// be read at all — on macOS that is the Desktop permission being refused ("denied").
pub fn pick_new_screenshot(
    dir: &std::path::Path,
    since_ms: u64,
    until_ms: Option<u64>,
) -> Result<Option<std::path::PathBuf>, String> {
    Ok(newest_shot_in(dir, since_ms, until_ms, is_marked_screenshot)?.map(|(_, p)| p))
}

/// The newest image in `dir` that `is_shot` accepts and that belongs to the chord at `since_ms`: when
/// it was written (wall ms) and where. `is_shot` is the platform's way of knowing a screenshot
/// (macOS: the system's mark; Windows: the folder itself) — a parameter so both are testable.
/// ⭐ P32 任务 10: belonging goes by when the picture was TAKEN — after this chord, before the next one.
/// Two screenshots a few seconds apart: the first one's file lands after the second one's chord, and the
/// second capture used to take it. A name without a time falls back to when the file landed.
fn newest_shot_in(
    dir: &std::path::Path,
    since_ms: u64,
    until_ms: Option<u64>,
    is_shot: impl Fn(&std::path::Path) -> bool,
) -> Result<Option<(u64, std::path::PathBuf)>, String> {
    let entries = std::fs::read_dir(dir).map_err(|e| {
        if e.kind() == std::io::ErrorKind::PermissionDenied { "denied".to_string() } else { e.to_string() }
    })?;
    let mut best: Option<(u64, std::path::PathBuf)> = None;
    for entry in entries.flatten() {
        let path = entry.path();
        let Ok(meta) = entry.metadata() else { continue };
        if !meta.is_file() || !has_image_extension(&path) {
            continue;
        }
        let at = modified_ms(&meta);
        let ours = match taken_ms(&entry.file_name().to_string_lossy(), at) {
            // The name drops the fraction of a second, hence the 1 000.
            Some(taken) => taken + 1_000 > since_ms && until_ms.is_none_or(|next| taken < next),
            None => at + SHOT_SLACK_MS >= since_ms,
        };
        if !ours || !is_shot(&path) {
            continue;
        }
        if best.as_ref().is_none_or(|(b, _)| at > *b) {
            best = Some((at, path));
        }
    }
    Ok(best)
}

/// P9H-7 ③: a Win+PrtScn this recent still names the picture the next double-tap Ctrl captures —
/// the same 10 s the Mac's copy gate gives a screenshot chord. Times are GetMessageTime ms,
/// which wrap (about every 49 days), hence `wrapping_sub`. Lives here, not in the Windows-only
/// module, so it is tested on every platform (and only called on Windows).
#[cfg_attr(not(target_os = "windows"), allow(dead_code))]
pub fn win_shot_still_fresh(shot_at: i32, now: i32, window_ms: i32) -> bool {
    (0..=window_ms).contains(&now.wrapping_sub(shot_at))
}

/// P9H-7 ①: when (wall ms) the newest screenshot written since `since_ms` landed — None when
/// there is none yet, or the folder cannot be read.
pub fn screenshot_landed_since(since_ms: u64) -> Option<u64> {
    newest_shot_in(&screenshot_dir()?, since_ms, None, is_marked_screenshot).ok().flatten().map(|(at, _)| at)
}

/// 2026-10-18: what the clipboard holds as text and files, as one number — None when it holds
/// neither (empty, or only a picture). Compared, never stored or sent anywhere.
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
pub fn clipboard_fingerprint() -> Option<u64> {
    use std::hash::{Hash, Hasher};
    let _one_at_a_time = pasteboard();
    let mut cb = arboard::Clipboard::new().ok()?;
    let text = cb.get_text().ok().filter(|t| !t.is_empty());
    let files = cb.get().file_list().ok().filter(|f| !f.is_empty());
    if text.is_none() && files.is_none() {
        return None;
    }
    // DefaultHasher::new() has fixed keys: the same contents give the same number all run long.
    let mut h = std::collections::hash_map::DefaultHasher::new();
    (text, files).hash(&mut h);
    Some(h.finish())
}

/// How long after a ⌘C keydown the copying app may still be writing it. A key macro that sends
/// ⌘C and the double-tap together puts ~10 ms between them (Ocean's log, 2026-10-18).
#[cfg(target_os = "macos")]
const COPY_SETTLE_MS: u64 = 150;

/// 2026-10-18 (Ocean, 〈HAI- Lecture5〉: 「框选截图双击 option 无法捕捉截图，粘贴板一直保留着文本
/// 数据」): a ⌘C pressed after a screenshot chord — did it bring anything new? A ⌘⇧4 picture goes
/// to a file, so the clipboard still holds the text from before; a ⌘C with that text still selected
/// writes it again, one with nothing selected writes nothing — either way the capture took the old
/// text over the picture just taken. Now that ⌘C only wins when the clipboard differs from what it
/// held at the chord. true = it does (capture the clipboard, as before); false = the screenshot.
#[tauri::command(async)]
pub fn clipboard_changed_since_shot() -> bool {
    #[cfg(target_os = "macos")]
    {
        let settled = crate::double_tap::last_copy_wall_ms() + COPY_SETTLE_MS;
        let now = now_ms() as u64;
        if settled > now {
            std::thread::sleep(std::time::Duration::from_millis(settled - now));
        }
        // Not measured (a newer chord is still being read): say "changed" — the old behaviour.
        crate::double_tap::clipboard_at_shot().is_none_or(|before| clipboard_fingerprint() != before)
    }
    #[cfg(not(target_os = "macos"))]
    {
        true
    }
}

/// `defaults read com.apple.screencapture <key>`, or None when unset.
fn screencapture_pref(key: &str) -> Option<String> {
    let out = std::process::Command::new("defaults")
        .args(["read", "com.apple.screencapture", key])
        .output()
        .ok()?;
    if !out.status.success() {
        return None;
    }
    let v = String::from_utf8_lossy(&out.stdout).trim().to_string();
    (!v.is_empty()).then_some(v)
}

/// Where ⌘⇧3/4/5 write their files: the user's setting, else the Desktop (the system default).
#[cfg(not(target_os = "windows"))]
fn screenshot_dir() -> Option<std::path::PathBuf> {
    let home = std::env::var_os("HOME").map(std::path::PathBuf::from)?;
    Some(match screencapture_pref("location") {
        Some(loc) if loc == "~" => home,
        Some(loc) if loc.starts_with("~/") => home.join(&loc[2..]),
        Some(loc) => std::path::PathBuf::from(loc),
        None => home.join("Desktop"),
    })
}

/// P9H-7 ③ (Ocean 10-16 第 152 条): where Win+PrtScn writes — the system's Screenshots known
/// folder (「图片\屏幕截图」 by default, wherever the user or OneDrive has moved it), asked of the
/// system rather than spelled out. ⚠️ Not compiled on the development Mac (memory §43): written
/// against windows-sys 0.61.2's own signatures — SHGetKnownFolderPath(*const GUID, u32, HANDLE,
/// *mut PWSTR) -> HRESULT, the returned string freed with CoTaskMemFree.
#[cfg(target_os = "windows")]
fn screenshot_dir() -> Option<std::path::PathBuf> {
    use std::os::windows::ffi::OsStringExt;
    use windows_sys::Win32::System::Com::CoTaskMemFree;
    use windows_sys::Win32::UI::Shell::{FOLDERID_Screenshots, SHGetKnownFolderPath};
    let mut raw: windows_sys::core::PWSTR = std::ptr::null_mut();
    let hr = unsafe { SHGetKnownFolderPath(&FOLDERID_Screenshots, 0, std::ptr::null_mut(), &mut raw) };
    let dir = (hr >= 0 && !raw.is_null()).then(|| {
        // SAFETY: on success `raw` is a NUL-terminated wide string the system allocated.
        let len = (0..).take_while(|&i| unsafe { *raw.add(i) } != 0).count();
        let wide = unsafe { std::slice::from_raw_parts(raw, len) };
        std::path::PathBuf::from(std::ffi::OsString::from_wide(wide))
    });
    // Freed on failure too (the docs say so; a null pointer is a no-op).
    unsafe { CoTaskMemFree(raw as *const std::ffi::c_void) };
    dir
}

/// ⌘⇧5's toolbar can be set to put the picture on the clipboard instead of in a file.
#[tauri::command(async)]
pub fn screenshot_goes_to_clipboard() -> bool {
    screencapture_pref("target").as_deref() == Some("clipboard")
}

/// Wait for the screenshot whose chord was at `since_ms` to land as a file. While the floating
/// thumbnail is up (the system default, about five seconds) the picture is on no disk at all, so this
/// looks again every 150 ms, a minute at most. `Ok(None)` = nothing came.
/// ⚠️ Reading the Desktop is what makes macOS ask once 「“Spool”想访问“桌面”文件夹中的文件」
/// (Ocean 2026-10-08: 弹一次就弹一次). A refusal comes back as `Err("denied")`.
/// P32 任务 10: on a blocking thread of its own — several captures can be waiting at once.
#[tauri::command]
pub async fn find_new_screenshot(since_ms: u64) -> Result<Option<String>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let dir = screenshot_dir().ok_or_else(|| "no_dir".to_string())?;
        let found = wait_for_shot(|| pick_new_screenshot(&dir, since_ms, next_shot_chord(since_ms)))?;
        Ok(found.map(|p| p.to_string_lossy().into_owned()))
    })
    .await
    .map_err(|e| e.to_string())?
}

/// The screenshot chord after the one at `since_ms`, if there has been one (asked at every look: it can
/// come while a capture is waiting). Windows only keeps its last Win+PrtScn, whose file is there at once.
#[cfg(target_os = "macos")]
fn next_shot_chord(since_ms: u64) -> Option<u64> {
    crate::double_tap::next_shot_chord(since_ms)
}
#[cfg(not(target_os = "macos"))]
fn next_shot_chord(_since_ms: u64) -> Option<u64> {
    None
}

/// Look, and look again, until there is a file or the minute is up.
fn wait_for_shot(
    look: impl Fn() -> Result<Option<std::path::PathBuf>, String>,
) -> Result<Option<std::path::PathBuf>, String> {
    let deadline = wait_deadline(std::time::Instant::now());
    loop {
        if let Some(p) = look()? {
            return Ok(Some(p));
        }
        if std::time::Instant::now() >= deadline {
            return Ok(None);
        }
        std::thread::sleep(std::time::Duration::from_millis(150));
    }
}

/// The longest a capture waits on one screenshot — Markup open on it, or the pointer resting on its
/// thumbnail. Past it the card says the picture did not come, and the gate stays open for the file once it
/// lands (double_tap.rs), so a second double-tap takes it.
const SHOT_PENDING_MAX_MS: u64 = 60_000;

fn wait_deadline(start: std::time::Instant) -> std::time::Instant {
    start + std::time::Duration::from_millis(SHOT_PENDING_MAX_MS)
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AddReport {
    pub added: Vec<ImageMeta>,
    /// One code per file that did not go in (same codes as `prepare`, plus `unreadable`).
    pub errors: Vec<String>,
}

/// Store image files into a block, in the order given (drag from Finder; a screenshot file).
#[tauri::command(async)]
pub fn add_block_images_from_paths(
    app: tauri::AppHandle,
    block_id: String,
    paths: Vec<String>,
) -> Result<AddReport, String> {
    let conn = open_library(&app)?;
    let mut report = AddReport { added: Vec::new(), errors: Vec::new() };
    for p in paths {
        let prepared = std::fs::read(&p)
            .map_err(|e| {
                if e.kind() == std::io::ErrorKind::PermissionDenied { "denied".to_string() } else { "unreadable".to_string() }
            })
            .and_then(prepare);
        match prepared.and_then(|img| insert_images(&conn, &block_id, &[img], now_ms())) {
            Ok(mut metas) => report.added.append(&mut metas),
            Err(code) => report.errors.push(code),
        }
    }
    Ok(report)
}

/// The clipboard's picture as PNG bytes, if it holds one.
fn clipboard_png(app: &tauri::AppHandle) -> Option<Vec<u8>> {
    use tauri_plugin_clipboard_manager::ClipboardExt;
    let img = {
        let _one_at_a_time = pasteboard();
        app.clipboard().read_image().ok()?
    };
    let rgba = image::RgbaImage::from_raw(img.width(), img.height(), img.rgba().to_vec())?;
    let mut png = Vec::new();
    image::DynamicImage::ImageRgba8(rgba)
        .write_to(&mut Cursor::new(&mut png), ImageFormat::Png)
        .ok()?;
    Some(png)
}

/// Does the clipboard hold a picture? `[width, height]` when it does — asked before a block is
/// made for it, so a capture that finds nothing leaves no empty block (and no spent #n) behind.
#[tauri::command(async)]
pub fn clipboard_image_size(app: tauri::AppHandle) -> Option<[u32; 2]> {
    use tauri_plugin_clipboard_manager::ClipboardExt;
    let _one_at_a_time = pasteboard();
    let img = app.clipboard().read_image().ok()?;
    (img.width() > 0 && img.height() > 0).then(|| [img.width(), img.height()])
}

/// Store the clipboard's picture into a block (双击 ⌥ with an image copied, or ⌃⌘⇧4).
#[tauri::command(async)]
pub fn add_block_image_from_clipboard(app: tauri::AppHandle, block_id: String) -> Result<ImageMeta, String> {
    let png = clipboard_png(&app).ok_or_else(|| "no_image".to_string())?;
    let prepared = prepare(png)?;
    let conn = open_library(&app)?;
    let mut metas = insert_images(&conn, &block_id, &[prepared], now_ms())?;
    Ok(metas.remove(0))
}

#[cfg(test)]
mod tests {
    /// P13 (DISCOVERED-20261106-7): on Windows this connection pointed at the wrong folder, and
    /// `Connection::open` quietly made an empty `spool.db` there — every image, folder link and
    /// file follow then failed with "no such table". It may never create a library, and an empty
    /// one is not a library.
    #[test]
    fn the_rust_side_never_creates_or_accepts_an_empty_library() {
        let dir = std::env::temp_dir().join(format!("spool-open-library-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let db = dir.join("spool.db");

        assert!(open_library_at(&dir).is_err());
        assert!(!db.exists(), "opening created a library");

        std::fs::write(&db, b"").unwrap();
        let err = open_library_at(&dir).err().expect("an empty file was accepted");
        assert!(err.contains("not a Spool library"), "{err}");
        assert_eq!(std::fs::metadata(&db).unwrap().len(), 0);

        std::fs::remove_file(&db).unwrap();
        Connection::open(&db)
            .unwrap()
            .execute_batch("PRAGMA user_version = 38; CREATE TABLE blocks (id TEXT PRIMARY KEY);")
            .unwrap();
        open_library_at(&dir).expect("a real library opens");

        std::fs::remove_dir_all(&dir).unwrap();
    }

    // P14 hotfix (2026-11-06 crash). Touches the real system clipboard, read-only — so it is not in the
    // default run (CI machines may have no clipboard). `cargo test clipboard_reads_survive -- --ignored`.
    // Without PASTEBOARD the same shape aborted 2 runs in 3 (scratch check, 6 threads × 400 reads).
    #[test]
    #[ignore]
    fn clipboard_reads_survive_many_threads_at_once() {
        let threads: Vec<_> = (0..6)
            .map(|t| {
                std::thread::spawn(move || {
                    for _ in 0..300 {
                        match t % 3 {
                            0 => drop(clipboard_text_html()),
                            1 => drop(clipboard_image_files()),
                            _ => drop(clipboard_fingerprint()),
                        }
                    }
                })
            })
            .collect();
        for h in threads {
            h.join().unwrap();
        }
    }

    use super::*;

    fn encode(img: &image::DynamicImage, fmt: ImageFormat) -> Vec<u8> {
        let mut out = Vec::new();
        img.write_to(&mut Cursor::new(&mut out), fmt).unwrap();
        out
    }

    fn rgba(w: u32, h: u32) -> image::DynamicImage {
        image::DynamicImage::ImageRgba8(image::RgbaImage::from_fn(w, h, |x, y| {
            image::Rgba([(x % 256) as u8, (y % 256) as u8, 7, if x < 2 { 0 } else { 255 }])
        }))
    }

    fn rgb(w: u32, h: u32) -> image::DynamicImage {
        image::DynamicImage::ImageRgb8(image::RgbImage::from_fn(w, h, |x, y| {
            image::Rgb([(x % 256) as u8, (y % 256) as u8, 99])
        }))
    }

    #[test]
    fn prepare_keeps_the_four_web_formats_and_turns_tiff_into_png() {
        for (fmt, name) in [(ImageFormat::Png, "png"), (ImageFormat::Jpeg, "jpeg"), (ImageFormat::Gif, "gif")] {
            let src = if fmt == ImageFormat::Jpeg { rgb(40, 30) } else { rgba(40, 30) };
            let bytes = encode(&src, fmt);
            let p = prepare(bytes.clone()).unwrap();
            assert_eq!((p.format, p.width, p.height), (name, 40, 30));
            assert_eq!(p.bytes, bytes, "{name}: the original is stored untouched");
        }
        // WebP: the crate only encodes lossless; that is a valid WebP all the same.
        let webp = encode(&rgba(12, 9), ImageFormat::WebP);
        assert_eq!(prepare(webp).unwrap().format, "webp");
        let tiff = encode(&rgb(20, 10), ImageFormat::Tiff);
        let p = prepare(tiff).unwrap();
        assert_eq!((p.format, p.width, p.height), ("png", 20, 10));
        assert_eq!(&p.bytes[..8], b"\x89PNG\r\n\x1a\n");
    }

    #[test]
    fn prepare_refuses_what_is_not_an_image_and_what_is_too_big() {
        assert_eq!(prepare(b"%PDF-1.7 not an image".to_vec()).unwrap_err(), "unsupported");
        assert_eq!(prepare(b"\x89PNG\r\n\x1a\ntruncated".to_vec()).unwrap_err(), "unsupported");
        let big = vec![0u8; MAX_IMAGE_BYTES + 1];
        assert_eq!(prepare(big).unwrap_err(), format!("too_large:{}", MAX_IMAGE_BYTES + 1));
    }

    #[test]
    fn images_append_in_order_and_come_back_byte_for_byte() {
        let conn = Connection::open_in_memory().unwrap();
        conn.execute_batch(include_str!("../../src/lib/db/schema.sql")).unwrap();
        conn.execute_batch(
            "INSERT INTO workspaces (id, title, sort_order, created_at, updated_at) VALUES ('w', 'W', 0, 1, 1);
             INSERT INTO threads (id, workspace_id, title, created_at, updated_at) VALUES ('t', 'w', 'T', 1, 1);
             INSERT INTO blocks (id, thread_id, content, created_at) VALUES ('b', 't', 'x', 1);",
        )
        .unwrap();
        let a = prepare(encode(&rgba(30, 20), ImageFormat::Png)).unwrap();
        let b = prepare(encode(&rgb(10, 10), ImageFormat::Jpeg)).unwrap();
        let (a_bytes, b_bytes) = (a.bytes.clone(), b.bytes.clone());
        let first = insert_images(&conn, "b", &[a], 5).unwrap();
        let second = insert_images(&conn, "b", &[b], 6).unwrap();
        assert_eq!(first[0].position, 0);
        assert_eq!(second[0].position, 1);
        assert_eq!(read_image(&conn, &first[0].id).unwrap(), ("png".to_string(), a_bytes.clone()));
        assert_eq!(read_image(&conn, &second[0].id).unwrap().1, b_bytes);
        let stored: (String, i64) = conn
            .query_row("SELECT typeof(bytes), size_bytes FROM block_images WHERE id = ?1", [&first[0].id], |r| {
                Ok((r.get(0)?, r.get(1)?))
            })
            .unwrap();
        assert_eq!(stored, ("blob".to_string(), a_bytes.len() as i64));
        assert_eq!(insert_images(&conn, "gone", &[], 1).unwrap_err(), "no_block");
    }

    // P7-7: 「刚截的那张」 = newest marked screenshot written since the chord.
    #[cfg(target_os = "macos")]
    #[test]
    fn the_new_screenshot_is_the_newest_marked_one_since_the_chord() {
        use std::os::unix::ffi::OsStrExt;
        let dir = std::env::temp_dir().join(format!("spool-shots-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let mark = |p: &std::path::Path| {
            let path = std::ffi::CString::new(p.as_os_str().as_bytes()).unwrap();
            let v = b"bplist00\x09\x08\x00\x00\x00\x00\x00\x00\x01\x01\x00\x00\x00\x00\x00\x00\x00\x01\x00\x00\x00\x00\x00\x00\x00\x00\x00\x00\x00\x00\x00\x00\x00\x09";
            let rc = unsafe {
                libc::setxattr(path.as_ptr(), c"com.apple.metadata:kMDItemIsScreenCapture".as_ptr(), v.as_ptr().cast(), v.len(), 0, 0)
            };
            assert_eq!(rc, 0);
        };
        let png = encode(&rgba(4, 4), ImageFormat::Png);
        let write = |name: &str| {
            let p = dir.join(name);
            std::fs::write(&p, &png).unwrap();
            p
        };
        let since = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_millis() as u64;
        assert_eq!(pick_new_screenshot(&dir, since, None).unwrap(), None, "empty folder");
        write("Screenshot not marked.png"); // a png that is not a screenshot
        let txt = write("notes.txt");
        mark(&txt); // marked, but not an image
        assert_eq!(pick_new_screenshot(&dir, since, None).unwrap(), None);
        let first = write("截屏 1.png");
        mark(&first);
        std::thread::sleep(std::time::Duration::from_millis(20));
        let second = write("Screenshot 2.png");
        mark(&second);
        assert_eq!(pick_new_screenshot(&dir, since, None).unwrap(), Some(second.clone()), "newest wins");
        // Written long before the chord: not this screenshot.
        assert_eq!(pick_new_screenshot(&dir, since + 60_000, None).unwrap(), None);
        assert!(pick_new_screenshot(&dir.join("missing"), since, None).is_err());
        let _ = std::fs::remove_dir_all(&dir);
    }

    // P7-8: a copy on disk to point at, written once, under the block's own order.
    #[test]
    fn cached_copies_are_written_once_and_named_by_id() {
        let conn = Connection::open_in_memory().unwrap();
        conn.execute_batch(include_str!("../../src/lib/db/schema.sql")).unwrap();
        conn.execute_batch(
            "INSERT INTO workspaces (id, title, sort_order, created_at, updated_at) VALUES ('w', 'W', 0, 1, 1);
             INSERT INTO threads (id, workspace_id, title, created_at, updated_at) VALUES ('t', 'w', 'T', 1, 1);
             INSERT INTO blocks (id, thread_id, content, created_at) VALUES ('b', 't', 'x', 1);",
        )
        .unwrap();
        let png = prepare(encode(&rgba(30, 20), ImageFormat::Png)).unwrap();
        let jpg = prepare(encode(&rgb(10, 10), ImageFormat::Jpeg)).unwrap();
        let png_bytes = png.bytes.clone();
        let metas = insert_images(&conn, "b", &[png, jpg], 1).unwrap();
        let dir = std::env::temp_dir().join(format!("spool-image-cache-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);

        let got = cached_images_of(&conn, &dir, &["b"]).unwrap();
        assert_eq!(got.iter().map(|c| c.id.clone()).collect::<Vec<_>>(), vec![metas[0].id.clone(), metas[1].id.clone()]);
        assert!(got[0].path.ends_with(&format!("{}.png", metas[0].id)));
        assert!(got[1].path.ends_with(&format!("{}.jpg", metas[1].id)));
        assert!(!got[0].path.contains('\\'), "a pack line's path is written with `/` (P9X): {}", got[0].path);
        assert_eq!(std::fs::read(&got[0].path).unwrap(), png_bytes);
        assert_eq!((got[0].width, got[0].height), (30, 20));
        // Written once: a second call does not rewrite it.
        std::fs::write(&got[0].path, b"left alone").unwrap();
        cached_images_of(&conn, &dir, &["b"]).unwrap();
        assert_eq!(std::fs::read(&got[0].path).unwrap(), b"left alone");
        assert!(cached_images_of(&conn, &dir, &[]).unwrap().is_empty());
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn a_preview_is_small_and_a_small_image_is_handed_over_as_it_is() {
        let small = encode(&rgba(50, 40), ImageFormat::Png);
        assert_eq!(preview_data_url("png", &small).unwrap(), full_data_url("png", &small));

        let big = encode(&rgb(3000, 1500), ImageFormat::Png);
        let url = preview_data_url("png", &big).unwrap();
        assert!(url.starts_with("data:image/jpeg;base64,"), "no transparency ⇒ JPEG");
        let raw = base64::engine::general_purpose::STANDARD
            .decode(url.trim_start_matches("data:image/jpeg;base64,"))
            .unwrap();
        let img = image::load_from_memory(&raw).unwrap();
        assert_eq!(img.dimensions(), (PREVIEW_EDGE_PX, PREVIEW_EDGE_PX / 2));

        let clear = encode(&rgba(2000, 1000), ImageFormat::Png);
        assert!(preview_data_url("png", &clear).unwrap().starts_with("data:image/png;base64,"));
        assert!(full_data_url("gif", b"GIF89a").starts_with("data:image/gif;base64,"));
    }

    // P9H-7 ② (DISCOVERED-20261008-3): an iPhone photo (HEIC) goes in — turned into JPEG by the
    // system's own sips. The HEIC here is made by sips too, from a picture this test draws.
    #[cfg(target_os = "macos")]
    #[test]
    fn a_heic_photo_goes_in_as_a_jpeg() {
        let dir = std::env::temp_dir().join(format!("spool-heic-test-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let png = dir.join("in.png");
        let heic = dir.join("photo.heic");
        std::fs::write(&png, encode(&rgb(64, 48), ImageFormat::Png)).unwrap();
        let made = std::process::Command::new("/usr/bin/sips")
            .args(["-s", "format", "heic"])
            .arg(&png)
            .arg("--out")
            .arg(&heic)
            .output()
            .unwrap();
        assert!(made.status.success(), "{made:?}");
        let bytes = std::fs::read(&heic).unwrap();
        assert!(is_heic(&bytes), "{:?}", &bytes[..12]);

        let p = prepare(bytes).unwrap();
        assert_eq!((p.format, p.width, p.height), ("jpeg", 64, 48));
        assert!(p.bytes.starts_with(&[0xFF, 0xD8]), "JPEG bytes");
        // Something that says HEIC and is not: refused as before, and no temp file left behind.
        let mut fake = b"\0\0\0\x18ftypheic".to_vec();
        fake.extend_from_slice(b"not really");
        assert_eq!(prepare(fake).unwrap_err(), "unsupported");
        let left = std::fs::read_dir(std::env::temp_dir())
            .unwrap()
            .flatten()
            .filter(|e| e.file_name().to_string_lossy().starts_with(&format!("spool-heic-{}-", std::process::id())))
            .count();
        assert_eq!(left, 0, "temporary files are removed");
        assert!(!is_heic(&encode(&rgb(4, 4), ImageFormat::Png)));
        let _ = std::fs::remove_dir_all(&dir);
    }

    // P9H-7 ③ (Ocean 10-16 第 152 条): on Windows every picture in the Screenshots folder counts
    // (`is_shot` = always); the newest one written since the chord is the one. Run here with that
    // rule — the Windows build only swaps in the folder and the rule.
    #[test]
    fn the_newest_picture_since_the_chord_is_the_screenshot() {
        let dir = std::env::temp_dir().join(format!("spool-shot-pick-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let at = |name: &str, ms: u64| {
            let p = dir.join(name);
            std::fs::write(&p, b"x").unwrap();
            let t = std::time::UNIX_EPOCH + std::time::Duration::from_millis(ms);
            std::fs::File::options().write(true).open(&p).unwrap().set_modified(t).unwrap();
        };
        let chord = 1_800_000_000_000_u64;
        at("Screenshot (1).png", chord - 60_000); // an older one
        at("Screenshot (2).png", chord + 400);
        at("Screenshot (3).png", chord + 900); // the newest
        at("notes.txt", chord + 5_000); // not a picture
        let every = |_: &std::path::Path| true;
        let (when, path) = newest_shot_in(&dir, chord, None, every).unwrap().unwrap();
        assert_eq!((when, path.file_name().unwrap().to_string_lossy().into_owned()), (chord + 900, "Screenshot (3).png".into()));
        // Nothing since: none — never the older one.
        assert_eq!(newest_shot_in(&dir, chord + 10_000, None, every).unwrap(), None);
        // A folder that cannot be read is an error, not "nothing".
        assert!(newest_shot_in(&dir.join("gone"), chord, None, every).is_err());
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn a_win_print_screen_counts_for_ten_seconds_across_the_clock_wrapping() {
        assert!(win_shot_still_fresh(1_000, 1_000, 10_000));
        assert!(win_shot_still_fresh(1_000, 11_000, 10_000), "the edge is in");
        assert!(!win_shot_still_fresh(1_000, 11_001, 10_000));
        assert!(!win_shot_still_fresh(5_000, 1_000, 10_000), "not one from the future");
        // GetMessageTime wraps at i32: a shot just before the wrap, a double-tap just after.
        assert!(win_shot_still_fresh(i32::MAX - 2_000, i32::MIN + 3_000, 10_000));
    }

    // P32 任务 10: two screenshots a few seconds apart. The first one's file lands after the second one's
    // chord (its thumbnail held it back), so WHEN it landed says nothing about whose it is — the time in its
    // name does. Before this the second capture took the first picture.
    #[test]
    fn each_of_two_screenshots_in_a_row_is_found_by_its_own_chord() {
        let dir = std::env::temp_dir().join(format!("spool-shot-two-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let put = |name: &str, ms: u64| {
            let p = dir.join(name);
            std::fs::write(&p, b"x").unwrap();
            let t = std::time::UNIX_EPOCH + std::time::Duration::from_millis(ms);
            std::fs::File::options().write(true).open(&p).unwrap().set_modified(t).unwrap();
        };
        let every = |_: &std::path::Path| true;
        let name = |found: Result<Option<(u64, std::path::PathBuf)>, String>| {
            found.unwrap().map(|(_, p)| p.file_name().unwrap().to_string_lossy().into_owned())
        };
        // 1 800 000 000 s is a whole hour in every zone on a whole-hour offset: :00:00 on the clock.
        let hour = 1_800_000_000_000_u64;
        let (first, second) = (hour + 60_500, hour + 66_200); // chords at :01:00.5 and :01:06.2
        put("截屏2027-01-15 下午10.01.02.png", hour + 67_400); // the first, taken at :01:02, landed 1.2 s after the second chord
        assert_eq!(name(newest_shot_in(&dir, first, Some(second), every)).as_deref(), Some("截屏2027-01-15 下午10.01.02.png"));
        assert_eq!(name(newest_shot_in(&dir, second, None, every)), None, "not the second one's");
        put("Screenshot 2027-01-15 at 10.01.08\u{202F}PM.png", hour + 73_900);
        assert_eq!(
            name(newest_shot_in(&dir, second, None, every)).as_deref(),
            Some("Screenshot 2027-01-15 at 10.01.08\u{202F}PM.png")
        );
        // …and the newer picture is not the first capture's, however late that one still looks.
        assert_eq!(name(newest_shot_in(&dir, first, Some(second), every)).as_deref(), Some("截屏2027-01-15 下午10.01.02.png"));
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn when_a_screenshot_was_taken_is_read_from_its_name() {
        let landed = 1_800_000_000_000_u64 + 65_400; // :01:05.4
        assert_eq!(taken_ms("Screenshot 2027-01-15 at 22.01.00.png", landed), Some(landed - 5_400));
        assert_eq!(taken_ms("截屏2027-01-15 下午10.00.58 (2).png", landed), Some(landed - 7_400), "the second display's");
        // Zones off the whole hour (India, Nepal): the name reads :31 / :46 where the clock here reads :01.
        assert_eq!(taken_ms("Screenshot 2027-01-15 at 13.31.00.png", landed), Some(landed - 5_400));
        assert_eq!(taken_ms("Screenshot 2027-01-15 at 13.46.00.png", landed), Some(landed - 5_400));
        // Taken before the hour, landed after it.
        assert_eq!(taken_ms("Screenshot 2027-01-15 at 21.59.58.png", 1_800_000_000_000 + 3_000), Some(1_800_000_000_000 - 2_000));
        // No time in it (Windows; a Mac told to leave the date out).
        for name in ["Screenshot (3).png", "Screenshot.png", "Screenshot 2027-01-15 220100.png", "v1.2.3.png", "10.99.00.png"] {
            assert_eq!(taken_ms(name, landed), None, "{name}");
        }
    }

    // P32 任务 10: no signal says a picture is still in the thumbnail (it is on no disk), so a capture simply
    // looks until the file is there, a minute at most.
    #[test]
    fn the_wait_ends_as_soon_as_the_file_is_there() {
        use std::time::{Duration, Instant};
        let dir = std::env::temp_dir().join(format!("spool-shot-wait-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let since = now_ms() as u64;
        let file = dir.join("Screenshot (1).png");
        let late = file.clone();
        let writer = std::thread::spawn(move || {
            std::thread::sleep(Duration::from_millis(300));
            std::fs::write(&late, b"x").unwrap();
        });
        let start = Instant::now();
        let look = |dir: &std::path::Path| newest_shot_in(dir, since, None, |_| true).map(|s| s.map(|(_, p)| p));
        let found = wait_for_shot(|| look(&dir)).unwrap();
        assert_eq!(found, Some(file));
        assert!(start.elapsed() < Duration::from_secs(1), "{:?}", start.elapsed());
        writer.join().unwrap();
        // A folder that cannot be read ends it at once, with the reason.
        assert!(wait_for_shot(|| look(&dir.join("gone"))).is_err());
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn it_gives_up_at_sixty_seconds() {
        use std::time::{Duration, Instant};
        let start = Instant::now();
        assert_eq!(wait_deadline(start), start + Duration::from_secs(60));
    }
}
