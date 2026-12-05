fn main() {
    // Custom plugins are embedded with include_bytes!; make sure the path exists even when the
    // jar wasn't built (plugins/build_plugins.py) so the app still compiles (plugin shows as unbuilt).
    let jar = std::path::Path::new("resources/plugins/BezrobocieZima.jar");
    if !jar.exists() {
        let _ = std::fs::create_dir_all("resources/plugins");
        let _ = std::fs::write(jar, b"");
    }
    let client_mod = std::path::Path::new("resources/mods/focus-client.jar");
    if !client_mod.exists() {
        let _ = std::fs::create_dir_all("resources/mods");
        let _ = std::fs::write(client_mod, b"");
    }
    println!("cargo:rerun-if-changed=resources/plugins");
    println!("cargo:rerun-if-changed=resources/mods");
    println!("cargo:rerun-if-changed=../plugins");
    tauri_build::build()
}
