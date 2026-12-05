package pl.tonycertified.focus.gui;

import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.input.CharacterEvent;
import net.minecraft.client.input.KeyEvent;
import net.minecraft.client.input.MouseButtonEvent;
import net.minecraft.network.chat.Component;
import org.lwjgl.PointerBuffer;
import org.lwjgl.system.MemoryStack;
import org.lwjgl.util.tinyfd.TinyFileDialogs;
import pl.tonycertified.focus.Bridge;
import pl.tonycertified.focus.Config;
import pl.tonycertified.focus.feature.Accounts;
import pl.tonycertified.focus.module.Modules;
import pl.tonycertified.focus.render.Draw;
import pl.tonycertified.focus.util.Lang;

import java.util.ArrayList;
import java.util.List;

/** In-game account switcher, skin uploader and nick changer. */
public class AccountsScreen extends Screen {
    private final Screen parent;
    private final UI.Hits hits = new UI.Hits();
    private final List<String[]> accounts = new ArrayList<>(); // id, name
    private volatile String status = "";
    private volatile int statusColor = Draw.MUTED;
    private volatile boolean loading = true, busy = false;
    private String skinPath = "";
    private boolean slim = false;
    private final UI.TextBox nick = new UI.TextBox(Modules.NICK_NAME.get(), 16);

    public AccountsScreen(Screen parent) {
        super(Component.literal("Focus accounts"));
        this.parent = parent;
    }

    private static String t(String pl, String en) { return Lang.t(pl, en); }

    @Override
    public boolean isPauseScreen() { return false; }

    @Override
    protected void init() {
        if (!Bridge.available()) {
            loading = false;
            return;
        }
        Bridge.get("/v1/accounts").whenComplete((o, err) -> minecraft.execute(() -> {
            loading = false;
            accounts.clear();
            if (err != null) {
                setStatus(t("Nie udało się pobrać kont z launchera", "Could not load accounts from the launcher"), Draw.RED);
                return;
            }
            for (JsonElement el : o.getAsJsonArray("accounts")) {
                JsonObject a = el.getAsJsonObject();
                accounts.add(new String[]{a.get("id").getAsString(), a.get("name").getAsString()});
            }
        }));
    }

    private void setStatus(String s, int color) {
        status = s;
        statusColor = color;
    }

    @Override
    public void onClose() {
        Modules.NICK_NAME.set(nick.text);
        Config.save();
        minecraft.setScreen(parent);
    }

    @Override
    public void renderBackground(GuiGraphics g, int mx, int my, float pt) {
        if (minecraft.level != null) {
            if (Modules.UI_BLUR.on()) renderBlurredBackground(g);
            g.fill(0, 0, width, height, 0xA0080612);
        } else if (parent != null) {
            parent.renderBackground(g, mx, my, pt);
            g.fill(0, 0, width, height, 0x90080612);
        } else super.renderBackground(g, mx, my, pt);
    }

