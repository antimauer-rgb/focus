package pl.tonycertified.focus.gui;

import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.input.KeyEvent;
import net.minecraft.client.input.MouseButtonEvent;
import net.minecraft.network.chat.Component;
import org.lwjgl.glfw.GLFW;
import pl.tonycertified.focus.Bridge;
import pl.tonycertified.focus.feature.Music;
import pl.tonycertified.focus.render.Draw;
import pl.tonycertified.focus.util.Lang;

/** In-game Spotify player (controls the same playback as the Focus launcher). */
public class MusicScreen extends Screen {
    private static final int SPOTIFY = 0xFF1ED760;
    private final Screen parent;
    private final UI.Hits hits = new UI.Hits();
    private final long opened = System.currentTimeMillis();

    public MusicScreen(Screen parent) {
        super(Component.literal("Focus Music"));
        this.parent = parent;
    }

    private static String t(String pl, String en) { return Lang.t(pl, en); }

    @Override
    protected void init() {
        Music.screenOpen = true;
        Music.poll();
    }

    @Override
    public void removed() {
        Music.screenOpen = false;
    }

    @Override
    public void onClose() {
        minecraft.setScreen(parent);
    }

    @Override
    public boolean isPauseScreen() { return false; }

    @Override
    public void render(GuiGraphics g, int mx, int my, float pt) {
        UI.frame();
        hits.clear();
        super.render(g, mx, my, pt);
        float in = UI.easeOut((System.currentTimeMillis() - opened) / 350f);
        int pw = 340, ph = 176;
        int px = (width - pw) / 2, py = (height - ph) / 2 + Math.round((1 - in) * 16);
        int accent = UI.accent();

        Draw.glow(g, px - 20, py - 20, pw + 40, ph + 40, Draw.withAlpha(Music.playing ? SPOTIFY : accent, (int) (60 * in)));
        Draw.round(g, px, py, pw, ph, 10, Draw.alpha(0xF20B0816, in));
        Draw.outline(g, px, py, pw, ph, 10, Draw.alpha(0x30FFFFFF, in));

        // header
        Draw.icon(g, "music", px + 12, py + 10, 10, SPOTIFY);
        Draw.text(g, "Spotify", px + 26, py + 11, 0xFFFFFFFF);
        Draw.text(g, "· Focus", px + 26 + Draw.width("Spotify "), py + 11, Draw.DIM);
        int cxBtn = px + pw - 22;
        Draw.icon(g, "close", cxBtn, py + 9, 10, Draw.inside(mx, my, cxBtn - 3, py + 6, 16, 16) ? 0xFFFFFFFF : Draw.MUTED);
        hits.add(cxBtn - 3, py + 6, 16, 16, this::onClose);

        if (!Bridge.available()) {
            message(g, px, py, pw, ph, t("Uruchom grę z launchera Focus,", "Launch the game from the Focus launcher"), t("żeby sterować muzyką Spotify.", "to control your Spotify music."));
            return;
        }
        if (!Music.loggedIn) {
            message(g, px, py, pw, ph, t("Zaloguj się do Spotify w aplikacji Focus", "Log in to Spotify in the Focus app"), t("(zakładka Muzyka) i wróć tutaj.", "(Music tab) and come back here."));
            return;
        }
        if (!Music.active) {
            message(g, px, py, pw, ph, t("Nic teraz nie gra.", "Nothing is playing."), t("Puść coś w Focus albo w aplikacji Spotify.", "Play something in Focus or the Spotify app."));
            return;
        }

        // cover
        int cs = 112, cx = px + 14, cy = py + 32;
        if (Music.playing) Draw.glow(g, cx - 10, cy - 10, cs + 20, cs + 20, Draw.withAlpha(SPOTIFY, 50 + (int) (40 * Music.bar(0))));
        if (Music.hasCover) Draw.image(g, Music.COVER, cx, cy, cs, cs, 0xFFFFFFFF);
        else {
            Draw.round(g, cx, cy, cs, cs, 6, 0xFF1A1530);
            Draw.icon(g, "music", cx + cs / 2 - 16, cy + cs / 2 - 16, 32, Draw.DIM);
        }

        // texts
        int tx = cx + cs + 14, tw = px + pw - 14 - tx;
        Draw.scaledText(g, Draw.ellipsize(Music.title, (int) (tw / 1.35f)), tx, cy + 2, 1.35f, 0xFFFFFFFF, false);
        Draw.text(g, Draw.ellipsize(Music.artist, tw), tx, cy + 18, 0xFFCBD5E1);
        Draw.text(g, Draw.ellipsize(Music.album, tw), tx, cy + 30, Draw.DIM);

        // equaliser
        for (int i = 0; i < 14; i++) {
            int bh = Math.max(2, Math.round(Music.bar(i) * 18));
            g.fill(tx + i * 5, cy + 62 - bh, tx + i * 5 + 3, cy + 62, Draw.lerp(SPOTIFY, accent, i / 13f));
        }

        // progress
        int by = cy + 70;
        long p = Music.progressNow();
        double frac = Music.duration > 0 ? (double) p / Music.duration : 0;
        UI.slider(g, "music_seek", tx, by, tw, frac);
        hits.slider(tx, by - 2, tw, 14, f -> Music.seek((long) (f * Music.duration)));
        Draw.text(g, Music.fmt(p), tx, by + 13, Draw.DIM);
        String dur = Music.fmt(Music.duration);
        Draw.text(g, dur, tx + tw - Draw.width(dur), by + 13, Draw.DIM);

        // controls
        int ry = by + 26;
        int mid = tx + tw / 2;
        iconBtn(g, "shuffle", mid - 64, ry + 3, 14, mx, my, Music.shuffle ? SPOTIFY : 0xFFCBD5E1, () -> {
            com.google.gson.JsonObject a = new com.google.gson.JsonObject();
            a.addProperty("on", !Music.shuffle);
            Music.shuffle = !Music.shuffle;
            Music.control("shuffle", a);
        });
        iconBtn(g, "prev", mid - 38, ry + 2, 16, mx, my, 0xFFFFFFFF, () -> Music.control("previous"));
        // play / pause (big)
        boolean hov = Draw.inside(mx, my, mid - 11, ry - 2, 22, 22);
        float ht = UI.anim("music_play", hov, 18f);
        Draw.round(g, mid - 11, ry - 2, 22, 22, 11, Draw.lerp(0xFFFFFFFF, SPOTIFY, ht));
        Draw.icon(g, Music.playing ? "pause" : "play", mid - 6, ry + 3, 12, 0xFF000000);
        hits.add(mid - 11, ry - 2, 22, 22, () -> Music.control("toggle"));
        iconBtn(g, "next", mid + 22, ry + 2, 16, mx, my, 0xFFFFFFFF, () -> Music.control("next"));

        // volume
        int vx = px + 14, vy = py + ph - 18;
        Draw.text(g, t("Głośność", "Volume"), vx, vy + 1, Draw.DIM);
        int sx = vx + Draw.width(t("Głośność", "Volume")) + 8;
        UI.slider(g, "music_vol", sx, vy, 80, Music.volume / 100.0);
        hits.slider(sx, vy - 2, 80, 14, f -> Music.setVolume((int) Math.round(f * 100)));
        String dev = t("Gra na: ", "Playing on: ") + Music.device;
        Draw.text(g, Draw.ellipsize(dev, 150), px + pw - 14 - Math.min(150, Draw.width(dev)), vy + 1, Draw.DIM);

        if (!Music.error.isEmpty()) {
            String e = Draw.ellipsize(Music.error, pw - 20);
            Draw.centered(g, e, px + pw / 2, py + ph + 6, 0xFFFCA5A5);
        }
        Draw.centered(g, t("Spacja: pauza · ←/→: przewiń 10 s · skróty: Opcje → Sterowanie", "Space: pause · ←/→: seek 10 s · hotkeys: Options → Controls"), width / 2, py + ph + (Music.error.isEmpty() ? 6 : 18), 0x70FFFFFF);
    }

