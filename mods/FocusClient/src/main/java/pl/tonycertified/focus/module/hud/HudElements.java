package pl.tonycertified.focus.module.hud;

import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.client.multiplayer.PlayerInfo;
import net.minecraft.client.multiplayer.ServerData;
import net.minecraft.world.effect.MobEffectInstance;
import net.minecraft.world.entity.EquipmentSlot;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.Items;
import net.minecraft.world.phys.Vec3;
import pl.tonycertified.focus.module.HudModule;
import pl.tonycertified.focus.module.Modules;
import pl.tonycertified.focus.feature.Music;
import pl.tonycertified.focus.module.Setting;
import pl.tonycertified.focus.render.Draw;
import pl.tonycertified.focus.util.Lang;

import java.time.LocalTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.List;

/** All built-in HUD elements. */
public final class HudElements {
    private HudElements() {}

    public static TextHud FPS, CPS, PING, CLOCK, SERVER, MEMORY, REACH, COMBO, SPEED, SPRINT;
    public static CoordsHud COORDS;
    public static KeystrokesHud KEYSTROKES;
    public static ArmorHud ARMOR;
    public static PotionsHud POTIONS;
    public static MusicHud MUSIC;

    private static String t(String pl, String en) { return Lang.t(pl, en); }
    private static Minecraft mc() { return Minecraft.getInstance(); }

    public static void register() {
        FPS = (TextHud) Modules.hud(new TextHud("fps", "fps", "FPS", "FPS", "Klatki na sekundę.", "Frames per second.", true, 0.005, 0.01,
                () -> mc().getFps() + " FPS", () -> "144 FPS"));
        CPS = (TextHud) Modules.hud(new TextHud("cps", "cps", "CPS", "CPS", "Kliknięcia na sekundę (lewy | prawy).", "Clicks per second (left | right).", true, 0.005, 0.045,
                () -> Stats.cps(0) + " | " + Stats.cps(1) + " CPS", () -> "12 | 8 CPS"));
        PING = (TextHud) Modules.hud(new TextHud("ping", "ping", "Ping", "Ping", "Opóźnienie do serwera.", "Latency to the server.", true, 0.005, 0.08,
                HudElements::ping, () -> "32 ms"));
        COORDS = (CoordsHud) Modules.hud(new CoordsHud());
        KEYSTROKES = (KeystrokesHud) Modules.hud(new KeystrokesHud());
        ARMOR = (ArmorHud) Modules.hud(new ArmorHud());
        POTIONS = (PotionsHud) Modules.hud(new PotionsHud());
        MUSIC = (MusicHud) Modules.hud(new MusicHud());
        CLOCK = (TextHud) Modules.hud(new TextHud("clock", "clock", t("Zegar", "Clock"), "Clock", "Aktualna godzina.", "Current time.", false, 0.90, 0.01,
                () -> LocalTime.now().format(DateTimeFormatter.ofPattern("HH:mm")), () -> "21:37"));
        SERVER = (TextHud) Modules.hud(new TextHud("server", "server", t("Adres serwera", "Server address"), "Server address", "IP serwera, na którym grasz.", "The server you are playing on.", false, 0.40, 0.01,
                HudElements::server, () -> "play.focus.pl"));
        MEMORY = (TextHud) Modules.hud(new TextHud("memory", "memory", t("Pamięć RAM", "Memory"), "Memory", "Zużycie pamięci przez grę.", "Game memory usage.", false, 0.005, 0.115,
                HudElements::memory, () -> "RAM 42% 1720/4096 MB"));
        REACH = (TextHud) Modules.hud(new TextHud("reach", "reach", t("Zasięg ciosu", "Reach display"), "Reach display", "Odległość ostatniego uderzenia.", "Distance of your last hit.", false, 0.005, 0.15,
                () -> String.format(java.util.Locale.ROOT, "%.2f " + t("bloków", "blocks"), Stats.lastReach), () -> "2.87 " + t("bloków", "blocks")));
        COMBO = (TextHud) Modules.hud(new TextHud("combo", "combo", "Combo", "Combo", "Licznik trafień z rzędu.", "Hits in a row.", false, 0.005, 0.185,
                () -> Stats.combo() + " combo", () -> "5 combo"));
        SPEED = (TextHud) Modules.hud(new TextHud("speed", "speed", t("Prędkość", "Speed"), "Speed", "Twoja prędkość w blokach na sekundę.", "Your speed in blocks per second.", false, 0.005, 0.22,
                HudElements::speed, () -> "5.61 m/s"));
        SPRINT = (TextHud) Modules.hud(new TextHud("sprint_status", "togglesprint", t("Status sprintu", "Sprint status"), "Sprint status", "Pokazuje, czy sprintujesz.", "Shows whether you are sprinting.", false, 0.005, 0.95,
                () -> mc().player != null && mc().player.isSprinting() ? t("[Sprint]", "[Sprinting]") : t("[Chód]", "[Walking]"), () -> t("[Sprint]", "[Sprinting]")));
    }

