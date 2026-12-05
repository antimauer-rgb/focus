package pl.tonycertified.focus.render;

import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.Font;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.client.renderer.RenderPipelines;
import net.minecraft.resources.Identifier;

import java.util.HashMap;
import java.util.Map;

/** GUI drawing helpers: anti-aliased rounded panels (nine-slice sprites), icons, colors. */
public final class Draw {
    private Draw() {}

    public static final int ACCENT = 0xFFA855F7;
    public static final int ACCENT2 = 0xFF38BDF8;
    public static final int PINK = 0xFFE879F9;
    public static final int BG = 0xF00D0A1A;
    public static final int PANEL = 0xE6120E22;
    public static final int CARD = 0xFF1A1530;
    public static final int CARD_HOVER = 0xFF241D40;
    public static final int TEXT = 0xFFF1F5F9;
    public static final int MUTED = 0xFF94A3B8;
    public static final int DIM = 0xFF64748B;
    public static final int GREEN = 0xFF34D399;
    public static final int RED = 0xFFF43F5E;

    private static final Map<String, Identifier> ICONS = new HashMap<>();
    private static final Identifier R3 = id("round3"), R6 = id("round6"), R10 = id("round10");
    private static final Identifier R3L = id("round3_line"), R6L = id("round6_line"), R10L = id("round10_line");
    private static final Identifier CIRCLE = id("circle"), GLOW = id("glow"), SHADOW = id("shadow");

    public static Identifier id(String path) {
        return Identifier.fromNamespaceAndPath("focus", path);
    }

    public static Font font() {
        return Minecraft.getInstance().font;
    }

    private static Identifier roundId(int r, boolean line) {
        if (r <= 4) return line ? R3L : R3;
        if (r <= 7) return line ? R6L : R6;
        return line ? R10L : R10;
    }

    /** Filled rounded rectangle. Radius snaps to 3 / 6 / 10. */
    public static void round(GuiGraphics g, int x, int y, int w, int h, int r, int color) {
        if (w <= 0 || h <= 0) return;
        int need = r <= 4 ? 8 : r <= 7 ? 14 : 22;
        if (w < need || h < need) {
            g.fill(x, y, x + w, y + h, color);
            return;
        }
        g.blitSprite(RenderPipelines.GUI_TEXTURED, roundId(r, false), x, y, w, h, color);
    }

    public static void outline(GuiGraphics g, int x, int y, int w, int h, int r, int color) {
        int need = r <= 4 ? 8 : r <= 7 ? 14 : 22;
        if (w < need || h < need) {
            g.renderOutline(x, y, w, h, color);
            return;
        }
        g.blitSprite(RenderPipelines.GUI_TEXTURED, roundId(r, true), x, y, w, h, color);
    }

    public static void circle(GuiGraphics g, int cx, int cy, int radius, int color) {
        g.blitSprite(RenderPipelines.GUI_TEXTURED, CIRCLE, cx - radius, cy - radius, radius * 2, radius * 2, color);
    }

    public static void glow(GuiGraphics g, int x, int y, int w, int h, int color) {
        g.blitSprite(RenderPipelines.GUI_TEXTURED, GLOW, x, y, w, h, color);
    }

    public static void shadow(GuiGraphics g, int x, int y, int w, int h, int alpha) {
        g.blitSprite(RenderPipelines.GUI_TEXTURED, SHADOW, x - 12, y - 10, w + 24, h + 26, (alpha << 24) | 0x000000);
    }

    public static void icon(GuiGraphics g, String name, int x, int y, int size, int color) {
        Identifier tex = ICONS.computeIfAbsent(name, n -> id("textures/icon/" + n + ".png"));
        g.blit(RenderPipelines.GUI_TEXTURED, tex, x, y, 0f, 0f, size, size, size, size, color);
    }

    public static void image(GuiGraphics g, Identifier tex, int x, int y, int w, int h, int color) {
        g.blit(RenderPipelines.GUI_TEXTURED, tex, x, y, 0f, 0f, w, h, w, h, color);
    }

    public static void text(GuiGraphics g, String s, int x, int y, int color) {
        g.drawString(font(), s, x, y, color, false);
    }

    public static void textShadow(GuiGraphics g, String s, int x, int y, int color) {
        g.drawString(font(), s, x, y, color, true);
    }

    public static void centered(GuiGraphics g, String s, int cx, int y, int color) {
        g.drawString(font(), s, cx - font().width(s) / 2, y, color, false);
    }

    public static int width(String s) {
        return font().width(s);
    }

    /** Draws text scaled around its top-left corner. */
    public static void scaledText(GuiGraphics g, String s, float x, float y, float scale, int color, boolean shadow) {
        g.pose().pushMatrix();
        g.pose().translate(x, y);
        g.pose().scale(scale, scale);
        g.drawString(font(), s, 0, 0, color, shadow);
        g.pose().popMatrix();
    }

    public static String ellipsize(String s, int maxW) {
        if (width(s) <= maxW) return s;
        String e = "…";
        while (!s.isEmpty() && width(s + e) > maxW) s = s.substring(0, s.length() - 1);
        return s + e;
    }

    // ---- colors ----

    public static int alpha(int color, float a) {
        int base = (color >>> 24) & 0xFF;
        int na = Math.max(0, Math.min(255, Math.round(base * a)));
        return (na << 24) | (color & 0xFFFFFF);
    }

    public static int withAlpha(int color, int a) {
        return (Math.max(0, Math.min(255, a)) << 24) | (color & 0xFFFFFF);
    }

    public static int lerp(int a, int b, float t) {
        t = Math.max(0, Math.min(1, t));
        int aa = (a >>> 24) & 0xFF, ar = (a >> 16) & 0xFF, ag = (a >> 8) & 0xFF, ab = a & 0xFF;
        int ba = (b >>> 24) & 0xFF, br = (b >> 16) & 0xFF, bg = (b >> 8) & 0xFF, bb = b & 0xFF;
        return ((int) (aa + (ba - aa) * t) << 24) | ((int) (ar + (br - ar) * t) << 16) | ((int) (ag + (bg - ag) * t) << 8) | (int) (ab + (bb - ab) * t);
    }

    /** Animated rainbow color. */
    public static int chroma(float offset) {
        float hue = ((System.currentTimeMillis() % 4000L) / 4000f + offset) % 1f;
        return 0xFF000000 | net.minecraft.util.Mth.hsvToRgb(hue, 0.6f, 1f);
    }

    /** Smoothly approaches target (frame-rate independent enough for UI). */
    public static float approach(float cur, float target, float speed) {
        return cur + (target - cur) * Math.min(1f, speed);
    }

    public static boolean inside(double mx, double my, int x, int y, int w, int h) {
        return mx >= x && my >= y && mx < x + w && my < y + h;
    }
}
