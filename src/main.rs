//! VectorDraw Studio — Thin CorelDRAW-style outer application shell.
//!
//! Contains ZERO geometry, boolean, color, effect, or PDF export logic:
//! every single operation delegates directly to `vectorfilm_plugin_editor::EditorSession`.

use serde_json::{json, Value};
use std::io::{BufRead, BufReader, Read, Write};
use std::net::{TcpListener, TcpStream};
use std::sync::{Arc, Mutex};
use vectorfilm_plugin_editor::EditorSession;

const UI_HTML: &str = include_str!("../ui/index.html");
const UI_CSS: &str = include_str!("../ui/style.css");
const UI_JS: &str = include_str!("../ui/app.js");

fn write_http(stream: &mut TcpStream, status: &str, content_type: &str, body: &[u8]) {
    let header = format!(
        "HTTP/1.1 {status}\r\nContent-Type: {content_type}\r\nContent-Length: {}\r\nAccess-Control-Allow-Origin: *\r\nConnection: close\r\n\r\n",
        body.len()
    );
    let _ = stream.write_all(header.as_bytes());
    let _ = stream.write_all(body);
}

fn handle_client(mut stream: TcpStream, session: Arc<Mutex<EditorSession>>) {
    let mut reader = BufReader::new(match stream.try_clone() {
        Ok(s) => s,
        Err(_) => return,
    });

    let mut req_line = String::new();
    if reader.read_line(&mut req_line).unwrap_or(0) == 0 {
        return;
    }
    let parts: Vec<&str> = req_line.split_whitespace().collect();
    let method = parts.first().copied().unwrap_or("GET");
    let path = parts.get(1).copied().unwrap_or("/");

    let mut content_len: usize = 0;
    loop {
        let mut line = String::new();
        if reader.read_line(&mut line).unwrap_or(0) == 0 || line == "\r\n" || line == "\n" {
            break;
        }
        if let Some((k, v)) = line.split_once(':') {
            if k.eq_ignore_ascii_case("content-length") {
                content_len = v.trim().parse().unwrap_or(0);
            }
        }
    }

    if method == "POST" && path == "/api/rpc" {
        let mut body = vec![0u8; content_len.min(8 * 1024 * 1024)];
        let _ = reader.read_exact(&mut body);
        let resp = match serde_json::from_slice::<Value>(&body) {
            Ok(req) => {
                let rpc_method = req.get("method").and_then(|v| v.as_str()).unwrap_or("get_state");
                let params = req.get("params").cloned().unwrap_or_else(|| json!({}));
                match session.lock() {
                    Ok(mut guard) => match guard.dispatch(rpc_method, &params) {
                        Ok(result) => json!({ "ok": true, "result": result }),
                        Err(err) => json!({ "ok": false, "error": err }),
                    },
                    Err(_) => json!({ "ok": false, "error": "session lock poisoned" }),
                }
            }
            Err(e) => json!({ "ok": false, "error": format!("invalid json: {e}") }),
        };
        let bytes = serde_json::to_vec(&resp).unwrap_or_default();
        write_http(&mut stream, "200 OK", "application/json; charset=utf-8", &bytes);
        return;
    }

    match path {
        "/" | "/index.html" => write_http(&mut stream, "200 OK", "text/html; charset=utf-8", UI_HTML.as_bytes()),
        "/style.css" => write_http(&mut stream, "200 OK", "text/css; charset=utf-8", UI_CSS.as_bytes()),
        "/app.js" => write_http(&mut stream, "200 OK", "application/javascript; charset=utf-8", UI_JS.as_bytes()),
        _ => write_http(&mut stream, "404 Not Found", "text/plain", b"not found"),
    }
}

fn open_browser(url: &str) {
    #[cfg(target_os = "windows")]
    {
        let _ = std::process::Command::new("cmd")
            .args(["/C", "start", "", url])
            .spawn();
    }
    #[cfg(target_os = "macos")]
    {
        let _ = std::process::Command::new("open").arg(url).spawn();
    }
    #[cfg(all(unix, not(target_os = "macos")))]
    {
        let _ = std::process::Command::new("xdg-open").arg(url).spawn();
    }
}

fn main() {
    let args: Vec<String> = std::env::args().collect();
    let no_browser = args.iter().any(|a| a == "--no-browser");
    let preferred_port: u16 = args
        .iter()
        .skip(1)
        .find_map(|s| s.parse::<u16>().ok())
        .unwrap_or(7980);

    let listener = TcpListener::bind(format!("127.0.0.1:{preferred_port}"))
        .or_else(|_| TcpListener::bind("127.0.0.1:0"))
        .expect("failed to bind local port for VectorDraw Studio");
    let local_addr = listener.local_addr().expect("failed to inspect bound addr");
    let url = format!("http://{local_addr}");
    let session = Arc::new(Mutex::new(EditorSession::default()));

    println!("====================================================");
    println!("  VectorDraw Studio (Rust Desktop Edition v0.1.0)");
    println!("  Powered by VectorFilm Editor Framework");
    println!("  Studio URL: {url}");
    println!("  Press Ctrl+C to quit.");
    println!("====================================================");

    if !no_browser {
        open_browser(&url);
    }

    for incoming in listener.incoming().flatten() {
        let sess = Arc::clone(&session);
        std::thread::spawn(move || handle_client(incoming, sess));
    }
}
