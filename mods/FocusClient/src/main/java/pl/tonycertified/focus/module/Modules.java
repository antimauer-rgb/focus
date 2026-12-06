package pl.tonycertified.focus.module;

import pl.tonycertified.focus.module.hud.HudElements;
import pl.tonycertified.focus.util.Lang;

import java.util.ArrayList;
import java.util.List;

/** Registry of every Focus Client module and its settings. */
public final class Modules {
    private Modules() {}

    public static final List<Module> ALL = new ArrayList<>();
    public static final List<HudModule> HUD = new ArrayList<>();

    private static <M extends Module> M reg(M m) {
        ALL.add(m);
        if (m instanceof HudModule h) HUD.add(h);
        return m;
    }

    private static String t(String pl, String en) { return Lang.t(pl, en); }

    // ---------------- Visual ----------------
    public static final Module MOTION_BLUR = reg(new Module("motion_blur", "motion_blur", Category.VISUAL,
            "Motion Blur", "Motion Blur", "Płynne rozmycie ruchu kamery, od subtelnego do kinowego.", "Smooth camera motion blur, subtle to cinematic.", false)).accent(0xFF818CF8);
    public static final Setting.Slider BLUR_STRENGTH = MOTION_BLUR.add(new Setting.Slider("strength", t("Siła", "Strength"), 5, 1, 10, 1, ""));

    public static final Module OLD_ANIM = reg(new Module("old_anim", "old_anim", Category.VISUAL,
            "Animacje 1.7", "1.7 Animations", "Blockhit, machanie przy jedzeniu/łuku, bez opadania itemu po ataku.", "Blockhit, swing while using, no attack-cooldown dip.", true)).accent(0xFFF43F5E);
    public static final Setting.Bool ANIM_BLOCKHIT = OLD_ANIM.add(new Setting.Bool("blockhit", t("Blokowanie mieczem (PPM)", "Sword blocking (RMB)"), true));
    public static final Setting.Bool ANIM_SWING_USE = OLD_ANIM.add(new Setting.Bool("swing_use", t("Machanie podczas używania", "Swing while using"), true));
    public static final Setting.Bool ANIM_NO_DIP = OLD_ANIM.add(new Setting.Bool("no_dip", t("Bez opadania po ataku", "No re-equip dip"), true));
    public static final Setting.Bool ANIM_OLD_POS = OLD_ANIM.add(new Setting.Bool("old_pos", t("Stara pozycja przedmiotu", "Old item position"), true));

    public static final Module CROSSHAIR = reg(new Module("crosshair", "crosshair", Category.VISUAL,
            t("Celownik", "Crosshair"), "Crosshair", "Własny celownik + gotowe presety (CS, kropka, okrąg…).", "Custom crosshair + presets (CS, dot, circle…).", true)).accent(0xFF34D399);
    public static final Setting.Choice CH_PRESET = CROSSHAIR.add(new Setting.Choice("preset", "Preset", 0,
            "Focus", "Classic CS", t("Kropka", "Dot"), t("Krzyż + kropka", "Cross + dot"), "T-Shape", t("Okrąg", "Circle"), t("Mały", "Tiny"), t("Własny", "Custom")));
    public static final Setting.Color CH_COLOR = CROSSHAIR.add(new Setting.Color("color", t("Kolor", "Color"), 0xFFFFFFFF));
    public static final Setting.Bool CH_OUTLINE = CROSSHAIR.add(new Setting.Bool("outline", t("Obrys", "Outline"), true));
    public static final Setting.Slider CH_SIZE = CROSSHAIR.add(new Setting.Slider("size", t("Długość", "Length"), 4, 1, 12, 1, "px"));
    public static final Setting.Slider CH_GAP = CROSSHAIR.add(new Setting.Slider("gap", t("Przerwa", "Gap"), 2, 0, 8, 1, "px"));
    public static final Setting.Slider CH_THICK = CROSSHAIR.add(new Setting.Slider("thickness", t("Grubość", "Thickness"), 1, 1, 4, 1, "px"));
    public static final Setting.Bool CH_DOT = CROSSHAIR.add(new Setting.Bool("dot", t("Kropka", "Center dot"), false));
    public static final Setting.Bool CH_DYNAMIC = CROSSHAIR.add(new Setting.Bool("dynamic", t("Kolor przy celowaniu w moba", "Color on entity"), true));
    public static final Setting.Color CH_TARGET = CROSSHAIR.add(new Setting.Color("target_color", t("Kolor na celu", "Target color"), 0xFFF43F5E));

