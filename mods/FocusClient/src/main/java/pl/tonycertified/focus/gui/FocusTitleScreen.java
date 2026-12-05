package pl.tonycertified.focus.gui;

import com.mojang.blaze3d.platform.NativeImage;
import com.mojang.realmsclient.RealmsMainScreen;
import net.minecraft.SharedConstants;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.client.gui.screens.ConnectScreen;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.gui.screens.multiplayer.JoinMultiplayerScreen;
import net.minecraft.client.gui.screens.options.OptionsScreen;
import net.minecraft.client.gui.screens.worldselection.SelectWorldScreen;
import net.minecraft.client.input.MouseButtonEvent;
import net.minecraft.client.multiplayer.ServerData;
import net.minecraft.client.multiplayer.resolver.ServerAddress;
import net.minecraft.client.renderer.texture.DynamicTexture;
import net.minecraft.network.chat.Component;
import net.minecraft.resources.Identifier;
import pl.tonycertified.focus.FocusClient;
import pl.tonycertified.focus.module.Modules;
import pl.tonycertified.focus.render.Draw;
import pl.tonycertified.focus.util.Lang;

import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.LocalTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.List;
import java.util.Random;
import java.util.stream.Stream;

/** The Focus main menu: animated background, particles, logo and styled buttons. */
public class FocusTitleScreen extends Screen {
    private static final Identifier BG = Draw.id("textures/menu_bg.png");
    private static final Identifier LOGO = Draw.id("textures/logo_256.png");
    private static long firstShown = 0;

    // custom background frames (loaded once per game session)
    private static final List<Identifier> CUSTOM = new ArrayList<>();
    private static int customW = 1920, customH = 1080, customFps = 24;
    private static boolean customLoaded = false;

    private final UI.Hits hits = new UI.Hits();
    private final List<float[]> particles = new ArrayList<>();
    private final Random rnd = new Random();
    private final long opened = System.currentTimeMillis();
    private float mxSmooth = 0, mySmooth = 0;
    private boolean snapParallax = true;
    private long lastBgNanos = 0;
    private int partW = 0, partH = 0;

    private record Entry(String key, String icon, String label, Runnable action) {}

    public FocusTitleScreen() {
        super(Component.literal("Focus"));
        if (firstShown == 0) firstShown = System.currentTimeMillis();
    }

    private static String t(String pl, String en) { return Lang.t(pl, en); }

    @Override
    public boolean shouldCloseOnEsc() { return false; }

    @Override
    public boolean isPauseScreen() { return false; }

    @Override
    protected void init() {
        // a minimised window reports a ~0 size: don't rebuild anything for it
        if (width >= 16 && height >= 16 && (particles.isEmpty() || partW == 0)) {
            particles.clear();
            for (int i = 0; i < 70; i++) particles.add(newParticle(true));
            partW = width;
            partH = height;
        }
        snapParallax = true;
        if (Modules.MENU_BG.index() == 1 && !customLoaded) loadCustomBackground();
    }

    private float[] newParticle(boolean anywhere) {
        // x, y, speed, size, phase, drift
        return new float[]{rnd.nextFloat() * Math.max(1, width), anywhere ? rnd.nextFloat() * Math.max(1, height) : height + 4,
                6 + rnd.nextFloat() * 16, 1 + rnd.nextInt(2), rnd.nextFloat() * 6.28f, (rnd.nextFloat() - 0.5f) * 6};
    }

    /** Loads PNG frames from .minecraft/focus/backgrounds (one image, or many frames = animation). */
    private void loadCustomBackground() {
        customLoaded = true;
        Path dir = minecraft.gameDirectory.toPath().resolve("focus").resolve("backgrounds");
        try {
            Files.createDirectories(dir);
            Path fpsFile = dir.resolve("fps.txt");
            if (Files.exists(fpsFile)) customFps = Math.max(1, Math.min(60, Integer.parseInt(Files.readString(fpsFile).trim())));
            List<Path> frames;
            try (Stream<Path> s = Files.list(dir)) {
                frames = s.filter(p -> p.getFileName().toString().toLowerCase().endsWith(".png")).sorted().limit(600).toList();
            }
            int i = 0;
            for (Path p : frames) {
                try (InputStream in = Files.newInputStream(p)) {
                    NativeImage img = NativeImage.read(in);
                    customW = img.getWidth();
                    customH = img.getHeight();
                    Identifier id = Draw.id("dynamic/menu_bg_" + (i++));
                    minecraft.getTextureManager().register(id, new DynamicTexture(() -> "focus menu bg", img));
                    CUSTOM.add(id);
                }
            }
        } catch (Exception e) {
            FocusClient.LOG.warn("Custom menu background failed", e);
        }
    }

