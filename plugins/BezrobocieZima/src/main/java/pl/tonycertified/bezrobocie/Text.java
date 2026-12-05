package pl.tonycertified.bezrobocie;

import net.kyori.adventure.text.Component;
import net.kyori.adventure.text.format.NamedTextColor;
import net.kyori.adventure.text.format.TextColor;
import net.kyori.adventure.text.format.TextDecoration;

/** Małe helpery do tekstu (Adventure). */
final class Text {
    private Text() {}

    static final Component PREFIX = Component.text("[", NamedTextColor.DARK_GRAY)
            .append(Component.text("Pośredniak", TextColor.color(0xE4AE39)))
            .append(Component.text("] ", NamedTextColor.DARK_GRAY));

    /** Tekst bez domyślnej kursywy (nazwy i lore itemów). */
    static Component plain(String s, TextColor color) {
        return Component.text(s, color).decoration(TextDecoration.ITALIC, false);
    }

    static Component bold(String s, TextColor color) {
        return plain(s, color).decoration(TextDecoration.BOLD, true);
    }

    static Component msg(String s, TextColor color) {
        return PREFIX.append(Component.text(s, color));
    }

    /** 5h 12m / 3m 4s itd. */
    static String duration(long ms) {
        long s = Math.max(0, ms / 1000);
        long d = s / 86400, h = (s % 86400) / 3600, m = (s % 3600) / 60, sec = s % 60;
        if (d > 0) return d + "d " + h + "h";
        if (h > 0) return h + "h " + m + "m";
        if (m > 0) return m + "m " + sec + "s";
        return sec + "s";
    }
}