    private void message(GuiGraphics g, int px, int py, int pw, int ph, String a, String b) {
        Draw.icon(g, "music", px + pw / 2 - 14, py + 46, 28, Draw.DIM);
        Draw.centered(g, a, px + pw / 2, py + 88, 0xFFFFFFFF);
        Draw.centered(g, b, px + pw / 2, py + 100, Draw.MUTED);
    }

    private void iconBtn(GuiGraphics g, String icon, int x, int y, int size, int mx, int my, int color, Runnable r) {
        boolean h = Draw.inside(mx, my, x - 3, y - 3, size + 6, size + 6);
        float a = UI.anim("music_" + icon, h, 18f);
        if (a > 0.01f) Draw.round(g, x - 3, y - 3, size + 6, size + 6, (size + 6) / 2, Draw.withAlpha(0xFFFFFF, (int) (30 * a)));
        Draw.icon(g, icon, x, y, size, color);
        hits.add(x - 3, y - 3, size + 6, size + 6, r);
    }

    @Override
    public boolean mouseClicked(MouseButtonEvent e, boolean dbl) {
        if (hits.click(e.x(), e.y(), e.button())) return true;
        return super.mouseClicked(e, dbl);
    }

    @Override
    public boolean mouseDragged(MouseButtonEvent e, double dx, double dy) {
        if (hits.drag(e.x())) return true;
        return super.mouseDragged(e, dx, dy);
    }

    @Override
    public boolean mouseReleased(MouseButtonEvent e) {
        hits.release();
        return super.mouseReleased(e);
    }

    @Override
    public boolean keyPressed(KeyEvent e) {
        switch (e.key()) {
            case GLFW.GLFW_KEY_SPACE -> { Music.control("toggle"); return true; }
            case GLFW.GLFW_KEY_RIGHT -> { Music.seek(Math.min(Music.duration, Music.progressNow() + 10_000)); return true; }
            case GLFW.GLFW_KEY_LEFT -> { Music.seek(Math.max(0, Music.progressNow() - 10_000)); return true; }
            default -> { return super.keyPressed(e); }
        }
    }
}