    private List<Entry> entries() {
        List<Entry> l = new ArrayList<>();
        l.add(new Entry("sp", "singleplayer", t("Jeden gracz", "Singleplayer"), () -> minecraft.setScreen(new SelectWorldScreen(this))));
        l.add(new Entry("mp", "multiplayer", t("Wielu graczy", "Multiplayer"), () -> minecraft.setScreen(new JoinMultiplayerScreen(this))));
        if (Modules.MENU_BTN_QUICK.on() && !Modules.MENU_QUICK_IP.get().isBlank()) {
            String ip = Modules.MENU_QUICK_IP.get().trim();
            l.add(new Entry("quick", "server", t("Dołącz: ", "Join: ") + ip, () -> {
                ServerData data = new ServerData(ip, ip, ServerData.Type.OTHER);
                ConnectScreen.startConnecting(this, minecraft, ServerAddress.parseString(ip), data, false, null);
            }));
        }
        if (Modules.MENU_BTN_REALMS.on()) l.add(new Entry("realms", "realms", "Realms", () -> minecraft.setScreen(new RealmsMainScreen(this))));
        if (Modules.MENU_BTN_MODS.on()) l.add(new Entry("mods", "mods", t("Mody Focus", "Focus Mods"), () -> minecraft.setScreen(new FocusMenuScreen(this))));
        if (Modules.MENU_BTN_ACCOUNTS.on()) l.add(new Entry("acc", "accounts", t("Konta i skin", "Accounts & skin"), () -> minecraft.setScreen(new AccountsScreen(this))));
        l.add(new Entry("opt", "options", t("Opcje", "Options"), () -> minecraft.setScreen(new OptionsScreen(this, minecraft.options))));
        l.add(new Entry("quit", "quit", t("Wyjdź z gry", "Quit game"), () -> minecraft.stop()));
        return l;
    }

    @Override
    public void renderBackground(GuiGraphics g, int mx, int my, float pt) {
        if (width < 16 || height < 16 || minecraft.getWindow().isMinimized() || minecraft.getWindow().isIconified()) {
            snapParallax = true; // nothing visible; restart cleanly when the window comes back
            lastBgNanos = 0;
            return;
        }
        long now = System.nanoTime();
        float dt = lastBgNanos == 0 ? 0f : (now - lastBgNanos) / 1e9f;
        lastBgNanos = now;
        if (dt > 0.25f) snapParallax = true; // returning after a pause / alt-tab: no fly-in
        rescaleParticles();
        float tx = Math.max(-width / 2f, Math.min(width / 2f, mx - width / 2f));
        float ty = Math.max(-height / 2f, Math.min(height / 2f, my - height / 2f));
        if (snapParallax) {
            mxSmooth = tx;
            mySmooth = ty;
            snapParallax = false;
        } else if (minecraft.isWindowActive()) {
            float k = Math.min(1f, dt * 4f);
            mxSmooth += (tx - mxSmooth) * k;
            mySmooth += (ty - mySmooth) * k;
        }
        boolean parallax = Modules.MENU_PARALLAX.on();
        int mode = Modules.MENU_BG.index();
        if (mode == 2) {
            renderPanorama(g, pt);
        } else {
            Identifier tex = BG;
            int tw = 1920, th = 1080;
            if (mode == 0 && VideoBackground.update(dt)) {
                tex = VideoBackground.ID;
                tw = VideoBackground.width();
                th = VideoBackground.height();
            } else if (mode == 1 && !CUSTOM.isEmpty()) {
                int frame = (int) ((System.currentTimeMillis() * customFps / 1000L) % CUSTOM.size());
                tex = CUSTOM.get(frame);
                tw = customW;
                th = customH;
            }
            float over = parallax ? 1.06f : 1f;
            float scale = Math.max(width * over / tw, height * over / th);
            int dw = Math.round(tw * scale), dh = Math.round(th * scale);
            // parallax shift is clamped to the overscan, so an edge can never slide into view
            int slackX = Math.max(0, (dw - width) / 2), slackY = Math.max(0, (dh - height) / 2);
            int ox = (width - dw) / 2 - (parallax ? Math.max(-slackX, Math.min(slackX, Math.round(mxSmooth * 0.025f))) : 0);
            int oy = (height - dh) / 2 - (parallax ? Math.max(-slackY, Math.min(slackY, Math.round(mySmooth * 0.025f))) : 0);
            g.blit(net.minecraft.client.renderer.RenderPipelines.GUI_TEXTURED, tex, ox, oy, 0f, 0f, dw, dh, tw, th, tw, th);
        }
        int accent = Modules.MENU_ACCENT.argb();
        if (Modules.MENU_LAYOUT.index() == 1) {
            // dark gradient on the left for the column layout
            int w = Math.min(width, 300);
            for (int i = 0; i < w; i += 4) g.fill(i, 0, i + 4, height, Draw.withAlpha(0x07050F, (int) (200 * (1 - i / (float) w))));
        }
        g.fillGradient(0, 0, width, height, 0x30000000, 0xC0050310);
        g.fillGradient(0, height - 80, width, height, 0x00000000, Draw.withAlpha(accent, 0x22));
    }

