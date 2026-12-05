package pl.tonycertified.focus.module;

import pl.tonycertified.focus.util.Lang;

public enum Category {
    HUD("hud", "HUD", "HUD"),
    VISUAL("visual", "Wizualne", "Visual"),
    GAMEPLAY("gameplay", "Rozgrywka", "Gameplay"),
    CLIENT("focus", "Klient", "Client");

    public final String icon;
    private final String pl, en;

    Category(String icon, String pl, String en) {
        this.icon = icon;
        this.pl = pl;
        this.en = en;
    }

    public String label() { return Lang.t(pl, en); }
}
