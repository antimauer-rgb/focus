package pl.tonycertified.bezrobocie;

import net.kyori.adventure.text.Component;
import net.kyori.adventure.text.format.NamedTextColor;
import net.kyori.adventure.text.format.TextColor;
import org.bukkit.Material;
import org.bukkit.entity.Player;
import org.bukkit.inventory.ItemFlag;
import org.bukkit.inventory.ItemStack;
import org.bukkit.inventory.meta.ItemMeta;
import org.bukkit.persistence.PersistentDataContainer;
import org.bukkit.persistence.PersistentDataType;

import java.time.Instant;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.UUID;

/**
 * Karta MultiSport. Ważność to timestamp {@code expires_at} (epoch ms) zapisany w PersistentDataContainer —
 * zmiana nazwy w kowadle albo podróbka z kartki nie ma tego klucza, więc nie przejdzie przez bramki.
 */
final class MultiSportCard {
    private MultiSportCard() {}

    static final TextColor GOLD = TextColor.color(0xE4AE39);
    private static final DateTimeFormatter FMT = DateTimeFormatter.ofPattern("dd.MM.yyyy HH:mm").withZone(ZoneId.systemDefault());

    static double validityHours(BezrobocieZima plugin) {
        return plugin.getConfig().getDouble("karta-godziny", 72);
    }

    static ItemStack create(BezrobocieZima plugin, double hours) {
        long expires = System.currentTimeMillis() + (long) (hours * 3_600_000L);
        ItemStack it = new ItemStack(Material.PAPER);
        ItemMeta m = it.getItemMeta();
        m.displayName(Text.bold("Karta MultiSport", GOLD));
        m.lore(List.of(
                Text.plain("Imienna karta sportowa od Pośredniaka", NamedTextColor.GRAY),
                Text.plain("Wstęp: Opuszczone Metro (expiarka)", NamedTextColor.GRAY),
                Component.empty(),
                Text.plain("Ważna do: " + FMT.format(Instant.ofEpochMilli(expires)), NamedTextColor.GREEN),
                Text.plain("Czas rzeczywisty — po wygaśnięciu bramki Cię nie wpuszczą.", NamedTextColor.DARK_GRAY),
                Component.empty(),
                Text.plain("Tier: Złoty", GOLD)));
        m.setEnchantmentGlintOverride(true);
        m.addItemFlags(ItemFlag.HIDE_ENCHANTS, ItemFlag.HIDE_ATTRIBUTES);
        PersistentDataContainer pdc = m.getPersistentDataContainer();
        pdc.set(plugin.cardExpiresKey(), PersistentDataType.LONG, expires);
        pdc.set(plugin.cardIdKey(), PersistentDataType.STRING, UUID.randomUUID().toString());
        it.setItemMeta(m);
        return it;
    }

    /** Timestamp wygaśnięcia albo -1, jeśli to nie jest prawdziwa karta. */
    static long expiresAt(BezrobocieZima plugin, ItemStack it) {
        if (it == null || it.getType() != Material.PAPER || !it.hasItemMeta()) return -1;
        Long v = it.getItemMeta().getPersistentDataContainer().get(plugin.cardExpiresKey(), PersistentDataType.LONG);
        return v == null ? -1 : v;
    }

    static boolean isCard(BezrobocieZima plugin, ItemStack it) {
        return expiresAt(plugin, it) >= 0;
    }

    /** Najpóźniej wygasająca ważna karta w EQ gracza (ms do końca), albo 0 gdy brak. */
    static long bestRemaining(BezrobocieZima plugin, Player p) {
        long now = System.currentTimeMillis();
        long best = 0;
        for (ItemStack it : p.getInventory().getContents()) {
            long e = expiresAt(plugin, it);
            if (e > now) best = Math.max(best, e - now);
        }
        return best;
    }

    static boolean hasValid(BezrobocieZima plugin, Player p) {
        return bestRemaining(plugin, p) > 0;
    }
}
