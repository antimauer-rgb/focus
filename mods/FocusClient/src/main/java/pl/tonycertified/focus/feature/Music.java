package pl.tonycertified.focus.feature;

import com.google.gson.JsonObject;
import com.mojang.blaze3d.systems.RenderSystem;
import com.mojang.blaze3d.textures.FilterMode;
import net.minecraft.client.Minecraft;
import net.minecraft.client.renderer.texture.DynamicTexture;
import net.minecraft.resources.Identifier;
import org.lwjgl.system.MemoryUtil;
import pl.tonycertified.focus.Bridge;
import pl.tonycertified.focus.FocusClient;
import pl.tonycertified.focus.module.Modules;
import pl.tonycertified.focus.render.Draw;

import javax.imageio.ImageIO;
import java.awt.image.BufferedImage;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;

/**
 * In-game Spotify remote. Talks to the Focus launcher (which owns the Spotify session), so the game
 * and the launcher control one and the same playback — two songs can never play at once.
 */
public final class Music {
    private Music() {}

    public static final Identifier COVER = Draw.id("dynamic/music_cover");
    private static final HttpClient HTTP = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(4)).followRedirects(HttpClient.Redirect.NORMAL).build();

    // latest state (written by the poll callback, read on the render thread)
    public static volatile boolean loggedIn, active, playing, shuffle;
    public static volatile String title = "", artist = "", album = "", device = "", error = "";
    public static volatile long progress, duration, sampledAt;
    public static volatile int volume = 50;

    private static volatile String coverUrl = "";
    private static String loadedCover = "";
    private static volatile int[] pendingCover;
    private static volatile int pendingW, pendingH;
    private static DynamicTexture coverTex;
    public static boolean hasCover;

    private static long lastPoll;
    private static long pendingSeek = -1, pendingSeekAt;
    private static int pendingVolume = -1;
    private static long pendingVolumeAt;
    private static boolean inFlight;
    private static boolean wasIconified;
    /** True while the music screen is open — polls faster. */
    public static boolean screenOpen;

    public static long progressNow() {
        if (!playing) return progress;
        return Math.min(duration, progress + (System.currentTimeMillis() - sampledAt));
    }

    /** Called every client tick. */
    public static void tick(Minecraft mc) {
        if (!Bridge.available()) return;
        boolean wanted = Modules.MUSIC.enabled || screenOpen;
        long now = System.currentTimeMillis();
        long every = screenOpen ? 1500 : 3500;
        if (wanted && !inFlight && now - lastPoll > every) {
            lastPoll = now;
            poll();
        }

        // Window minimised while music plays → hand control back to the launcher, rewinding a bit.
        boolean iconified = mc.getWindow().isIconified();
        if (iconified && !wasIconified && playing && Modules.MUSIC_HANDOFF.on()) {
            Bridge.post("/v1/spotify/handoff", new JsonObject()).exceptionally(e -> null);
        }
        wasIconified = iconified;

        // debounced slider actions (dragging would otherwise spam the API)
        if (pendingSeek >= 0 && now - pendingSeekAt > 250) {
            JsonObject a = new JsonObject();
            a.addProperty("ms", pendingSeek);
            pendingSeek = -1;
            control("seek", a);
        }
        if (pendingVolume >= 0 && now - pendingVolumeAt > 250) {
            JsonObject a = new JsonObject();
            a.addProperty("volume", pendingVolume);
            pendingVolume = -1;
            control("volume", a);
        }

        uploadPendingCover(mc);
    }

    public static void poll() {
        inFlight = true;
        Bridge.get("/v1/spotify").whenComplete((o, err) -> {
            inFlight = false;
            if (err != null) {
                error = err.getCause() != null ? err.getCause().getMessage() : err.getMessage();
                return;
            }
            error = "";
            loggedIn = o.has("loggedIn") && o.get("loggedIn").getAsBoolean();
            active = o.has("active") && o.get("active").getAsBoolean();
            if (!active) {
                playing = false;
                return;
            }
            playing = bool(o, "playing");
            shuffle = bool(o, "shuffle");
            title = str(o, "title");
            artist = str(o, "artist");
            album = str(o, "album");
            device = str(o, "device");
            progress = num(o, "progress");
            duration = Math.max(1, num(o, "duration"));
            volume = (int) num(o, "volume");
            sampledAt = System.currentTimeMillis();
            String c = str(o, "cover");
            if (!c.isEmpty() && !c.equals(coverUrl)) {
                coverUrl = c;
                fetchCover(c);
            }
        });
    }

    private static boolean bool(JsonObject o, String k) { return o.has(k) && !o.get(k).isJsonNull() && o.get(k).getAsBoolean(); }
    private static String str(JsonObject o, String k) { return o.has(k) && !o.get(k).isJsonNull() ? o.get(k).getAsString() : ""; }
    private static long num(JsonObject o, String k) { return o.has(k) && !o.get(k).isJsonNull() ? o.get(k).getAsLong() : 0; }

    private static void fetchCover(String url) {
        if (!url.startsWith("https://")) return;
        HTTP.sendAsync(HttpRequest.newBuilder(URI.create(url)).timeout(Duration.ofSeconds(8)).GET().build(), HttpResponse.BodyHandlers.ofByteArray())
                .thenAccept(r -> {
                    try {
                        BufferedImage img = ImageIO.read(new java.io.ByteArrayInputStream(r.body()));
                        if (img == null) return;
                        int w = img.getWidth(), h = img.getHeight();
                        int[] argb = img.getRGB(0, 0, w, h, null, 0, w);
                        int[] abgr = new int[argb.length];
                        for (int i = 0; i < argb.length; i++) {
                            int c = argb[i];
                            abgr[i] = 0xFF000000 | (c & 0x0000FF00) | ((c >> 16) & 0xFF) | ((c & 0xFF) << 16);
                        }
                        pendingW = w;
                        pendingH = h;
                        pendingCover = abgr;
                    } catch (Exception e) {
                        FocusClient.LOG.debug("cover failed: {}", e.toString());
                    }
                });
    }

    private static void uploadPendingCover(Minecraft mc) {
        int[] px = pendingCover;
        if (px == null) return;
        pendingCover = null;
        int w = pendingW, h = pendingH;
        if (coverTex == null || coverTex.getPixels() == null || coverTex.getPixels().getWidth() != w || coverTex.getPixels().getHeight() != h) {
            if (coverTex != null) coverTex.close();
            coverTex = new DynamicTexture(() -> "focus music cover", w, h, true) {
                { this.sampler = RenderSystem.getSamplerCache().getClampToEdge(FilterMode.LINEAR); }
            };
            mc.getTextureManager().register(COVER, coverTex);
        }
        MemoryUtil.memIntBuffer(coverTex.getPixels().getPointer(), w * h).put(0, px);
        coverTex.upload();
        hasCover = true;
        loadedCover = coverUrl;
    }

    public static void control(String action) {
        control(action, new JsonObject());
    }

    public static void control(String action, JsonObject args) {
        // optimistic UI
        if (action.equals("toggle")) {
            progress = progressNow();
            sampledAt = System.currentTimeMillis();
            playing = !playing;
        }
        Bridge.post("/v1/spotify/" + action, args).whenComplete((o, err) -> {
            if (err != null) error = err.getCause() != null ? err.getCause().getMessage() : err.getMessage();
            lastPoll = System.currentTimeMillis() - 3000; // refresh soon
        });
    }

    public static void seek(long ms) {
        progress = ms;
        sampledAt = System.currentTimeMillis();
        pendingSeek = ms;
        pendingSeekAt = sampledAt;
    }

    public static void setVolume(int v) {
        volume = v;
        pendingVolume = v;
        pendingVolumeAt = System.currentTimeMillis();
    }

    public static String fmt(long ms) {
        long s = Math.max(0, ms / 1000);
        return (s / 60) + ":" + String.format("%02d", s % 60);
    }

    /** Synthetic equaliser value (0..1) for little bars — the game has no audio capture. */
    public static float bar(int i) {
        if (!playing) return 0.15f;
        double t = System.currentTimeMillis() / 1000.0;
        double v = 0.35 + 0.3 * Math.sin(t * (5.1 + i * 1.7) + i) * Math.sin(t * (2.3 + i * 0.9)) + 0.25 * Math.pow(Math.max(0, Math.sin(t * Math.PI * 2.1)), 6);
        return (float) Math.max(0.12, Math.min(1, v));
    }
}
