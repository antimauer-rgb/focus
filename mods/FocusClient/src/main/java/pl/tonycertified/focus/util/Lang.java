package pl.tonycertified.focus.util;

import net.minecraft.client.Minecraft;

/** Tiny PL/EN switch: Polish unless the game language is not Polish. */
public final class Lang {
    private Lang() {}

    public static boolean pl() {
        try {
            String code = Minecraft.getInstance().options.languageCode;
            return code == null || code.startsWith("pl");
        } catch (Throwable t) {
            return true;
        }
    }

    public static String t(String pl, String en) { return pl() ? pl : en; }
}