    private static String ping() {
        Minecraft mc = mc();
        if (mc.player == null || mc.getConnection() == null) return "0 ms";
        if (mc.isLocalServer()) return "0 ms";
        PlayerInfo info = mc.getConnection().getPlayerInfo(mc.player.getUUID());
        return (info == null ? 0 : info.getLatency()) + " ms";
    }

    private static String server() {
        ServerData d = mc().getCurrentServer();
        if (mc().isLocalServer()) return t("Świat jednoosobowy", "Singleplayer");
        return d == null ? "—" : d.ip;
    }

    private static String memory() {
        Runtime r = Runtime.getRuntime();
        long max = r.maxMemory() / 1048576L, used = (r.totalMemory() - r.freeMemory()) / 1048576L;
        return "RAM " + (used * 100 / Math.max(1, max)) + "% " + used + "/" + max + " MB";
    }

    private static String speed() {
        if (mc().player == null) return "0.00 m/s";
        Vec3 v = mc().player.getDeltaMovement();
        double s = Math.sqrt(v.x * v.x + v.z * v.z) * 20.0;
        return String.format(java.util.Locale.ROOT, "%.2f m/s", s);
    }

    // ------------------------------------------------------------------

    static void panel(HudModule m, GuiGraphics g, int w, int h) {
        if (m.background.on()) Draw.round(g, 0, 0, w, h, 3, 0x70000000);
    }

    /** Now playing (Spotify via the Focus launcher). */
    public static class MusicHud extends HudModule {
        public final Setting.Bool cover;

        public MusicHud() {
            super("music_hud", "music", t("Teraz gra (Spotify)", "Now playing (Spotify)"), "Now playing", "Okładka, tytuł i postęp utworu ze Spotify.", "Cover, title and progress of the Spotify track.", true, 0.005, 0.30);
            cover = add(new Setting.Bool("cover", t("Okładka", "Cover"), true));
            accent(0xFF1ED760);
        }

        @Override
        public void draw(GuiGraphics g, boolean editor) {
            boolean live = Modules.MUSIC.enabled && Music.loggedIn && Music.active;
            String title = live ? Music.title : "Bubbletea";
            String artist = live ? Music.artist : "Quebonafide";
            if (!live && !editor) { w = 0; h = 0; return; }
            int cs = cover.on() ? 28 : 0;
            int tw = Math.max(Draw.width(title), Draw.width(artist));
            tw = Math.min(140, Math.max(70, tw));
            w = cs + (cs > 0 ? 6 : 0) + tw + (background.on() ? 10 : 0);
            h = 36;
            panel(this, g, w, h);
            int ox = background.on() ? 4 : 0;
            if (cs > 0) {
                if (live && Music.hasCover) Draw.image(g, Music.COVER, ox, 4, cs, cs, 0xFFFFFFFF);
                else { Draw.round(g, ox, 4, cs, cs, 3, 0xFF1A1530); Draw.icon(g, "music", ox + 8, 12, 12, 0xFF1ED760); }
            }
            int tx = ox + cs + (cs > 0 ? 6 : 0);
            Draw.textShadow(g, Draw.ellipsize(title, tw), tx, 6, textColor.argb());
            Draw.textShadow(g, Draw.ellipsize(artist, tw), tx, 17, 0xFFA3A3A3);
            long p = live ? Music.progressNow() : 60_000, d = live ? Music.duration : 180_000;
            int bw = tw - 18;
            g.fill(tx, 29, tx + bw, 30, 0x50FFFFFF);
            g.fill(tx, 29, tx + (int) (bw * Math.min(1.0, (double) p / Math.max(1, d))), 30, 0xFF1ED760);
            for (int i = 0; i < 4; i++) {
                int bh = Math.max(1, Math.round(Music.bar(i) * 8));
                g.fill(tx + tw - 14 + i * 4, 31 - bh, tx + tw - 12 + i * 4, 31, 0xFF1ED760);
            }
        }
    }

