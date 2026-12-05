package pl.tonycertified.focus.feature;

import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphics;
import pl.tonycertified.focus.module.Modules;

public final class Crosshair {
    private Crosshair() {}

    /** gap, length, thickness, dot, top line, circle */
    private static int[] preset(int i) {
        return switch (i) {
            case 0 -> new int[]{2, 4, 1, 1, 1, 0};   // Focus
            case 1 -> new int[]{3, 5, 1, 0, 1, 0};   // Classic CS
            case 2 -> new int[]{0, 0, 2, 1, 0, 0};   // Dot
            case 3 -> new int[]{3, 4, 1, 1, 1, 0};   // Cross + dot
            case 4 -> new int[]{2, 5, 1, 0, 0, 0};   // T-shape
            case 5 -> new int[]{0, 0, 1, 1, 0, 1};   // Circle
            case 6 -> new int[]{1, 2, 1, 0, 1, 0};   // Tiny
            default -> new int[]{Modules.CH_GAP.i(), Modules.CH_SIZE.i(), Modules.CH_THICK.i(), Modules.CH_DOT.on() ? 1 : 0, 1, 0};
        };
    }

    private static void rect(GuiGraphics g, int x, int y, int w, int h, int color, boolean outline) {
        if (w <= 0 || h <= 0) return;
        if (outline) g.fill(x - 1, y - 1, x + w + 1, y + h + 1, 0xC0000000);
        g.fill(x, y, x + w, y + h, color);
    }

    public static void render(GuiGraphics g) {
        render(g, g.guiWidth() / 2, g.guiHeight() / 2, Modules.CH_PRESET.index());
    }

    public static void render(GuiGraphics g, int cx, int cy, int presetIndex) {
        Minecraft mc = Minecraft.getInstance();
        int[] p = preset(presetIndex);
        int gap = p[0], len = p[1], th = p[2];
        boolean dot = p[3] == 1, top = p[4] == 1, circle = p[5] == 1;
        if (presetIndex == 7) { /* custom uses settings */ }
        else if (presetIndex != 2 && presetIndex != 5) {
            // presets still honour the thickness/size sliders as a scale hint
        }
        int color = Modules.CH_COLOR.argb();
        if (Modules.CH_DYNAMIC.on() && mc.crosshairPickEntity != null) color = Modules.CH_TARGET.argb();
        boolean ol = Modules.CH_OUTLINE.on();
        int half = th / 2;
        if (len > 0) {
            rect(g, cx - gap - len, cy - half, len, th, color, ol);           // left
            rect(g, cx + gap + (th % 2 == 0 ? 0 : 1), cy - half, len, th, color, ol); // right
            if (top) rect(g, cx - half, cy - gap - len, th, len, color, ol);   // top
            rect(g, cx - half, cy + gap + (th % 2 == 0 ? 0 : 1), th, len, color, ol); // bottom
        }
        if (circle) {
            int r = 5;
            for (int a = 0; a < 32; a++) {
                double ang = a * Math.PI * 2 / 32;
                int x = cx + (int) Math.round(Math.cos(ang) * r), y = cy + (int) Math.round(Math.sin(ang) * r);
                if (ol) g.fill(x - 1, y - 1, x + 2, y + 2, 0x60000000);
            }
            for (int a = 0; a < 32; a++) {
                double ang = a * Math.PI * 2 / 32;
                int x = cx + (int) Math.round(Math.cos(ang) * r), y = cy + (int) Math.round(Math.sin(ang) * r);
                g.fill(x, y, x + 1, y + 1, color);
            }
        }
        if (dot) {
            int d = Math.max(1, presetIndex == 2 ? 2 : th);
            rect(g, cx - d / 2, cy - d / 2, d, d, color, ol);
        }
    }
}
