package pl.tonycertified.focus.gui;

import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.gui.screens.options.controls.KeyBindsScreen;
import net.minecraft.client.input.CharacterEvent;
import net.minecraft.client.input.KeyEvent;
import net.minecraft.client.input.MouseButtonEvent;
import net.minecraft.network.chat.Component;
import pl.tonycertified.focus.Bridge;
import pl.tonycertified.focus.Config;
import pl.tonycertified.focus.module.Category;
import pl.tonycertified.focus.module.HudModule;
import pl.tonycertified.focus.module.Module;
import pl.tonycertified.focus.module.Modules;
import pl.tonycertified.focus.module.Setting;
import pl.tonycertified.focus.render.Draw;
import pl.tonycertified.focus.util.Lang;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/** Lunar-style mod menu: categories, search, module cards and a settings panel. */
public class FocusMenuScreen extends Screen {
    private final Screen parent;
    private Category category = null; // null = all
    private Module open; // settings view
    private final UI.TextBox search = new UI.TextBox("", 32);
    private final Map<Setting.Text, UI.TextBox> textBoxes = new HashMap<>();
    private final UI.Hits hits = new UI.Hits();
    private double scroll, scrollTarget;
    private int contentH, viewH;
    private final long openedAt = System.currentTimeMillis();

    public FocusMenuScreen(Screen parent) {
        super(Component.literal("Focus"));
        this.parent = parent;
    }

    public FocusMenuScreen openModule(Module m) {
        this.open = m;
        return this;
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
        if (minecraft.level != null) {
            if (Modules.UI_BLUR.on()) renderBlurredBackground(g);
            g.fillGradient(0, 0, width, height, 0x90080612, 0xB0080612);
        } else {
            super.renderBackground(g, mx, my, pt);
            g.fill(0, 0, width, height, 0x80080612);
        }
    }

    @Override
    public void render(GuiGraphics g, int mx, int my, float pt) {
        UI.frame();
        hits.clear();
        float open01 = UI.easeOut((System.currentTimeMillis() - openedAt) / 260f);
        int W = Math.min(width - 24, 640), H = Math.min(height - 24, 370);
        int x0 = (width - W) / 2, y0 = (height - H) / 2 + Math.round((1 - open01) * 18);

        Draw.shadow(g, x0 - 12, y0 - 12, W + 24, H + 24, 160);
        Draw.round(g, x0, y0, W, H, 10, 0xF20E0B1C);
        Draw.outline(g, x0, y0, W, H, 10, 0x22FFFFFF);

        int sideW = 132;
        renderSidebar(g, x0, y0, sideW, H, mx, my);
        int mainX = x0 + sideW, mainW = W - sideW;
        g.fill(mainX, y0 + 10, mainX + 1, y0 + H - 10, 0x14FFFFFF);

        scroll += (scrollTarget - scroll) * Math.min(1f, UI.dt() * 16f);
        if (open != null) renderSettings(g, mainX, y0, mainW, H, mx, my);
        else renderGrid(g, mainX, y0, mainW, H, mx, my);

        // scrollbar
        if (contentH > viewH) {
            int trackY = y0 + 44, trackH = H - 54;
            int barH = Math.max(20, trackH * viewH / contentH);
            int barY = trackY + (int) ((trackH - barH) * (scroll / Math.max(1, contentH - viewH)));
            Draw.round(g, x0 + W - 6, barY, 3, barH, 1, 0x40FFFFFF);
        }
        super.render(g, mx, my, pt);
    }

    // ------------------------------------------------------------------ sidebar
    private void renderSidebar(GuiGraphics g, int x, int y, int w, int h, int mx, int my) {
        Draw.image(g, Draw.id("textures/logo_32.png"), x + 14, y + 14, 22, 22, 0xFFFFFFFF);
        Draw.scaledText(g, "FOCUS", x + 42, y + 15, 1.25f, 0xFFFFFFFF, false);
        Draw.text(g, "CLIENT", x + 42, y + 28, UI.accent());

        int cy = y + 52;
        cy = catButton(g, x, cy, w, null, "all", t("Wszystkie", "All"), mx, my);
        for (Category c : Category.values()) cy = catButton(g, x, cy, w, c, c.icon, c.label(), mx, my);

        int by = y + h - 92;
        if (UI.button(g, "side_hud", x + 10, by, w - 20, 22, t("Edytor HUD", "HUD Editor"), "editor", mx, my, true))
            ;
        hits.add(x + 10, by, w - 20, 22, () -> minecraft.setScreen(new HudEditorScreen(this)));
        by += 26;
        sideLink(g, x, by, w, "accounts", t("Konta i skin", "Accounts & skin"), mx, my, () -> minecraft.setScreen(new AccountsScreen(this)));
        by += 20;
        sideLink(g, x, by, w, "options", t("Sterowanie", "Controls"), mx, my, () -> minecraft.setScreen(new KeyBindsScreen(this, minecraft.options)));
        by += 20;
        String status = Bridge.connected() ? t("Launcher połączony", "Launcher connected") : t("Bez launchera", "No launcher");
        Draw.circle(g, x + 17, by + 8, 3, Bridge.connected() ? Draw.GREEN : Draw.DIM);
        Draw.text(g, status, x + 25, by + 4, Draw.DIM);
    }