    /** Single-line text element. */
    public static class TextHud extends HudModule {
        private final java.util.function.Supplier<String> live, sample;
        public final Setting.Bool brackets;
        public final Setting.Bool chroma;

        public TextHud(String id, String icon, String pl, String en, String dPl, String dEn, boolean on, double x, double y,
                       java.util.function.Supplier<String> live, java.util.function.Supplier<String> sample) {
            super(id, icon, pl, en, dPl, dEn, on, x, y);
            this.live = live;
            this.sample = sample;
            brackets = add(new Setting.Bool("brackets", t("Nawiasy [ ]", "Brackets [ ]"), false));
            chroma = add(new Setting.Bool("chroma", t("Tęczowy tekst", "Chroma text"), false));
        }

        @Override
        public void draw(GuiGraphics g, boolean editor) {
            String s = (editor && mc().player == null) ? sample.get() : live.get();
            if (brackets.on()) s = "[" + s + "]";
            int tw = Draw.width(s);
            w = tw + (background.on() ? 10 : 0);
            h = background.on() ? 16 : 10;
            panel(this, g, w, h);
            int color = chroma.on() ? Draw.chroma(0) : textColor.argb();
            Draw.textShadow(g, s, background.on() ? 5 : 0, background.on() ? 4 : 1, color);
        }
    }

    public static class CoordsHud extends HudModule {
        public final Setting.Bool direction;
        public final Setting.Bool compact;

        CoordsHud() {
            super("coords", "coords", t("Koordynaty", "Coordinates"), "Coordinates", "XYZ, kierunek i świat.", "XYZ, facing and dimension.", true, 0.005, 0.30);
            direction = add(new Setting.Bool("direction", t("Kierunek", "Direction"), true));
            compact = add(new Setting.Bool("compact", t("Jedna linia", "Single line"), false));
        }

        @Override
        public void draw(GuiGraphics g, boolean editor) {
            var p = mc().player;
            int x = p == null ? 128 : p.blockPosition().getX(), y = p == null ? 64 : p.blockPosition().getY(), z = p == null ? -256 : p.blockPosition().getZ();
            String dir = p == null ? "N" : switch (p.getDirection()) {
                case NORTH -> t("Płn (-Z)", "N (-Z)");
                case SOUTH -> t("Płd (+Z)", "S (+Z)");
                case EAST -> t("Wsch (+X)", "E (+X)");
                case WEST -> t("Zach (-X)", "W (-X)");
                default -> "";
            };
            List<String> lines = new ArrayList<>();
            if (compact.on()) {
                lines.add(x + ", " + y + ", " + z + (direction.on() ? "  " + dir : ""));
            } else {
                lines.add("X: " + x);
                lines.add("Y: " + y);
                lines.add("Z: " + z);
                if (direction.on()) lines.add(dir);
            }
            int tw = 0;
            for (String l : lines) tw = Math.max(tw, Draw.width(l));
            int pad = background.on() ? 5 : 0;
            w = tw + pad * 2;
            h = lines.size() * 10 + pad * 2 - 1;
            panel(this, g, w, h);
            for (int i = 0; i < lines.size(); i++) {
                String l = lines.get(i);
                int c = textColor.argb();
                if (!compact.on() && i < 3) {
                    Draw.textShadow(g, l.substring(0, 2), pad, pad + i * 10, Modules.UI_ACCENT.argb());
                    Draw.textShadow(g, l.substring(2), pad + Draw.width(l.substring(0, 2)), pad + i * 10, c);
                } else Draw.textShadow(g, l, pad, pad + i * 10, i == 3 ? Draw.MUTED : c);
            }
        }
    }

    public static class KeystrokesHud extends HudModule {
        public final Setting.Bool mouse;
        public final Setting.Bool space;
        public final Setting.Color pressed;
        private final float[] anim = new float[7];

