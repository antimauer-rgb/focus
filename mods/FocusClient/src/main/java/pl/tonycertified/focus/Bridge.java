package pl.tonycertified.focus;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import net.minecraft.client.Minecraft;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.concurrent.CompletableFuture;

/** Talks to the Focus launcher's local API (port/token passed as JVM properties). */
public final class Bridge {
    private Bridge() {}

    private static final String PORT = System.getProperty("focus.api.port", "");
    private static final String TOKEN = System.getProperty("focus.api.token", "");
    public static final String INSTANCE = System.getProperty("focus.instance", "");
    private static final HttpClient HTTP = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(2)).build();
    private static volatile boolean connected = false;
    private static volatile String launcherLang = "";

    public static boolean available() { return !PORT.isEmpty() && !TOKEN.isEmpty(); }
    public static boolean connected() { return connected; }
    public static String launcherLang() { return launcherLang; }

    private static HttpRequest.Builder req(String path) {
        return HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + PORT + path))
                .timeout(Duration.ofSeconds(path.equals("/v1/session") || path.equals("/v1/skin") ? 60 : 5))
                .header("X-Focus-Token", TOKEN)
                .header("Content-Type", "application/json");
    }

    public static CompletableFuture<JsonObject> get(String path) {
        if (!available()) return CompletableFuture.failedFuture(new IllegalStateException("launcher offline"));
        return HTTP.sendAsync(req(path).GET().build(), HttpResponse.BodyHandlers.ofString()).thenApply(Bridge::parse);
    }

    public static CompletableFuture<JsonObject> post(String path, JsonObject body) {
        if (!available()) return CompletableFuture.failedFuture(new IllegalStateException("launcher offline"));
        return HTTP.sendAsync(req(path).POST(HttpRequest.BodyPublishers.ofString(body.toString())).build(), HttpResponse.BodyHandlers.ofString()).thenApply(Bridge::parse);
    }

    private static JsonObject parse(HttpResponse<String> r) {
        JsonElement e;
        try { e = JsonParser.parseString(r.body()); } catch (Exception ex) { throw new RuntimeException("bad response"); }
        JsonObject o = e.isJsonObject() ? e.getAsJsonObject() : new JsonObject();
        if (r.statusCode() != 200) throw new RuntimeException(o.has("error") ? o.get("error").getAsString() : ("HTTP " + r.statusCode()));
        return o;
    }

    /** Starts the background poller that executes chat/commands sent from the launcher console. */
    public static void start() {
        if (!available()) return;
        Thread t = new Thread(() -> {
            try {
                JsonObject hello = get("/v1/hello").get();
                if (hello.has("lang")) launcherLang = hello.get("lang").getAsString();
            } catch (Exception ignored) {}
            while (true) {
                try {
                    JsonObject o = get("/v1/poll").get();
                    connected = true;
                    JsonArray send = o.has("send") ? o.getAsJsonArray("send") : new JsonArray();
                    for (JsonElement el : send) {
                        String text = el.getAsString();
                        Minecraft.getInstance().execute(() -> sendChat(text));
                    }
                    Thread.sleep(400);
                } catch (InterruptedException ie) {
                    return;
                } catch (Exception e) {
                    connected = false;
                    try { Thread.sleep(3000); } catch (InterruptedException ie) { return; }
                }
            }
        }, "Focus-Bridge");
        t.setDaemon(true);
        t.start();
    }

    public static void sendChat(String text) {
        Minecraft mc = Minecraft.getInstance();
        var conn = mc.getConnection();
        if (conn == null || mc.player == null) {
            FocusClient.LOG.info("[Focus] Not in a world, cannot send: {}", text);
            return;
        }
        String s = text.trim();
        if (s.isEmpty()) return;
        if (s.startsWith("/")) conn.sendCommand(s.substring(1));
        else conn.sendChat(s);
    }

    public static void ready() {
        if (available()) post("/v1/ready", new JsonObject()).exceptionally(e -> null);
    }
}