    /** Keeps particles spread over the screen after a resize instead of bunching at one edge. */
    private void rescaleParticles() {
        if (particles.isEmpty() || partW == 0) {
            particles.clear();
            for (int i = 0; i < 70; i++) particles.add(newParticle(true));
        } else if (partW != width || partH != height) {
            float sx = width / (float) partW, sy = height / (float) partH;
            for (float[] p : particles) { p[0] *= sx; p[1] *= sy; }
        }
        partW = width;
        partH = height;
    }

    private void renderParticles(GuiGraphics g) {
        if (!Modules.MENU_PARTICLES.on() || width < 16 || height < 16) return;
        float dt = UI.dt();
        int accent = Modules.MENU_ACCENT.argb();
        for (int i = 0; i < particles.size(); i++) {
            float[] p = particles.get(i);
            p[1] -= p[2] * dt;
            p[0] += Math.sin((System.currentTimeMillis() / 1000.0) + p[4]) * p[5] * dt;
            if (p[1] < -4) particles.set(i, p = newParticle(false));
            float tw = 0.45f + 0.55f * (float) Math.abs(Math.sin(System.currentTimeMillis() / 700.0 + p[4]));
            int col = Draw.withAlpha(i % 3 == 0 ? 0xFFFFFF : accent, (int) (170 * tw));
            int px = Math.round(p[0] - mxSmooth * 0.01f * p[3]), py = Math.round(p[1] - mySmooth * 0.01f * p[3]);
            g.fill(px, py, px + (int) p[3], py + (int) p[3], col);
        }
    }

    @Override
    public void render(GuiGraphics g, int mx, int my, float pt) {
        UI.frame();
        hits.clear();
        renderParticles(g);
        int accent = Modules.MENU_ACCENT.argb();
        float intro = UI.easeOut((System.currentTimeMillis() - opened) / 700f);
        boolean left = Modules.MENU_LAYOUT.index() == 1;
        List<Entry> list = entries();
        int bw = Modules.MENU_BTN_WIDTH.i(), bh = 22, gap = 5;
        int blockH = list.size() * (bh + gap) - gap;

        // ---------------- logo
        int logoSize = Math.min(64, height / 6);
        int titleScale = 3;
        String brand = "FOCUS";
        int brandW = Draw.width(brand) * titleScale;
        int totalTop = logoSize + 8 + 9 * titleScale + 14;
        int topY = Math.max(10, (height - (totalTop + 18 + blockH)) / 2) - Math.round((1 - intro) * 20);
        int cx = left ? 40 + bw / 2 : width / 2;
        float pulse = 0.5f + 0.5f * (float) Math.sin(System.currentTimeMillis() / 900.0);
        Draw.glow(g, cx - logoSize, topY - logoSize / 2, logoSize * 2, logoSize * 2, Draw.withAlpha(accent, (int) (70 + 50 * pulse)));
        Draw.image(g, LOGO, cx - logoSize / 2, topY, logoSize, logoSize, Draw.alpha(0xFFFFFFFF, intro));
        int ty = topY + logoSize + 8;
        Draw.scaledText(g, brand, cx - brandW / 2f + 1.5f, ty + 1.5f, titleScale, Draw.alpha(Draw.withAlpha(accent, 0xB0), intro), false);
        Draw.scaledText(g, brand, cx - brandW / 2f, ty, titleScale, Draw.alpha(0xFFFFFFFF, intro), false);
        String sub = "Minecraft " + SharedConstants.getCurrentVersion().name() + "  •  Focus Client";
        Draw.centered(g, sub, cx, ty + 9 * titleScale + 4, Draw.alpha(0xB0FFFFFF, intro));

        // ---------------- buttons
        int by = ty + 9 * titleScale + 22;
        int bx = cx - bw / 2;
        for (int i = 0; i < list.size(); i++) {
            Entry e = list.get(i);
            float d = UI.easeOut((System.currentTimeMillis() - opened - 80L * i) / 450f);
            int yy = by + i * (bh + gap) + Math.round((1 - d) * 14);
            menuButton(g, e, bx, yy, bw, bh, mx, my, d);
            hits.add(bx, yy, bw, bh, e.action);
        }

        // ---------------- corners
        String user = minecraft.getUser().getName();
        int uw = Draw.width(user) + 26;
        Draw.round(g, 8, 8, uw, 18, 9, 0x70000000);
        Draw.icon(g, "accounts", 13, 12, 10, accent);
        Draw.text(g, user, 27, 13, 0xFFFFFFFF);
        hits.add(8, 8, uw, 18, () -> minecraft.setScreen(new AccountsScreen(this)));

        if (Modules.MENU_CLOCK.on()) {
            String time = LocalTime.now().format(DateTimeFormatter.ofPattern("HH:mm"));
            Draw.scaledText(g, time, width - 10 - Draw.width(time) * 1.5f, 10, 1.5f, 0xE0FFFFFF, true);
        }
        // icon buttons: language + mod menu
        iconButton(g, "language", width - 30, height - 50, mx, my, () -> minecraft.setScreen(new net.minecraft.client.gui.screens.options.LanguageSelectScreen(this, minecraft.options, minecraft.getLanguageManager())));
        iconButton(g, "settings", width - 54, height - 50, mx, my, () -> minecraft.setScreen(new FocusMenuScreen(this).openModule(Modules.MENU)));

        Draw.text(g, "Focus Client " + SharedConstants.getCurrentVersion().name(), 6, height - 12, 0x90FFFFFF);
        String copy = "Copyright Mojang AB. Do not distribute!";
        Draw.text(g, copy, width - Draw.width(copy) - 6, height - 12, 0x90FFFFFF);

        // first-launch fade from black
        float fade = 1f - UI.easeOut((System.currentTimeMillis() - firstShown) / 1200f);
        if (fade > 0.01f) g.fill(0, 0, width, height, Draw.withAlpha(0x050310, (int) (255 * fade)));
        super.render(g, mx, my, pt);
    }

