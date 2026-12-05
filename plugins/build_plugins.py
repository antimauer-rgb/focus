"""Builds Focus' custom Minecraft plugins without Gradle/Maven.

Resolves a small compile classpath (Purpur/Paper API 1.21.11 + Adventure), compiles with
`javac --release 21` and packs the jar into src-tauri/resources/plugins/, where the Focus
app embeds it. Usage:  python plugins/build_plugins.py   (needs JDK 21+ on PATH)
"""
import os, re, shutil, subprocess, sys, urllib.request, zipfile

ROOT = os.path.dirname(os.path.abspath(__file__))
DEPS = os.path.join(ROOT, ".deps")
OUT = os.path.join(ROOT, "..", "src-tauri", "resources", "plugins")
PAPER = "https://repo.papermc.io/repository/maven-public"
PURPUR = "https://repo.purpurmc.org/snapshots"
CENTRAL = "https://repo.maven.apache.org/maven2"

# (repo, group, artifact, version) — compile-only, never shaded into the plugin jar.
CLASSPATH = [
    (PURPUR, "org.purpurmc.purpur", "purpur-api", "1.21.11-R0.1-SNAPSHOT"),
    (PAPER, "io.papermc.paper", "paper-api", "1.21.11-R0.1-SNAPSHOT"),
    (CENTRAL, "net.kyori", "adventure-api", "4.26.1"),
    (CENTRAL, "net.kyori", "adventure-key", "4.26.1"),
    (CENTRAL, "net.kyori", "adventure-text-serializer-plain", "4.26.1"),
    (CENTRAL, "net.kyori", "adventure-text-serializer-legacy", "4.26.1"),
    (CENTRAL, "net.kyori", "adventure-text-minimessage", "4.26.1"),
    (CENTRAL, "net.kyori", "examination-api", "1.3.0"),
    (CENTRAL, "net.kyori", "examination-string", "1.3.0"),
    (CENTRAL, "net.kyori", "option", "1.1.0"),
    (CENTRAL, "org.jetbrains", "annotations", "26.0.2-1"),
    (CENTRAL, "org.jspecify", "jspecify", "1.0.0"),
    (CENTRAL, "com.google.guava", "guava", "33.3.1-jre"),
    (CENTRAL, "org.joml", "joml", "1.10.8"),
    (PAPER, "net.md-5", "bungeecord-chat", "1.21-R0.2-deprecated+build.21"),
]

CODEMC = "https://repo.codemc.io/repository/maven-releases"
PAPI = "https://repo.extendedclip.com/releases"

# Extra compile-only jars per plugin (provided at runtime by the server, other plugins or plugin.yml "libraries").
EXTRA = {
    "BezrobocieCore": [
        (CODEMC, "com.github.retrooper", "packetevents-api", "2.14.0"),
        (CODEMC, "com.github.retrooper", "packetevents-spigot", "2.14.0"),
        (CENTRAL, "net.luckperms", "api", "5.5"),
        (PAPI, "me.clip", "placeholderapi", "2.12.3"),
        (CENTRAL, "com.zaxxer", "HikariCP", "6.3.0"),
        (CENTRAL, "org.mindrot", "jbcrypt", "0.4"),
        (CENTRAL, "com.google.code.gson", "gson", "2.11.0"),
        (CENTRAL, "io.netty", "netty-transport", "4.1.118.Final"),
        (CENTRAL, "io.netty", "netty-common", "4.1.118.Final"),
        (CENTRAL, "io.netty", "netty-buffer", "4.1.118.Final"),
    ],
}

PLUGINS = ["BezrobocieZima", "BezrobocieCore"]


def fetch(url):
    req = urllib.request.Request(url, headers={"User-Agent": "focus-plugin-build"})
    with urllib.request.urlopen(req, timeout=60) as r:
        return r.read()


def resolve(repo, group, artifact, version):
    os.makedirs(DEPS, exist_ok=True)
    dest = os.path.join(DEPS, f"{artifact}-{version}.jar")
    if os.path.exists(dest):
        return dest
    base = f"{repo}/{group.replace('.', '/')}/{artifact}/{version}"
    file_version = version
    if version.endswith("-SNAPSHOT"):
        meta = fetch(f"{base}/maven-metadata.xml").decode()
        m = re.search(r"<extension>jar</extension>\s*<value>([^<]+)</value>", meta) or re.search(r"<value>([^<]+)</value>", meta)
        file_version = m.group(1)
    print(f"  + {artifact}-{file_version}.jar")
    data = fetch(f"{base}/{artifact}-{file_version}.jar")
    with open(dest, "wb") as f:
        f.write(data)
    return dest


def build(name, cp):
    src = os.path.join(ROOT, name, "src", "main")
    classes = os.path.join(ROOT, name, "build", "classes")
    shutil.rmtree(classes, ignore_errors=True)
    os.makedirs(classes)
    sources = [os.path.join(d, f) for d, _, fs in os.walk(os.path.join(src, "java")) for f in fs if f.endswith(".java")]
    cmd = ["javac", "--release", "21", "-encoding", "UTF-8", "-Xlint:-options", "-nowarn", "-cp", os.pathsep.join(cp), "-d", classes] + sources
    print(f">> javac {name} ({len(sources)} files)")
    if subprocess.run(cmd).returncode != 0:
        sys.exit(f"javac failed for {name}")
    os.makedirs(OUT, exist_ok=True)
    jar = os.path.join(OUT, f"{name}.jar")
    with zipfile.ZipFile(jar, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("META-INF/MANIFEST.MF", "Manifest-Version: 1.0\r\nCreated-By: Focus\r\n\r\n")
        for base in (classes, os.path.join(src, "resources")):
            for d, _, fs in os.walk(base):
                for f in fs:
                    p = os.path.join(d, f)
                    z.write(p, os.path.relpath(p, base).replace(os.sep, "/"))
    print(f"OK {os.path.relpath(jar, os.path.join(ROOT, '..'))} ({os.path.getsize(jar) // 1024} KB)")


if __name__ == "__main__":
    print("Resolving compile classpath...")
    cp = [resolve(*d) for d in CLASSPATH]
    only = sys.argv[1:]
    for p in PLUGINS:
        if only and p not in only:
            continue
        build(p, cp + [resolve(*d) for d in EXTRA.get(p, [])])