    @Override
    public void render(GuiGraphics g, int mx, int my, float pt) {
        UI.frame();
        hits.clear();
        int W = Math.min(width - 24, 520), H = Math.min(height - 24, 300);
        int x0 = (width - W) / 2, y0 = (height - H) / 2;
        Draw.shadow(g, x0 - 12, y0 - 12, W + 24, H + 24, 160);
        Draw.round(g, x0, y0, W, H, 10, 0xF20E0B1C);
        Draw.outline(g, x0, y0, W, H, 10, 0x22FFFFFF);

        boolean bh = Draw.inside(mx, my, x0 + 12, y0 + 12, 18, 18);
        Draw.round(g, x0 + 12, y0 + 12, 18, 18, 5, bh ? 0xFF2E2650 : 0xFF1D1836);
        Draw.icon(g, "back", x0 + 16, y0 + 16, 10, 0xFFFFFFFF);
        hits.add(x0 + 12, y0 + 12, 18, 18, this::onClose);
        Draw.scaledText(g, t("Konta, skin i nick", "Accounts, skin & nick"), x0 + 38, y0 + 15, 1.2f, 0xFFFFFFFF, false);

        int colW = (W - 36) / 2;
        int lx = x0 + 12, rx = lx + colW + 12, cy = y0 + 42;

        // ---------------- accounts
        Draw.text(g, t("KONTA MICROSOFT", "MICROSOFT ACCOUNTS"), lx, cy, Draw.DIM);
        int ay = cy + 14;
        String current = minecraft.getUser().getName();
        if (!Bridge.available()) {
            for (String l : UI.wrap(t("Uruchom grę przez launcher Focus, aby przełączać konta i wgrywać skiny.", "Start the game from the Focus launcher to switch accounts and upload skins."), colW - 8, 4)) {
                Draw.text(g, l, lx, ay, Draw.MUTED);
                ay += 10;
            }
        } else if (loading) {
            Draw.text(g, t("Wczytywanie…", "Loading…"), lx, ay, Draw.MUTED);
        } else if (accounts.isEmpty()) {
            for (String l : UI.wrap(t("Brak kont Microsoft. Dodaj je w launcherze (Launcher → Konta).", "No Microsoft accounts. Add them in the launcher (Launcher → Accounts)."), colW - 8, 4)) {
                Draw.text(g, l, lx, ay, Draw.MUTED);
                ay += 10;
            }
        } else {
            for (String[] a : accounts) {
                boolean active = a[1].equalsIgnoreCase(current);
                boolean hv = Draw.inside(mx, my, lx, ay, colW, 26);
                float an = UI.anim("acc_" + a[0], hv, 16f);
                Draw.round(g, lx, ay, colW, 26, 6, Draw.lerp(0xFF161229, 0xFF1D1836, an));
                if (active) Draw.outline(g, lx, ay, colW, 26, 6, UI.accent());
                Draw.round(g, lx + 5, ay + 5, 16, 16, 4, Draw.withAlpha(UI.accent(), 0x50));
                Draw.centered(g, a[1].substring(0, 1).toUpperCase(), lx + 13, ay + 9, 0xFFFFFFFF);
                Draw.text(g, Draw.ellipsize(a[1], colW - 90), lx + 28, ay + 9, 0xFFFFFFFF);
                String badge = active ? t("Aktywne", "Active") : t("Przełącz", "Switch");
                Draw.text(g, badge, lx + colW - 8 - Draw.width(badge), ay + 9, active ? Draw.GREEN : (hv ? UI.accent() : Draw.DIM));
                if (!active) hits.add(lx, ay, colW, 26, () -> switchTo(a));
                ay += 30;
            }
            Draw.text(g, t("Po przełączeniu wejdź ponownie na serwer.", "Rejoin the server after switching."), lx, ay + 2, Draw.DIM);
        }

        // ---------------- skin
        Draw.text(g, t("SKIN", "SKIN"), rx, cy, Draw.DIM);
        int sy = cy + 14;
        String file = skinPath.isEmpty() ? t("Nie wybrano pliku", "No file chosen") : Draw.ellipsize(skinPath.replace('\\', '/').replaceAll(".*/", ""), colW - 100);
        UI.button(g, "skin_pick", rx, sy, 92, 20, t("Wybierz PNG", "Choose PNG"), "upload", mx, my, false);
        hits.add(rx, sy, 92, 20, this::pickSkin);
        Draw.text(g, file, rx + 98, sy + 6, skinPath.isEmpty() ? Draw.DIM : Draw.TEXT);
        sy += 26;
        Draw.text(g, t("Model Alex (cienkie ręce)", "Slim (Alex) model"), rx, sy + 2, Draw.TEXT);
        UI.toggle(g, "skin_slim", rx + colW - 28, sy, slim);
        hits.add(rx, sy - 3, colW, 18, () -> slim = !slim);
        sy += 20;
        boolean can = !skinPath.isEmpty() && Bridge.available() && !busy;
        UI.button(g, "skin_upload", rx, sy, colW, 20, busy ? t("Wysyłanie…", "Uploading…") : t("Ustaw skin", "Set skin"), "check", mx, my, can);
        if (can) hits.add(rx, sy, colW, 20, this::uploadSkin);
        sy += 34;

        // ---------------- nick
        Draw.text(g, t("NICK (TYLKO U CIEBIE)", "NICK (CLIENT-SIDE)"), rx, sy, Draw.DIM);
        sy += 13;
        nick.render(g, rx, sy, colW - 36, 18, t("Nowy nick…", "New nick…"));
        hits.add(rx, sy, colW - 36, 18, () -> nick.focused = true);
        UI.toggle(g, "nick_on", rx + colW - 28, sy + 3, Modules.NICK.enabled);
        hits.add(rx + colW - 32, sy, 32, 18, () -> { Modules.NICK.toggle(); Config.markDirty(); });
        if (!nick.text.equals(Modules.NICK_NAME.get())) { Modules.NICK_NAME.set(nick.text); Config.markDirty(); }

        if (!status.isEmpty()) Draw.centered(g, status, x0 + W / 2, y0 + H - 16, statusColor);
        super.render(g, mx, my, pt);
    }

