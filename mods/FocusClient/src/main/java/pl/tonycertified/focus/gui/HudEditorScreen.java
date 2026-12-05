package pl.tonycertified.focus.gui;

import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.input.KeyEvent;
import net.minecraft.client.input.MouseButtonEvent;
import net.minecraft.network.chat.Component;
import pl.tonycertified.focus.Config;
import pl.tonycertified.focus.FocusClient;
import pl.tonycertified.focus.module.HudModule;
import pl.tonycertified.focus.module.Modules;
import pl.tonycertified.focus.render.Draw;
import pl.tonycertified.focus.util.Lang;

/** Drag & drop HUD layout editor with snapping guides. */
public class HudEditorScreen extends Screen {
    private static final int SNAP = 4;
    private final Screen parent;
    private final UI.Hits hits = new UI.Hits();
    private HudModule dragging;
    private double offX, offY;
    private Integer guideX, guideY;
    private boolean listOpen = false;

    public HudEditorScreen(Screen parent) {
        super(Component.literal("Focus HUD"));
        this.parent = parent;
    }

    private static String t(String pl, String en) { return Lang.t(pl, en); }

    @Override
    public boolean isPauseScreen() { return false; }

    @Override
    public void onClose() {
        Config.save();
        minecraft.setScreen(parent);
    }

    @Override
    public void renderBackground(GuiGraphics g, int mx, int my, float pt) {
        if (minecraft.level == null) super.renderBackground(g, mx, my, pt);
        g.fill(0, 0, width, height, 0x50000000);
        // subtle grid
        for (int x = 0; x < width; x += 20) g.fill(x, 0, x + 1, height, 0x08FFFFFF);
        for (int y = 0; y < height; y += 20) g.fill(0, y, width, y + 1, 0x08FFFFFF);
        g.fill(width / 2, 0, width / 2 + 1, height, 0x14FFFFFF);
        g.fill(0, height / 2, width, height / 2 + 1, 0x14FFFFFF);
    }

    private int[] rect(HudModule m) {
        int w = Math.round(m.w * m.scale), h = Math.round(m.h * m.scale);
        int x = Math.max(0, Math.min(width - w, m.px(width)));
        int y = Math.max(0, Math.min(height - h, m.py(height)));
        return new int[]{x, y, w, h};
    }

    private HudModule at(double mx, double my) {
        for (int i = Modules.HUD.size() - 1; i >= 0; i--) {
            HudModule m = Modules.HUD.get(i);
            if (!m.enabled) continue;
            int[] r = rect(m);
            if (Draw.inside(mx, my, r[0] - 2, r[1] - 2, r[2] + 4, r[3] + 4)) return m;
        }
        return null;
    }

    @Override
    public void render(GuiGraphics g, int mx, int my, float pt) {
        UI.frame();
        hits.clear();
        HudModule hover = dragging != null ? dragging : at(mx, my);
        for (HudModule m : Modules.HUD) {
            if (!m.enabled) continue;
            FocusClient.drawModule(g, m, true);
            int[] r = rect(m);
            float a = UI.anim("hud_ed_" + m.id, m == hover, 18f);
            Draw.outline(g, r[0] - 2, r[1] - 2, r[2] + 4, r[3] + 4, 3, Draw.lerp(0x30FFFFFF, UI.accent(), a));
            if (a > 0.05f) {
                String n = m.name() + "  " + String.format(java.util.Locale.ROOT, "%.1fx", m.scale);
                int tw = Draw.width(n) + 8;
                int ty = r[1] - 14 < 0 ? r[1] + r[3] + 3 : r[1] - 14;
                Draw.round(g, r[0] - 2, ty, tw, 11, 3, Draw.alpha(UI.accent(), a));
                Draw.text(g, n, r[0] + 2, ty + 2, Draw.alpha(0xFFFFFFFF, a));
            }
        }
        if (guideX != null) g.fill(guideX, 0, guideX + 1, height, Draw.withAlpha(UI.accent(), 0xC0));
        if (guideY != null) g.fill(0, guideY, width, guideY + 1, Draw.withAlpha(UI.accent(), 0xC0));

        // toolbar
        int bw = 74, gap = 6, total = bw * 3 + gap * 2;
        int bx = (width - total) / 2, by = height / 2 - 11;
        if (dragging == null) {
            Draw.shadow(g, bx - 8, by - 8, total + 16, 38, 120);
            UI.button(g, "hud_mods", bx, by, bw, 22, t("Moduły", "Modules"), "mods", mx, my, false);
            hits.add(bx, by, bw, 22, () -> listOpen = !listOpen);
            UI.button(g, "hud_menu", bx + bw + gap, by, bw, 22, t("Menu", "Menu"), "menu", mx, my, false);
            hits.add(bx + bw + gap, by, bw, 22, () -> minecraft.setScreen(new FocusMenuScreen(this)));
            UI.button(g, "hud_done", bx + (bw + gap) * 2, by, bw, 22, t("Gotowe", "Done"), "check", mx, my, true);
            hits.add(bx + (bw + gap) * 2, by, bw, 22, this::onClose);
            String hint = t("Przeciągnij • kółko = rozmiar • PPM = ustawienia", "Drag • scroll = size • RMB = settings");
            Draw.centered(g, hint, width / 2, by + 30, 0xB0FFFFFF);
        }

        if (listOpen && dragging == null) renderList(g, mx, my, bx + total / 2, by + 44);
        super.render(g, mx, my, pt);
    }