    private void iconButton(GuiGraphics g, String icon, int x, int y, int mx, int my, Runnable r) {
        boolean h = Draw.inside(mx, my, x, y, 20, 20);
        float a = UI.anim("tb_" + icon, h, 18f);
        Draw.round(g, x, y, 20, 20, 6, Draw.lerp(0x70000000, Draw.withAlpha(Modules.MENU_ACCENT.argb(), 0xC0), a));
        Draw.icon(g, icon, x + 5, y + 5, 10, 0xFFFFFFFF);
        hits.add(x, y, 20, 20, r);
    }

    private void menuButton(GuiGraphics g, Entry e, int x, int y, int w, int h, int mx, int my, float appear) {
        boolean hover = Draw.inside(mx, my, x, y, w, h);
        float t = UI.anim("menu_" + e.key, hover, 16f);
        int accent = Modules.MENU_ACCENT.argb();
        int style = Modules.MENU_STYLE.index();
        int textCol = 0xFFFFFFFF;
        switch (style) {
            case 0 -> { // glass
                Draw.round(g, x, y, w, h, 6, Draw.lerp(0x40101018, Draw.withAlpha(accent, 0x70), t));
                Draw.outline(g, x, y, w, h, 6, Draw.lerp(0x30FFFFFF, Draw.withAlpha(accent, 0xF0), t));
            }
            case 1 -> { // neon
                if (t > 0.01f) Draw.glow(g, x - 10, y - 8, w + 20, h + 16, Draw.withAlpha(accent, (int) (90 * t)));
                Draw.round(g, x, y, w, h, 6, 0xC00A0814);
                Draw.outline(g, x, y, w, h, 6, Draw.lerp(Draw.withAlpha(accent, 0x70), accent, t));
                textCol = Draw.lerp(0xFFE2E8F0, accent | 0xFF000000, t * 0.6f);
            }
            case 2 -> { // solid
                Draw.round(g, x, y, w, h, 6, Draw.lerp(Draw.withAlpha(accent, 0xD0), Draw.lerp(accent, 0xFFFFFFFF, 0.2f), t));
            }
            default -> { // minimal
                int lw = Math.round(w * 0.15f + w * 0.85f * t);
                g.fill(x + (w - lw) / 2, y + h - 2, x + (w + lw) / 2, y + h - 1, accent);
                textCol = Draw.lerp(0xC0FFFFFF, 0xFFFFFFFF, t);
            }
        }
        int offset = Math.round(t * 3);
        int labelW = Draw.width(e.label) + 16;
        int tx = x + (w - labelW) / 2 + offset;
        Draw.icon(g, e.icon, tx, y + (h - 10) / 2, 10, Draw.alpha(textCol, appear));
        Draw.text(g, e.label, tx + 16, y + (h - 8) / 2, Draw.alpha(textCol, appear));
    }

    @Override
    public boolean mouseClicked(MouseButtonEvent e, boolean dbl) {
        if (hits.click(e.x(), e.y(), e.button())) return true;
        return super.mouseClicked(e, dbl);
    }
}