    private int catButton(GuiGraphics g, int x, int y, int w, Category c, String icon, String label, int mx, int my) {
        boolean sel = category == c && open == null;
        boolean hover = Draw.inside(mx, my, x + 8, y, w - 16, 22);
        float s = UI.anim("cat_sel_" + icon, sel, 14f);
        float hv = UI.anim("cat_hov_" + icon, hover, 18f);
        if (s > 0.01f) Draw.round(g, x + 8, y, w - 16, 22, 5, Draw.alpha(Draw.withAlpha(UI.accent(), 0x40), s));
        else if (hv > 0.01f) Draw.round(g, x + 8, y, w - 16, 22, 5, Draw.alpha(0x14FFFFFF, hv));
        if (s > 0.01f) Draw.round(g, x + 8, y + 5, 2, 12, 1, Draw.alpha(UI.accent(), s));
        Draw.icon(g, icon, x + 18, y + 6, 10, sel ? 0xFFFFFFFF : Draw.MUTED);
        Draw.text(g, label, x + 34, y + 7, sel ? 0xFFFFFFFF : Draw.lerp(Draw.MUTED, 0xFFFFFFFF, hv));
        hits.add(x + 8, y, w - 16, 22, () -> {
            category = c;
            open = null;
            scroll = scrollTarget = 0;
        });
        return y + 24;
    }

    private void sideLink(GuiGraphics g, int x, int y, int w, String icon, String label, int mx, int my, Runnable r) {
        boolean hover = Draw.inside(mx, my, x + 10, y, w - 20, 18);
        Draw.icon(g, icon, x + 16, y + 4, 10, hover ? 0xFFFFFFFF : Draw.MUTED);
        Draw.text(g, label, x + 31, y + 5, hover ? 0xFFFFFFFF : Draw.MUTED);
        hits.add(x + 10, y, w - 20, 18, r);
    }

    // ------------------------------------------------------------------ grid
    private List<Module> visibleModules() {
        String q = search.text.trim().toLowerCase(Locale.ROOT);
        List<Module> out = new ArrayList<>();
        for (Module m : Modules.ALL) {
            if (category != null && m.category != category) continue;
            if (!q.isEmpty() && !m.name().toLowerCase(Locale.ROOT).contains(q) && !m.desc().toLowerCase(Locale.ROOT).contains(q) && !m.id.contains(q)) continue;
            out.add(m);
        }
        return out;
    }

    private void renderGrid(GuiGraphics g, int x, int y, int w, int h, int mx, int my) {
        String title = category == null ? t("Wszystkie moduły", "All modules") : category.label();
        List<Module> mods = visibleModules();
        Draw.scaledText(g, title, x + 16, y + 15, 1.2f, 0xFFFFFFFF, false);
        Draw.text(g, mods.size() + " " + t("modułów", "modules"), x + 16 + Math.round(Draw.width(title) * 1.2f) + 8, y + 17, Draw.DIM);

        int sw = Math.min(170, w - 180);
        int sx = x + w - sw - 14;
        search.render(g, sx, y + 11, sw, 18, t("Szukaj modułów…", "Search modules…"));
        Draw.icon(g, "search", sx + sw - 15, y + 15, 10, Draw.DIM);
        hits.add(sx, y + 11, sw, 18, () -> search.focused = true);

        int gx = x + 12, gy = y + 40, gw = w - 24;
        viewH = h - 48;
        int cols = Math.max(2, gw / 150);
        int gap = 8;
        int cw = (gw - gap * (cols - 1)) / cols, ch = 78;
        int rows = (mods.size() + cols - 1) / cols;
        contentH = rows * (ch + gap);
        clampScroll();

        g.enableScissor(x, gy, x + w, gy + viewH);
        int oy = gy - (int) Math.round(scroll);
        for (int i = 0; i < mods.size(); i++) {
            Module m = mods.get(i);
            int cx = gx + (i % cols) * (cw + gap), cy = oy + (i / cols) * (ch + gap);
            if (cy + ch < gy || cy > gy + viewH) continue;
            card(g, m, cx, cy, cw, ch, mx, my, my >= gy && my < gy + viewH);
        }
        if (mods.isEmpty()) Draw.centered(g, t("Nic nie znaleziono", "Nothing found"), x + w / 2, gy + 40, Draw.DIM);
        g.disableScissor();
    }

