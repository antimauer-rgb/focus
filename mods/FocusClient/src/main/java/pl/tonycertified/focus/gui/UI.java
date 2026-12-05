package pl.tonycertified.focus.gui;

import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphics;
import pl.tonycertified.focus.module.Modules;
import pl.tonycertified.focus.render.Draw;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.function.DoubleConsumer;

/** Tiny immediate-mode toolkit shared by the Focus screens. */
public final class UI {
    private UI() {}

    private static final Map<Object, Float> ANIM = new HashMap<>();
    private static long lastFrame = System.nanoTime();
    private static float dt = 0.016f;

    public static void frame() {
        long now = System.nanoTime();
        dt = Math.min(0.1f, (now - lastFrame) / 1e9f);
        lastFrame = now;
    }

    public static float dt() { return dt; }

    /** Animated 0..1 value bound to a key; eases towards on/off. */
    public static float anim(Object key, boolean on, float speed) {
        float cur = ANIM.getOrDefault(key, on ? 1f : 0f);
        if (!Modules.UI_ANIM.on()) cur = on ? 1f : 0f;
        else cur += ((on ? 1f : 0f) - cur) * Math.min(1f, dt * speed);
        if (Math.abs(cur - (on ? 1f : 0f)) < 0.002f) cur = on ? 1f : 0f;
        ANIM.put(key, cur);
        return cur;
    }

    public static float anim(Object key, boolean on) { return anim(key, on, 14f); }

    public static int accent() { return Modules.UI_ACCENT.argb(); }

    public static float easeOut(float t) {
        t = Math.max(0, Math.min(1, t));
        return 1 - (1 - t) * (1 - t) * (1 - t);
    }

    // ---------- hit regions rebuilt every frame ----------
    public record Hit(int x, int y, int w, int h, Runnable click, DoubleConsumer drag, Runnable right) {}

    public static final class Hits {
        private final List<Hit> list = new ArrayList<>();
        public Hit dragging;
        public void clear() { list.clear(); }
        public void add(int x, int y, int w, int h, Runnable click) { list.add(new Hit(x, y, w, h, click, null, null)); }
        public void add(int x, int y, int w, int h, Runnable click, Runnable right) { list.add(new Hit(x, y, w, h, click, null, right)); }
        public void slider(int x, int y, int w, int h, DoubleConsumer drag) { list.add(new Hit(x, y, w, h, null, drag, null)); }

        public boolean click(double mx, double my, int button) {
            for (int i = list.size() - 1; i >= 0; i--) {
                Hit h = list.get(i);
                if (!Draw.inside(mx, my, h.x, h.y, h.w, h.h)) continue;
                if (button == 1) {
                    if (h.right != null) { h.right.run(); UI.click(); return true; }
                    continue;
                }
                if (button != 0) continue;
                if (h.drag != null) {
                    dragging = h;
                    h.drag.accept((mx - h.x) / Math.max(1, h.w));
                    return true;
                }
                if (h.click != null) { UI.click(); h.click.run(); return true; }
            }
            return false;
        }

        public boolean drag(double mx) {
            if (dragging == null) return false;
            dragging.drag.accept(Math.max(0, Math.min(1, (mx - dragging.x) / Math.max(1, dragging.w))));
            return true;
        }

        public void release() { dragging = null; }
    }

    public static void click() {
        Minecraft.getInstance().getSoundManager().play(net.minecraft.client.resources.sounds.SimpleSoundInstance.forUI(net.minecraft.sounds.SoundEvents.UI_BUTTON_CLICK.value(), 1.4f, 0.35f));
    }

    // ---------- widgets ----------
    public static void toggle(GuiGraphics g, Object key, int x, int y, boolean on) {
        float t = anim(key, on, 16f);
        int bg = Draw.lerp(0xFF2A2440, accent(), t);
        Draw.round(g, x, y, 24, 12, 6, bg);
        int kx = x + 2 + Math.round(12 * t);
        Draw.round(g, kx, y + 2, 8, 8, 3, 0xFFFFFFFF);
    }

    public static void slider(GuiGraphics g, Object key, int x, int y, int w, double frac) {
        Draw.round(g, x, y + 3, w, 4, 3, 0xFF2A2440);
        int fw = (int) Math.round(w * Math.max(0, Math.min(1, frac)));
        if (fw > 0) Draw.round(g, x, y + 3, Math.max(4, fw), 4, 3, accent());
        Draw.round(g, x + fw - 4, y, 8, 10, 3, 0xFFFFFFFF);
    }