        KeystrokesHud() {
            super("keystrokes", "keystrokes", "Keystrokes", "Keystrokes", "WASD, myszka i spacja na ekranie.", "WASD, mouse and space on screen.", true, 0.005, 0.70);
            mouse = add(new Setting.Bool("mouse", t("Przyciski myszy + CPS", "Mouse buttons + CPS"), true));
            space = add(new Setting.Bool("space", t("Spacja", "Space bar"), true));
            pressed = add(new Setting.Color("pressed", t("Kolor wciśnięcia", "Pressed color"), 0xFFA855F7));
        }

        private void key(GuiGraphics g, int i, String label, boolean down, int x, int y, int kw, int kh) {
            anim[i] = Draw.approach(anim[i], down ? 1f : 0f, 0.35f);
            int bg = Draw.lerp(0x70000000, Draw.withAlpha(pressed.argb(), 0xD0), anim[i]);
            Draw.round(g, x, y, kw, kh, 3, bg);
            Draw.centered(g, label, x + kw / 2, y + (kh - 8) / 2, Draw.lerp(textColor.argb(), 0xFFFFFFFF, anim[i]));
        }

        @Override
        public void draw(GuiGraphics g, boolean editor) {
            var o = mc().options;
            int k = 22, gap = 2;
            key(g, 0, o.keyUp.getTranslatedKeyMessage().getString(), o.keyUp.isDown(), k + gap, 0, k, k);
            key(g, 1, o.keyLeft.getTranslatedKeyMessage().getString(), o.keyLeft.isDown(), 0, k + gap, k, k);
            key(g, 2, o.keyDown.getTranslatedKeyMessage().getString(), o.keyDown.isDown(), k + gap, k + gap, k, k);
            key(g, 3, o.keyRight.getTranslatedKeyMessage().getString(), o.keyRight.isDown(), (k + gap) * 2, k + gap, k, k);
            int yy = (k + gap) * 2;
            int full = k * 3 + gap * 2;
            if (mouse.on()) {
                int mw = (full - gap) / 2;
                key(g, 4, "LMB " + Stats.cps(0), o.keyAttack.isDown(), 0, yy, mw, 16);
                key(g, 5, "RMB " + Stats.cps(1), o.keyUse.isDown(), mw + gap, yy, full - mw - gap, 16);
                yy += 16 + gap;
            }
            if (space.on()) {
                key(g, 6, "▬▬▬", o.keyJump.isDown(), 0, yy, full, 11);
                yy += 11;
            } else yy -= gap;
            w = full;
            h = yy;
        }
    }

    public static class ArmorHud extends HudModule {
        public final Setting.Bool horizontal;
        public final Setting.Bool hand;
        public final Setting.Choice durability;

        ArmorHud() {
            super("armor", "armor", t("Stan zbroi", "Armor status"), "Armor status", "Zbroja i trzymany przedmiot z wytrzymałością.", "Armor and held item with durability.", true, 0.93, 0.60);
            horizontal = add(new Setting.Bool("horizontal", t("Poziomo", "Horizontal"), false));
            hand = add(new Setting.Bool("hand", t("Przedmiot w ręce", "Held item"), true));
            durability = add(new Setting.Choice("durability", t("Wytrzymałość", "Durability"), 1, t("Ukryj", "Hide"), t("Liczba", "Number"), t("Procent", "Percent")));
        }