    public static final Module ZOOM = reg(new Module("zoom", "zoom", Category.VISUAL,
            "Zoom", "Zoom", "Przybliżenie pod klawiszem C, kółkiem zmieniasz siłę.", "Zoom on C, scroll to change the level.", true)).accent(0xFF38BDF8);
    public static final Setting.Slider ZOOM_LEVEL = ZOOM.add(new Setting.Slider("level", t("Przybliżenie", "Zoom level"), 4, 2, 10, 0.5, "x"));
    public static final Setting.Bool ZOOM_SMOOTH = ZOOM.add(new Setting.Bool("smooth", t("Płynna animacja", "Smooth animation"), true));
    public static final Setting.Bool ZOOM_SCROLL = ZOOM.add(new Setting.Bool("scroll", t("Kółko myszy zmienia zoom", "Scroll changes zoom"), true));
    public static final Setting.Bool ZOOM_CINEMATIC = ZOOM.add(new Setting.Bool("cinematic", t("Kamera kinowa podczas zoomu", "Cinematic camera while zoomed"), false));

    public static final Module FREELOOK = reg(new Module("freelook", "freelook", Category.VISUAL,
            "Freelook", "Freelook", "Rozglądaj się w 3. osobie bez obracania postaci (lewy Alt).", "Look around in 3rd person without turning (Left Alt).", true)).accent(0xFFE879F9);
    public static final Setting.Bool FREELOOK_TOGGLE = FREELOOK.add(new Setting.Bool("toggle", t("Przełączanie zamiast trzymania", "Toggle instead of hold"), false));
    public static final Setting.Bool FREELOOK_INVERT = FREELOOK.add(new Setting.Bool("invert", t("Odwróć oś Y", "Invert Y"), false));

    public static final Module TIME = reg(new Module("time", "time", Category.VISUAL,
            t("Zmiana czasu", "Time Changer"), "Time Changer", "Ustaw własną porę dnia (tylko u Ciebie).", "Set your own time of day (client-side).", false)).accent(0xFFF59E0B);
    public static final Setting.Slider TIME_VALUE = TIME.add(new Setting.Slider("time", t("Godzina", "Hour"), 12, 0, 24, 0.5, ":00"));
    public static final Setting.Bool TIME_CYCLE = TIME.add(new Setting.Bool("cycle", t("Szybki cykl dnia", "Fast day cycle"), false));

    public static final Module FULLBRIGHT = reg(new Module("fullbright", "fullbright", Category.VISUAL,
            "Fullbright", "Fullbright", "Pełna jasność w jaskiniach i nocą.", "Full brightness in caves and at night.", false)).accent(0xFFFDE047);

    public static final Module WEATHER = reg(new Module("weather", "weather", Category.VISUAL,
            t("Czysta pogoda", "Clear Weather"), "Clear Weather", "Ukrywa deszcz i burzę po Twojej stronie.", "Hides rain and thunder client-side.", false)).accent(0xFF7DD3FC);

    public static final Module FOV = reg(new Module("fov", "compass", Category.VISUAL,
            t("Zmiana FOV", "FOV Changer"), "FOV Changer", "Własne pole widzenia (także powyżej 110) i opcjonalnie bez efektu FOV przy sprincie.", "Custom field of view (beyond 110 too), optionally without the sprint FOV effect.", false)).accent(0xFF38BDF8);
    public static final Setting.Slider FOV_VALUE = FOV.add(new Setting.Slider("fov", "FOV", 90, 30, 150, 1, "°"));
    public static final Setting.Bool FOV_STATIC = FOV.add(new Setting.Bool("static", t("Stałe FOV (bez efektu sprintu/łuku)", "Static FOV (no sprint/bow effect)"), false));

    public static final Module NO_BOB = reg(new Module("nobob", "speed", Category.VISUAL,
            t("Bez bujania kamery", "No View Bobbing"), "No View Bobbing", "Kamera i ręka nie bujają się podczas chodzenia.", "Camera and hand don't bob while walking.", false)).accent(0xFF34D399);

    public static final Module NO_HURT_CAM = reg(new Module("nohurtcam", "nohurtcam", Category.VISUAL,
            "No Hurt Cam", "No Hurt Cam", "Kamera nie trzęsie się po otrzymaniu obrażeń.", "No camera shake when you take damage.", true)).accent(0xFFFB7185);