    private void renderList(GuiGraphics g, int mx, int my, int cx, int y) {
        int w = 180, rowH = 16;
        int h = Modules.HUD.size() * rowH + 10;
        int x = cx - w / 2;
        if (y + h > height - 4) y = Math.max(4, height - 4 - h);
        Draw.round(g, x, y, w, h, 7, 0xF20E0B1C);
        Draw.outline(g, x, y, w, h, 7, 0x22FFFFFF);
        int ry = y + 5;
        for (HudModule m : Modules.HUD) {
            boolean hv = Draw.inside(mx, my, x + 4, ry, w - 8, rowH);
            if (hv) Draw.round(g, x + 4, ry, w - 8, rowH, 4, 0x14FFFFFF);
            Draw.icon(g, m.icon, x + 9, ry + 3, 10, m.enabled ? m.accent : Draw.DIM);
            Draw.text(g, m.name(), x + 24, ry + 4, m.enabled ? 0xFFFFFFFF : Draw.MUTED);
            UI.toggle(g, "hud_list_" + m.id, x + w - 32, ry + 2, m.enabled);
            hits.add(x + 4, ry, w - 8, rowH, () -> { m.toggle(); Config.markDirty(); });
            ry += rowH;
        }
        hits.add(x, y, w, h, () -> {}); // swallow clicks on the panel background
    }

    @Override
    public boolean mouseClicked(MouseButtonEvent e, boolean dbl) {
        if (hits.click(e.x(), e.y(), e.button())) return true;
        HudModule m = at(e.x(), e.y());
        if (m != null) {
            if (e.button() == 1) {
                minecraft.setScreen(new FocusMenuScreen(this).openModule(m));
                return true;
            }
            if (e.button() == 0) {
                int[] r = rect(m);
                dragging = m;
                offX = e.x() - r[0];
                offY = e.y() - r[1];
                listOpen = false;
                return true;
            }
        }
        listOpen = false;
        return super.mouseClicked(e, dbl);
    }

    @Override
    public boolean mouseDragged(MouseButtonEvent e, double dx, double dy) {
        if (dragging == null) return super.mouseDragged(e, dx, dy);
        int w = Math.round(dragging.w * dragging.scale), h = Math.round(dragging.h * dragging.scale);
        double nx = e.x() - offX, ny = e.y() - offY;
        guideX = null;
        guideY = null;
        boolean free = (e.modifiers() & 1) != 0; // shift disables snapping
        if (!free) {
            // screen edges + centre
            double[][] xs = {{0, 0}, {width - w, width - 1}, {width / 2.0 - w / 2.0, width / 2.0}};
            for (double[] c : xs) if (Math.abs(nx - c[0]) < SNAP) { nx = c[0]; guideX = (int) c[1]; }
            double[][] ys = {{0, 0}, {height - h, height - 1}, {height / 2.0 - h / 2.0, height / 2.0}};
            for (double[] c : ys) if (Math.abs(ny - c[0]) < SNAP) { ny = c[0]; guideY = (int) c[1]; }
            // other elements' edges
            for (HudModule o : Modules.HUD) {
                if (o == dragging || !o.enabled) continue;
                int[] r = rect(o);
                if (guideX == null) {
                    if (Math.abs(nx - r[0]) < SNAP) { nx = r[0]; guideX = r[0]; }
                    else if (Math.abs(nx - (r[0] + r[2])) < SNAP) { nx = r[0] + r[2]; guideX = r[0] + r[2]; }
                    else if (Math.abs(nx + w - (r[0] + r[2])) < SNAP) { nx = r[0] + r[2] - w; guideX = r[0] + r[2]; }
                }
                if (guideY == null) {
                    if (Math.abs(ny - (r[1] + r[3] + 2)) < SNAP) { ny = r[1] + r[3] + 2; guideY = r[1] + r[3] + 1; }
                    else if (Math.abs(ny - r[1]) < SNAP) { ny = r[1]; guideY = r[1]; }
                    else if (Math.abs(ny + h + 2 - r[1]) < SNAP) { ny = r[1] - h - 2; guideY = r[1] - 1; }
                }
            }
        }
        nx = Math.max(0, Math.min(width - w, nx));
        ny = Math.max(0, Math.min(height - h, ny));
        dragging.x = nx / width;
        dragging.y = ny / height;
        return true;
    }

    @Override
    public boolean mouseReleased(MouseButtonEvent e) {
        if (dragging != null) {
            dragging = null;
            guideX = guideY = null;
            Config.markDirty();
            return true;
        }
        hits.release();
        return super.mouseReleased(e);
    }

    @Override
    public boolean mouseScrolled(double x, double y, double sx, double sy) {
        HudModule m = at(x, y);
        if (m != null) {
            m.scale = (float) Math.max(0.5, Math.min(2.5, Math.round((m.scale + (sy > 0 ? 0.1 : -0.1)) * 10) / 10.0));
            Config.markDirty();
            return true;
        }
        return super.mouseScrolled(x, y, sx, sy);
    }

    @Override
    public boolean keyPressed(KeyEvent e) {
        if (FocusClient.KEY_HUD != null && FocusClient.KEY_HUD.matches(e)) { onClose(); return true; }
        return super.keyPressed(e);
    }
}