        @Override
        public void draw(GuiGraphics g, boolean editor) {
            var p = mc().player;
            List<ItemStack> items = new ArrayList<>();
            if (p == null) {
                items.add(new ItemStack(Items.DIAMOND_HELMET));
                items.add(new ItemStack(Items.DIAMOND_CHESTPLATE));
                items.add(new ItemStack(Items.DIAMOND_LEGGINGS));
                items.add(new ItemStack(Items.DIAMOND_BOOTS));
                items.add(new ItemStack(Items.DIAMOND_SWORD));
            } else {
                for (EquipmentSlot s : new EquipmentSlot[]{EquipmentSlot.HEAD, EquipmentSlot.CHEST, EquipmentSlot.LEGS, EquipmentSlot.FEET}) {
                    ItemStack st = p.getItemBySlot(s);
                    if (!st.isEmpty()) items.add(st);
                }
                if (hand.on() && !p.getMainHandItem().isEmpty()) items.add(p.getMainHandItem());
            }
            if (items.isEmpty() && editor) items.add(new ItemStack(Items.IRON_CHESTPLATE));
            int pad = background.on() ? 3 : 0;
            int cx = pad, cy = pad, maxW = 0;
            for (ItemStack st : items) {
                g.renderItem(st, cx, cy);
                String d = "";
                if (st.isDamageableItem() && durability.index() > 0) {
                    int left = st.getMaxDamage() - st.getDamageValue();
                    d = durability.index() == 1 ? String.valueOf(left) : (left * 100 / Math.max(1, st.getMaxDamage())) + "%";
                    float frac = left / (float) Math.max(1, st.getMaxDamage());
                    int col = frac > 0.5f ? 0xFF4ADE80 : frac > 0.2f ? 0xFFFACC15 : 0xFFF43F5E;
                    if (horizontal.on()) Draw.textShadow(g, d, cx + 8 - Draw.width(d) / 2, cy + 17, col);
                    else Draw.textShadow(g, d, cx + 19, cy + 4, col);
                } else if (st.getCount() > 1) {
                    d = String.valueOf(st.getCount());
                    Draw.textShadow(g, d, horizontal.on() ? cx + 8 - Draw.width(d) / 2 : cx + 19, horizontal.on() ? cy + 17 : cy + 4, textColor.argb());
                }
                if (horizontal.on()) cx += 20;
                else {
                    maxW = Math.max(maxW, 19 + Draw.width(d));
                    cy += 17;
                }
            }
            if (horizontal.on()) {
                w = cx - 4 + pad * 2;
                h = 26 + pad;
            } else {
                w = maxW + pad * 2;
                h = cy + pad - 1;
            }
            if (background.on()) {
                // background drawn after measuring would cover items; draw a subtle underline instead
                g.fill(0, h - 1, w, h, 0x40FFFFFF);
            }
        }
    }

    public static class PotionsHud extends HudModule {
        PotionsHud() {
            super("potions", "potions", t("Efekty mikstur", "Potion effects"), "Potion effects", "Aktywne efekty z czasem trwania.", "Active effects with time left.", true, 0.82, 0.30);
        }

        private static String roman(int n) {
            return switch (n) { case 1 -> "I"; case 2 -> "II"; case 3 -> "III"; case 4 -> "IV"; case 5 -> "V"; default -> String.valueOf(n); };
        }

        @Override
        public void draw(GuiGraphics g, boolean editor) {
            List<String[]> rows = new ArrayList<>();
            var p = mc().player;
            if (p != null) {
                for (MobEffectInstance e : p.getActiveEffects()) {
                    String name = e.getEffect().value().getDisplayName().getString() + (e.getAmplifier() > 0 ? " " + roman(e.getAmplifier() + 1) : "");
                    String time;
                    if (e.isInfiniteDuration()) time = "∞";
                    else {
                        int s = e.getDuration() / 20;
                        time = String.format("%d:%02d", s / 60, s % 60);
                    }
                    rows.add(new String[]{name, time, String.valueOf(e.getDuration())});
                }
            }
            if (rows.isEmpty() && editor) {
                rows.add(new String[]{t("Szybkość II", "Speed II"), "2:45", "9999"});
                rows.add(new String[]{t("Siła", "Strength"), "0:58", "9999"});
            }
            int pad = background.on() ? 5 : 0;
            int tw = 0;
            for (String[] r : rows) tw = Math.max(tw, Draw.width(r[0] + "  " + r[1]));
            w = Math.max(10, tw + pad * 2);
            h = Math.max(10, rows.size() * 11 + pad * 2 - 2);
            if (rows.isEmpty()) return;
            panel(this, g, w, h);
            for (int i = 0; i < rows.size(); i++) {
                String[] r = rows.get(i);
                boolean blink = Integer.parseInt(r[2]) < 200 && (System.currentTimeMillis() / 400) % 2 == 0;
                Draw.textShadow(g, r[0], pad, pad + i * 11, textColor.argb());
                Draw.textShadow(g, r[1], w - pad - Draw.width(r[1]), pad + i * 11, blink ? 0xFFF43F5E : Draw.MUTED);
            }
        }
    }
}