    public static boolean button(GuiGraphics g, Object key, int x, int y, int w, int h, String label, String icon, int mx, int my, boolean primary) {
        boolean hover = Draw.inside(mx, my, x, y, w, h);
        float t = anim(key, hover, 18f);
        int base = primary ? accent() : 0xFF221C38;
        int hov = primary ? Draw.lerp(accent(), 0xFFFFFFFF, 0.18f) : 0xFF2E2650;
        Draw.round(g, x, y, w, h, 4, Draw.lerp(base, hov, t));
        if (!primary) Draw.outline(g, x, y, w, h, 4, Draw.withAlpha(accent(), (int) (40 + 120 * t)));
        int tw = Draw.width(label) + (icon != null ? 14 : 0);
        int tx = x + (w - tw) / 2;
        if (icon != null) {
            Draw.icon(g, icon, tx, y + (h - 10) / 2, 10, 0xFFFFFFFF);
            tx += 14;
        }
        Draw.text(g, label, tx, y + (h - 8) / 2, 0xFFFFFFFF);
        return hover;
    }

    /** Word-wraps into at most maxLines lines. */
    public static List<String> wrap(String s, int maxW, int maxLines) {
        List<String> out = new ArrayList<>();
        StringBuilder line = new StringBuilder();
        for (String word : s.split(" ")) {
            String test = line.isEmpty() ? word : line + " " + word;
            if (Draw.width(test) > maxW && !line.isEmpty()) {
                out.add(line.toString());
                line = new StringBuilder(word);
                if (out.size() == maxLines) break;
            } else line = new StringBuilder(test);
        }
        if (out.size() < maxLines && !line.isEmpty()) out.add(line.toString());
        if (out.size() == maxLines) {
            String last = out.get(maxLines - 1);
            out.set(maxLines - 1, Draw.ellipsize(last, maxW));
        }
        return out;
    }

    public static final int[] PALETTE = {
            0xFFFFFFFF, 0xFFA855F7, 0xFF818CF8, 0xFF38BDF8, 0xFF22D3EE, 0xFF34D399,
            0xFFA3E635, 0xFFFACC15, 0xFFFB923C, 0xFFF43F5E, 0xFFE879F9, 0xFF94A3B8, 0xFF000000
    };

    /** Single-line editable text field. */
    public static final class TextBox {
        public String text;
        public boolean focused;
        public final int max;
        public TextBox(String text, int max) { this.text = text == null ? "" : text; this.max = max; }

        public void render(GuiGraphics g, int x, int y, int w, int h, String placeholder) {
            Draw.round(g, x, y, w, h, 4, 0xFF15112A);
            Draw.outline(g, x, y, w, h, 4, focused ? accent() : 0x30FFFFFF);
            String shown = text.isEmpty() && !focused ? placeholder : text;
            int col = text.isEmpty() && !focused ? Draw.DIM : Draw.TEXT;
            String vis = shown;
            while (Draw.width(vis) > w - 12 && vis.length() > 1) vis = vis.substring(1);
            Draw.text(g, vis, x + 6, y + (h - 8) / 2, col);
            if (focused && (System.currentTimeMillis() / 500) % 2 == 0) {
                int cx = x + 6 + Draw.width(text.isEmpty() ? "" : vis);
                g.fill(cx, y + 4, cx + 1, y + h - 4, 0xFFFFFFFF);
            }
        }

        public boolean key(int key, int modifiers) {
            if (!focused) return false;
            if (key == 259 && !text.isEmpty()) { // backspace
                text = (modifiers & 2) != 0 ? "" : text.substring(0, text.length() - 1);
                return true;
            }
            if (key == 86 && (modifiers & 2) != 0) { // ctrl+v
                String clip = Minecraft.getInstance().keyboardHandler.getClipboard();
                if (clip != null) type(clip.replace("\n", "").replace("\r", ""));
                return true;
            }
            if (key == 257 || key == 335 || key == 256) { focused = false; return key != 256; }
            return true;
        }

        public boolean type(String s) {
            if (!focused) return false;
            for (char c : s.toCharArray()) {
                if (c >= 32 && c != 127 && text.length() < max) text += c;
            }
            return true;
        }
    }
}