    private void card(GuiGraphics g, Module m, int x, int y, int w, int h, int mx, int my, boolean inView) {
        boolean hover = inView && Draw.inside(mx, my, x, y, w, h);
        float hv = UI.anim("card_" + m.id, hover, 16f);
        float on = UI.anim("card_on_" + m.id, m.enabled, 14f);
        int bg = Draw.lerp(0xFF161229, 0xFF1D1836, hv);
        Draw.round(g, x, y, w, h, 7, bg);
        Draw.outline(g, x, y, w, h, 7, Draw.lerp(0x14FFFFFF, Draw.withAlpha(m.accent, 0x90), Math.max(on * 0.6f, hv * 0.4f)));
        if (on > 0.01f) Draw.glow(g, x + 6, y + 6, 26, 26, Draw.alpha(Draw.withAlpha(m.accent, 0x50), on));

        Draw.round(g, x + 8, y + 8, 22, 22, 6, Draw.lerp(0xFF221C38, Draw.withAlpha(m.accent, 0x40), on));
        Draw.icon(g, m.icon, x + 12, y + 12, 14, Draw.lerp(Draw.MUTED, m.accent, Math.max(on, 0.3f)));
        Draw.text(g, Draw.ellipsize(m.name(), w - 44), x + 36, y + 10, 0xFFFFFFFF);
        Draw.text(g, m.category.label(), x + 36, y + 21, Draw.DIM);

        List<String> lines = UI.wrap(m.desc(), w - 16, 2);
        for (int i = 0; i < lines.size(); i++) Draw.text(g, lines.get(i), x + 8, y + 36 + i * 10, Draw.MUTED);

        // footer
        int fy = y + h - 18;
        boolean hasOptions = !m.settings.isEmpty();
        if (hasOptions) {
            boolean gh = inView && Draw.inside(mx, my, x + 6, fy - 2, 52, 16);
            Draw.icon(g, "settings", x + 9, fy + 1, 10, gh ? 0xFFFFFFFF : Draw.DIM);
            Draw.text(g, t("Opcje", "Options"), x + 23, fy + 2, gh ? 0xFFFFFFFF : Draw.DIM);
            if (inView) hits.add(x + 6, fy - 2, 52, 16, () -> openSettings(m));
        }
        UI.toggle(g, "tg_" + m.id, x + w - 32, fy, m.enabled);
        if (inView) hits.add(x, y, w, h, () -> {
            m.toggle();
            Config.markDirty();
        }, () -> openSettings(m));
    }

    private void openSettings(Module m) {
        open = m;
        scroll = scrollTarget = 0;
        textBoxes.clear();
    }

