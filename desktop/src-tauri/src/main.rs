// GGIP 桌面外壳：启动内置 Python 后端（sidecar），等健康检查通过后让窗口打开 http://127.0.0.1:<端口>/。
//
// 后端由 PyInstaller 冻结，放在资源目录 ggip-backend/ 下；前端构建产物放在 frontend/ 下，由后端同源提供。
// 可写数据（缓存、密钥、下载的本地数据集）一律放在 %APPDATA%/GGIP，安装目录只读。
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::fs::{self, OpenOptions};
use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::Mutex;
use std::thread;
use std::time::{Duration, Instant};

use tauri::webview::{Color, NewWindowResponse, PageLoadEvent};
use tauri::{Manager, RunEvent, Url, WebviewUrl, WebviewWindowBuilder};
use tauri_plugin_opener::OpenerExt;

const STARTUP_TIMEOUT: Duration = Duration::from_secs(120);

struct Backend(Mutex<Option<Child>>);

fn data_dir() -> PathBuf {
    if let Ok(dir) = std::env::var("GGIP_DATA_DIR") {
        if !dir.trim().is_empty() {
            return PathBuf::from(dir);
        }
    }
    let base = std::env::var("APPDATA")
        .map(PathBuf::from)
        .unwrap_or_else(|_| std::env::temp_dir());
    base.join("GGIP")
}

/// 固定端口：页面的 localStorage（外观、图层选择、客户端 MapTiler/Mapillary 密钥等）按「地址 + 端口」隔离，
/// 端口每次随机就等于每次启动都是全新环境、设置全丢。只有固定端口被占用时才退回随机端口（那一次设置读不到）。
const PREFERRED_PORT: u16 = 47615;

fn free_port() -> u16 {
    if TcpListener::bind(("127.0.0.1", PREFERRED_PORT)).is_ok() {
        return PREFERRED_PORT;
    }
    TcpListener::bind(("127.0.0.1", 0))
        .and_then(|l| l.local_addr())
        .map(|a| a.port())
        .unwrap_or(8000)
}

fn spawn_backend(resources: &Path, data: &Path, port: u16) -> std::io::Result<Child> {
    let exe = resources.join("ggip-backend").join("ggip-backend.exe");
    let frontend = resources.join("frontend");
    let logs = data.join("logs");
    fs::create_dir_all(&logs)?;
    let log = OpenOptions::new()
        .create(true)
        .write(true)
        .truncate(true)
        .open(logs.join("backend.log"))?;

    let mut cmd = Command::new(&exe);
    cmd.arg("--port")
        .arg(port.to_string())
        .arg("--data-dir")
        .arg(data)
        .arg("--frontend-dist")
        .arg(&frontend)
        .arg("--parent-pid")
        .arg(std::process::id().to_string())
        .current_dir(exe.parent().unwrap_or(resources))
        .env("PYTHONUNBUFFERED", "1")
        .env("PYTHONIOENCODING", "utf-8")
        .stdin(Stdio::null())
        .stdout(Stdio::from(log.try_clone()?))
        .stderr(Stdio::from(log));
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    cmd.spawn()
}

/// 不引入 HTTP 客户端依赖：直接发一个最小的 HTTP/1.0 请求看健康接口是否返回 200。
fn backend_healthy(port: u16) -> bool {
    let Ok(mut s) = TcpStream::connect_timeout(&([127, 0, 0, 1], port).into(), Duration::from_millis(500)) else {
        return false;
    };
    let _ = s.set_read_timeout(Some(Duration::from_secs(2)));
    if s
        .write_all(b"GET /api/v1/health HTTP/1.0\r\nHost: 127.0.0.1\r\n\r\n")
        .is_err()
    {
        return false;
    }
    let mut buf = [0u8; 16];
    matches!(s.read(&mut buf), Ok(n) if n >= 12 && &buf[9..12] == b"200")
}

fn is_local(url: &Url, port: u16) -> bool {
    match url.scheme() {
        "http" | "https" => match url.host_str() {
            // Windows 上 Tauri 内置页面（启动页）的地址是 http://tauri.localhost/，不能当外链交给系统浏览器
            Some("tauri.localhost") => true,
            Some("127.0.0.1") | Some("localhost") => url.port() == Some(port),
            _ => false,
        },
        // 启动页（tauri://）、导出的 blob/data 页面、about:blank
        _ => true,
    }
}