    // ---------------- Gameplay ----------------
    public static final Module TOGGLE_SPRINT = reg(new Module("togglesprint", "togglesprint", Category.GAMEPLAY,
            "Toggle Sprint", "Toggle Sprint", "Zawsze sprintujesz, idąc do przodu.", "Always sprint while moving forward.", true)).accent(0xFF4ADE80);
    public static final Setting.Bool SPRINT_HUD = TOGGLE_SPRINT.add(new Setting.Bool("show", t("Pokaż status na HUD", "Show status on HUD"), false));

    // ---------------- Client ----------------
    public static final Module MUSIC = reg(new Module("music", "music", Category.CLIENT,
            t("Muzyka (Spotify)", "Music (Spotify)"), "Music (Spotify)", "Odtwarzacz Spotify w grze — ta sama muzyka co w aplikacji Focus, nigdy dwie naraz.", "Spotify player in game — the same playback as the Focus app, never two at once.", true)).accent(0xFF1ED760);
    public static final Setting.Bool MUSIC_HANDOFF = MUSIC.add(new Setting.Bool("handoff", t("Po minimalizacji gry oddaj muzykę do aplikacji (cofnij kilka sekund)", "On minimise, hand music back to the app (rewind a few seconds)"), true));

    public static final Module MENU = reg(new Module("menu", "menu", Category.CLIENT,
            t("Menu główne Focus", "Focus main menu"), "Focus main menu", "Animowane menu główne z logo Focus.", "Animated main menu with the Focus logo.", true)).accent(0xFFA855F7);
    public static final Setting.Choice MENU_LAYOUT = MENU.add(new Setting.Choice("layout", t("Układ przycisków", "Button layout"), 0, t("Środek", "Center"), t("Lewa kolumna", "Left column")));
    public static final Setting.Choice MENU_STYLE = MENU.add(new Setting.Choice("style", t("Styl przycisków", "Button style"), 0, "Glass", "Neon", t("Pełne", "Solid"), "Minimal"));
    public static final Setting.Color MENU_ACCENT = MENU.add(new Setting.Color("accent", t("Akcent", "Accent"), 0xFFA855F7));
    public static final Setting.Bool MENU_PARTICLES = MENU.add(new Setting.Bool("particles", t("Cząsteczki", "Particles"), true));
    public static final Setting.Bool MENU_PARALLAX = MENU.add(new Setting.Bool("parallax", t("Paralaksa tła", "Background parallax"), true));
    public static final Setting.Choice MENU_BG = MENU.add(new Setting.Choice("background", t("Tło", "Background"), 0, t("Focus (wideo)", "Focus (video)"), t("Własne (folder)", "Custom (folder)"), t("Panorama vanilla", "Vanilla panorama")));

    public static final Setting.Bool MENU_BTN_REALMS = MENU.add(new Setting.Bool("btn_realms", t("Przycisk Realms", "Realms button"), false));
    public static final Setting.Bool MENU_BTN_MODS = MENU.add(new Setting.Bool("btn_mods", t("Przycisk Mody Focus", "Focus Mods button"), true));
    public static final Setting.Bool MENU_BTN_QUICK = MENU.add(new Setting.Bool("btn_quick", t("Przycisk szybkiego dołączenia", "Quick join button"), false));
    public static final Setting.Text MENU_QUICK_IP = MENU.add(new Setting.Text("quick_ip", t("Adres szybkiego dołączenia", "Quick join address"), "localhost", 64));
    public static final Setting.Slider MENU_BTN_WIDTH = MENU.add(new Setting.Slider("btn_width", t("Szerokość przycisków", "Button width"), 200, 140, 280, 10, "px"));
    public static final Setting.Bool MENU_CLOCK = MENU.add(new Setting.Bool("clock", t("Zegar w menu", "Clock in menu"), true));

    public static final Module UI = reg(new Module("ui", "palette", Category.CLIENT,
            t("Wygląd klienta", "Client look"), "Client look", "Kolory menu modów, rozmycie tła, animacje.", "Mod menu colors, background blur, animations.", true)).accent(0xFF38BDF8);
    public static final Setting.Color UI_ACCENT = UI.add(new Setting.Color("accent", t("Akcent", "Accent"), 0xFFA855F7));
    public static final Setting.Bool UI_BLUR = UI.add(new Setting.Bool("blur", t("Rozmycie tła", "Background blur"), true));
    public static final Setting.Bool UI_ANIM = UI.add(new Setting.Bool("anim", t("Animacje", "Animations"), true));

    static {
        HudElements.register();
    }

    public static HudModule hud(HudModule m) {
        return reg(m);
    }

    public static Module byId(String id) {
        for (Module m : ALL) if (m.id.equals(id)) return m;
        return null;
    }
}