    // ------------------------------------------------------------------ settings view
    private void renderSettings(GuiGraphics g, int x, int y, int w, int h, int mx, int my) {
        Module m = open;
        boolean bh = Draw.inside(mx, my, x + 12, y + 12, 18, 18);
        Draw.round(g, x + 12, y + 12, 18, 18, 5, bh ? 0xFF2E2650 : 0xFF1D1836);
        Draw.icon(g, "back", x + 16, y + 16, 10, 0xFFFFFFFF);
        hits.add(x + 12, y + 12, 18, 18, () -> { open = null; scroll = scrollTarget = 0; });

        Draw.round(g, x + 38, y + 10, 22, 22, 6, Draw.withAlpha(m.accent, 0x40));
        Draw.icon(g, m.icon, x + 42, y + 14, 14, m.accent);
        Draw.text(g, m.name(), x + 66, y + 11, 0xFFFFFFFF);
        Draw.text(g, Draw.ellipsize(m.desc(), w - 130), x + 66, y + 22, Draw.DIM);
        UI.toggle(g, "tg_" + m.id, x + w - 40, y + 15, m.enabled);
        hits.add(x + w - 44, y + 11, 32, 20, () -> { m.toggle(); Config.markDirty(); });

        int ly = y + 44;
        viewH = h - 52;
        int rowH = 26;
        List<Runnable> extra = new ArrayList<>();
        List<Setting<?>> list = new ArrayList<>();
        for (Setting<?> s : m.settings) if (s.visible.getAsBoolean()) list.add(s);
        int extraRows = m instanceof HudModule ? 2 : 0;
        if (m == Modules.CROSSHAIR) extraRows += 3;
        contentH = (list.size() + extraRows) * rowH + 10;
        clampScroll();

        g.enableScissor(x, ly, x + w, ly + viewH);
        int ry = ly - (int) Math.round(scroll);
        boolean inView = my >= ly && my < ly + viewH;
        int rx = x + 14, rw = w - 28;

        if (m == Modules.CROSSHAIR) {
            Draw.round(g, rx, ry, rw, rowH * 3 - 4, 6, 0xFF15112A);
            int n = 8, pw = Math.min(46, (rw - 10) / n);
            for (int i = 0; i < n; i++) {
                int px = rx + 6 + i * pw, py = ry + 6;
                boolean sel = Modules.CH_PRESET.index() == i;
                boolean hov = inView && Draw.inside(mx, my, px, py, pw - 4, 50);
                Draw.round(g, px, py, pw - 4, 50, 5, sel ? Draw.withAlpha(UI.accent(), 0x50) : hov ? 0xFF241D40 : 0xFF1A1530);
                if (sel) Draw.outline(g, px, py, pw - 4, 50, 5, UI.accent());
                pl.tonycertified.focus.feature.Crosshair.render(g, px + (pw - 4) / 2, py + 20, i);
                String lbl = Draw.ellipsize(Modules.CH_PRESET.options[i], pw - 8);
                Draw.centered(g, lbl, px + (pw - 4) / 2, py + 38, sel ? 0xFFFFFFFF : Draw.MUTED);
                final int idx = i;
                if (inView) hits.add(px, py, pw - 4, 50, () -> { Modules.CH_PRESET.set(idx); Config.markDirty(); });
            }
            ry += rowH * 3;
        }

        for (Setting<?> s : list) {
            renderRow(g, s, rx, ry, rw, rowH - 4, mx, my, inView);
            ry += rowH;
        }
        if (m instanceof HudModule hm) {
            Draw.round(g, rx, ry, rw, rowH - 4, 5, 0xFF15112A);
            Draw.text(g, t("Skala", "Scale"), rx + 8, ry + 7, Draw.TEXT);
            int bw = Math.min(140, rw / 2);
            int bx = rx + rw - bw - 46;
            UI.slider(g, "hud_scale_" + hm.id, bx, ry + 6, bw, (hm.scale - 0.5) / 2.0);
            Draw.text(g, String.format(Locale.ROOT, "%.1fx", hm.scale), rx + rw - 36, ry + 7, Draw.MUTED);
            if (inView) hits.slider(bx - 4, ry, bw + 8, rowH - 4, f -> { hm.scale = (float) (Math.round((0.5 + f * 2.0) * 10) / 10.0); Config.markDirty(); });
            ry += rowH;
            boolean rh = inView && Draw.inside(mx, my, rx, ry, rw, rowH - 4);
            Draw.round(g, rx, ry, rw, rowH - 4, 5, rh ? 0xFF241D40 : 0xFF15112A);
            Draw.icon(g, "refresh", rx + 8, ry + 6, 10, Draw.MUTED);
            Draw.text(g, t("Przywróć pozycję i rozmiar", "Reset position and size"), rx + 24, ry + 7, Draw.TEXT);
            if (inView) hits.add(rx, ry, rw, rowH - 4, () -> { hm.resetPosition(); Config.markDirty(); });
        }
        g.disableScissor();
    }