fn show_error(window: &tauri::WebviewWindow, message: &str) {
    let msg = serde_json::to_string(message).unwrap_or_default();
    let _ = window.eval(&format!("window.__ggipFail && window.__ggipFail({msg})"));
}

fn kill_backend(app: &tauri::AppHandle) {
    if let Some(state) = app.try_state::<Backend>() {
        if let Some(mut child) = state.0.lock().unwrap().take() {
            let _ = child.kill();
            let _ = child.wait();
        }
    }
}

fn main() {
    let port = free_port();

    let app = tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.unminimize();
                let _ = w.show();
                let _ = w.set_focus();
            }
        }))
        .plugin(tauri_plugin_opener::init())
        .manage(Backend(Mutex::new(None)))
        .setup(move |app| {
            let handle = app.handle().clone();
            let nav_handle = handle.clone();
            let popup_handle = handle.clone();

            let window = WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
                .title("GGIP · Global Geospatial Intelligence Platform")
                .inner_size(1600.0, 960.0)
                .min_inner_size(1100.0, 700.0)
                // 先隐藏、底色设成启动页的 #0a0a0a：否则 WebView2 在启动页画出来之前是白底，
                // 而且窗口先按 1600×960 建好再最大化，会闪出一块白色矩形。启动页加载完再最大化显示。
                .visible(false)
                .background_color(Color(10, 10, 10, 255))
                .on_page_load(|w, payload| {
                    if matches!(payload.event(), PageLoadEvent::Finished) && !w.is_visible().unwrap_or(true) {
                        let _ = w.maximize();
                        let _ = w.show();
                        let _ = w.set_focus();
                    }
                })
                .on_navigation(move |url| {
                    if is_local(url, port) {
                        return true;
                    }
                    let _ = nav_handle.opener().open_url(url.as_str(), None::<&str>);
                    false
                })
                .on_new_window(move |url, _features| {
                    if !is_local(&url, port) || url.scheme().starts_with("http") {
                        let _ = popup_handle.opener().open_url(url.as_str(), None::<&str>);
                        return NewWindowResponse::Deny;
                    }
                    NewWindowResponse::Allow
                })
                .build()?;

            // 兜底：万一启动页加载完成事件没来，3 秒后也把窗口显示出来
            let fallback = window.clone();
            thread::spawn(move || {
                thread::sleep(Duration::from_secs(3));
                if !fallback.is_visible().unwrap_or(true) {
                    let _ = fallback.maximize();
                    let _ = fallback.show();
                }
            });

            let resources = app.path().resource_dir()?;
            let data = data_dir();
            match spawn_backend(&resources, &data, port) {
                Ok(child) => {
                    *handle.state::<Backend>().0.lock().unwrap() = Some(child);
                }
                Err(e) => {
                    show_error(&window, &format!("后端启动失败：{e}"));
                    return Ok(());
                }
            }

            thread::spawn(move || {
                let started = Instant::now();
                loop {
                    if backend_healthy(port) {
                        let url = Url::parse(&format!("http://127.0.0.1:{port}/")).unwrap();
                        let _ = window.navigate(url);
                        return;
                    }
                    // 后端进程已退出就不用再等
                    let exited = handle
                        .state::<Backend>()
                        .0
                        .lock()
                        .unwrap()
                        .as_mut()
                        .map(|c| matches!(c.try_wait(), Ok(Some(_))))
                        .unwrap_or(true);
                    if exited || started.elapsed() > STARTUP_TIMEOUT {
                        let log = data.join("logs").join("backend.log");
                        show_error(&window, &format!("后端没有正常启动，请查看日志：{}", log.display()));
                        return;
                    }
                    thread::sleep(Duration::from_millis(300));
                }
            });
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("failed to build GGIP desktop");

    app.run(|handle, event| {
        if let RunEvent::Exit = event {
            kill_backend(handle);
        }
    });
}