    private void switchTo(String[] a) {
        if (busy) return;
        busy = true;
        setStatus(t("Przelogowywanie na ", "Switching to ") + a[1] + "…", Draw.MUTED);
        Accounts.switchTo(a[0]).whenComplete((name, err) -> minecraft.execute(() -> {
            busy = false;
            if (err != null) setStatus(t("Błąd: ", "Error: ") + rootMessage(err), Draw.RED);
            else setStatus(t("Zalogowano jako ", "Signed in as ") + name, Draw.GREEN);
        }));
    }

    private static String rootMessage(Throwable t) {
        while (t.getCause() != null) t = t.getCause();
        return t.getMessage() == null ? t.getClass().getSimpleName() : t.getMessage();
    }

    private void pickSkin() {
        Thread th = new Thread(() -> {
            String path;
            try (MemoryStack stack = MemoryStack.stackPush()) {
                PointerBuffer filters = stack.mallocPointer(1);
                filters.put(stack.UTF8("*.png"));
                filters.flip();
                path = TinyFileDialogs.tinyfd_openFileDialog(t("Wybierz skin (PNG 64x64)", "Choose a skin (PNG 64x64)"), null, filters, "PNG", false);
            } catch (Throwable e) {
                path = null;
            }
            String p = path;
            if (p != null) minecraft.execute(() -> skinPath = p);
        }, "Focus-FilePicker");
        th.setDaemon(true);
        th.start();
    }

    private void uploadSkin() {
        busy = true;
        setStatus(t("Wysyłanie skina…", "Uploading skin…"), Draw.MUTED);
        JsonObject body = new JsonObject();
        body.addProperty("path", skinPath);
        body.addProperty("slim", slim);
        Bridge.post("/v1/skin", body).whenComplete((o, err) -> minecraft.execute(() -> {
            busy = false;
            if (err != null) setStatus(t("Błąd: ", "Error: ") + rootMessage(err), Draw.RED);
            else setStatus(t("Skin ustawiony! Inni zobaczą go po ponownym wejściu.", "Skin set! Others will see it after rejoining."), Draw.GREEN);
        }));
    }

    @Override
    public boolean mouseClicked(MouseButtonEvent e, boolean dbl) {
        nick.focused = false;
        if (hits.click(e.x(), e.y(), e.button())) return true;
        return super.mouseClicked(e, dbl);
    }

    @Override
    public boolean keyPressed(KeyEvent e) {
        if (nick.focused) { nick.key(e.key(), e.modifiers()); return true; }
        return super.keyPressed(e);
    }

    @Override
    public boolean charTyped(CharacterEvent e) {
        if (nick.focused) {
            String s = e.codepointAsString();
            if (s.matches("[A-Za-z0-9_]")) nick.type(s);
            return true;
        }
        return super.charTyped(e);
    }
}