    private void renderRow(GuiGraphics g, Setting<?> s, int x, int y, int w, int h, int mx, int my, boolean inView) {
        Draw.round(g, x, y, w, h, 5, 0xFF15112A);
        Draw.text(g, Draw.ellipsize(s.name, w / 2 - 10), x + 8, y + (h - 8) / 2, Draw.TEXT);
        Object key = open.id + "." + s.id;
        if (s instanceof Setting.Bool b) {
            UI.toggle(g, key, x + w - 32, y + (h - 12) / 2, b.on());
            if (inView) hits.add(x, y, w, h, () -> { b.toggle(); Config.markDirty(); });
        } else if (s instanceof Setting.Slider sl) {
            int bw = Math.min(140, w / 2);
            int bx = x + w - bw - 46;
            UI.slider(g, key, bx, y + (h - 10) / 2, bw, (sl.get() - sl.min) / (sl.max - sl.min));
            Draw.text(g, sl.display(), x + w - 38, y + (h - 8) / 2, Draw.MUTED);
            if (inView) hits.slider(bx - 4, y, bw + 8, h, f -> { sl.set(sl.min + f * (sl.max - sl.min)); Config.markDirty(); });
        } else if (s instanceof Setting.Color c) {
            int n = UI.PALETTE.length, sz = 10, gap = 3;
            int px = x + w - 8 - n * (sz + gap);
            for (int i = 0; i < n; i++) {
                int col = UI.PALETTE[i];
                int cx = px + i * (sz + gap), cy = y + (h - sz) / 2;
                boolean sel = (c.argb() | 0xFF000000) == col;
                if (sel) Draw.round(g, cx - 2, cy - 2, sz + 4, sz + 4, 4, 0xFFFFFFFF);
                Draw.round(g, cx, cy, sz, sz, 3, col);
                if (col == 0xFF000000) Draw.outline(g, cx, cy, sz, sz, 3, 0x50FFFFFF);
                if (inView) hits.add(cx - 1, cy - 1, sz + 2, sz + 2, () -> { c.set(col); Config.markDirty(); });
            }
        } else if (s instanceof Setting.Choice ch) {
            int bw = Math.min(150, w / 2);
            int bx = x + w - bw - 6, by = y + 3;
            Draw.round(g, bx, by, bw, h - 6, 4, 0xFF221C38);
            Draw.centered(g, Draw.ellipsize(ch.label(), bw - 30), bx + bw / 2, by + (h - 6 - 8) / 2, 0xFFFFFFFF);
            boolean lh = inView && Draw.inside(mx, my, bx, by, bw / 2, h - 6);
            boolean rh = inView && Draw.inside(mx, my, bx + bw / 2, by, bw / 2, h - 6);
            Draw.text(g, "‹", bx + 6, by + (h - 6 - 8) / 2, lh ? UI.accent() : Draw.MUTED);
            Draw.text(g, "›", bx + bw - 10, by + (h - 6 - 8) / 2, rh ? UI.accent() : Draw.MUTED);
            if (inView) {
                hits.add(bx, by, bw / 2, h - 6, () -> { ch.next(-1); Config.markDirty(); });
                hits.add(bx + bw / 2, by, bw - bw / 2, h - 6, () -> { ch.next(1); Config.markDirty(); });
            }
        } else if (s instanceof Setting.Text tx) {
            UI.TextBox box = textBoxes.computeIfAbsent(tx, k -> new UI.TextBox(tx.get(), tx.maxLen));
            int bw = Math.min(160, w / 2);
            int bx = x + w - bw - 6;
            box.render(g, bx, y + 3, bw, h - 6, "…");
            if (!box.text.equals(tx.get())) { tx.set(box.text); Config.markDirty(); }
            if (inView) hits.add(bx, y + 3, bw, h - 6, () -> { textBoxes.values().forEach(b -> b.focused = false); search.focused = false; box.focused = true; });
        }
    }

    private void clampScroll() {
        double max = Math.max(0, contentH - viewH);
        scrollTarget = Math.max(0, Math.min(max, scrollTarget));
        scroll = Math.max(0, Math.min(max, scroll));
    }

    // ------------------------------------------------------------------ input
    @Override
    public boolean mouseClicked(MouseButtonEvent e, boolean dbl) {
        boolean anyFocused = search.focused || textBoxes.values().stream().anyMatch(b -> b.focused);
        search.focused = false;
        textBoxes.values().forEach(b -> b.focused = false);
        if (hits.click(e.x(), e.y(), e.button())) return true;
        return anyFocused || super.mouseClicked(e, dbl);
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
    public boolean mouseScrolled(double x, double y, double sx, double sy) {
        scrollTarget -= sy * 28;
        clampScroll();
        return true;
    }

    @Override
    public boolean keyPressed(KeyEvent e) {
        if (search.focused) {
            search.key(e.key(), e.modifiers());
            scroll = scrollTarget = 0;
            if (e.key() == 256) return true;
            return true;
        }
        for (UI.TextBox b : textBoxes.values()) if (b.focused) { b.key(e.key(), e.modifiers()); return true; }
        if (e.key() == 256 && open != null) { open = null; scroll = scrollTarget = 0; return true; }
        if (pl.tonycertified.focus.FocusClient.KEY_MENU != null && pl.tonycertified.focus.FocusClient.KEY_MENU.matches(e)) { onClose(); return true; }
        // typing anywhere starts a search
        return super.keyPressed(e);
    }

    @Override
    public boolean charTyped(CharacterEvent e) {
        String s = e.codepointAsString();
        if (search.focused) { search.type(s); scroll = scrollTarget = 0; return true; }
        for (UI.TextBox b : textBoxes.values()) if (b.focused) { b.type(s); return true; }
        if (open == null && !s.isBlank()) {
            search.focused = true;
            search.type(s);
            return true;
        }
        return super.charTyped(e);
    }
}
