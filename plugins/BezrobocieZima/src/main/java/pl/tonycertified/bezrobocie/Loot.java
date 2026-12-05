package pl.tonycertified.bezrobocie;

import net.kyori.adventure.text.Component;
import net.kyori.adventure.text.format.NamedTextColor;
import org.bukkit.Color;
import org.bukkit.Material;
import org.bukkit.enchantments.Enchantment;
import org.bukkit.inventory.ItemFlag;
import org.bukkit.inventory.ItemStack;
import org.bukkit.inventory.meta.EnchantmentStorageMeta;
import org.bukkit.inventory.meta.ItemMeta;
import org.bukkit.inventory.meta.LeatherArmorMeta;

import java.util.ArrayList;
import java.util.EnumMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ThreadLocalRandom;
import java.util.function.Supplier;

/** Tabela dropu zasiłku: 5 tierów, po kilka itemów w każdym. */
final class Loot {
    record Drop(Tier tier, ItemStack item) {}

    private final BezrobocieZima plugin;
    private final Map<Tier, List<Supplier<ItemStack>>> table = new EnumMap<>(Tier.class);

    Loot(BezrobocieZima plugin) {
        this.plugin = plugin;
        add(Tier.SZARY,
                () -> named(Material.PAPER, 1, "Wniosek Odrzucony", Tier.SZARY,
                        "Decyzja: ODMOWA", "Powód: brak pieczątki z pieczątką."),
                () -> new ItemStack(Material.STICK, rnd(8, 16)),
                () -> new ItemStack(Material.ROTTEN_FLESH, rnd(6, 12)),
                () -> named(Material.POISONOUS_POTATO, rnd(3, 6), "Zmarznięty Kartofel", Tier.SZARY,
                        "Leżał na balkonie od listopada."));
        add(Tier.NIEBIESKI,
                () -> new ItemStack(Material.BAKED_POTATO, rnd(8, 16)),
                () -> new ItemStack(Material.COAL, rnd(12, 24)),
                () -> new ItemStack(Material.SPRUCE_LOG, rnd(16, 32)),
                () -> {
                    ItemStack it = named(Material.IRON_PICKAXE, 1, "Służbowy Kilof", Tier.NIEBIESKI,
                            "Własność Urzędu Pracy.", "Zwrócić po sezonie (nikt nie zwraca).");
                    ItemMeta m = it.getItemMeta();
                    m.addEnchant(Enchantment.EFFICIENCY, 2, true);
                    m.addEnchant(Enchantment.UNBREAKING, 1, true);
                    it.setItemMeta(m);
                    return it;
                });
        add(Tier.FIOLETOWY,
                () -> new ItemStack(Material.IRON_INGOT, rnd(8, 16)),
                () -> new ItemStack(Material.GOLDEN_APPLE, rnd(2, 4)),
                () -> new ItemStack(Material.EXPERIENCE_BOTTLE, rnd(16, 32)),
                () -> {
                    ItemStack it = named(Material.LEATHER_CHESTPLATE, 1, "Ciepła Kurtka na mróz", Tier.FIOLETOWY,
                            "Pachnie lumpeksem, ale grzeje.", "Odporna na polską zimę.");
                    LeatherArmorMeta m = (LeatherArmorMeta) it.getItemMeta();
                    m.setColor(Color.fromRGB(0x6B2E1F));
                    m.addEnchant(Enchantment.PROTECTION, 3, true);
                    m.addEnchant(Enchantment.UNBREAKING, 2, true);
                    m.addItemFlags(ItemFlag.HIDE_DYE);
                    it.setItemMeta(m);
                    return it;
                });
        add(Tier.CZERWONY,
                () -> new ItemStack(Material.DIAMOND, rnd(3, 6)),
                () -> {
                    ItemStack it = new ItemStack(Material.ENCHANTED_BOOK);
                    EnchantmentStorageMeta m = (EnchantmentStorageMeta) it.getItemMeta();
                    m.addStoredEnchant(Enchantment.EFFICIENCY, 4, true);
                    it.setItemMeta(m);
                    return it;
                },
                () -> new ItemStack(Material.ENDER_PEARL, rnd(4, 8)));
        add(Tier.ZLOTY, () -> MultiSportCard.create(plugin, MultiSportCard.validityHours(plugin)));
    }

    @SafeVarargs
    private void add(Tier tier, Supplier<ItemStack>... items) {
        table.put(tier, new ArrayList<>(List.of(items)));
    }

    /** Losuje tier wg wag z config.yml (domyślnie 45/35/14/4.5/1.5). */
    Tier rollTier() {
        double total = 0;
        double[] w = new double[Tier.values().length];
        for (Tier t : Tier.values()) {
            w[t.ordinal()] = Math.max(0, plugin.getConfig().getDouble("szanse." + t.configKey, defaultWeight(t)));
            total += w[t.ordinal()];
        }
        double r = ThreadLocalRandom.current().nextDouble() * total;
        for (Tier t : Tier.values()) {
            r -= w[t.ordinal()];
            if (r < 0) return t;
        }
        return Tier.SZARY;
    }

    static double defaultWeight(Tier t) {
        return switch (t) {
            case SZARY -> 45.0;
            case NIEBIESKI -> 35.0;
            case FIOLETOWY -> 14.0;
            case CZERWONY -> 4.5;
            case ZLOTY -> 1.5;
        };
    }

    Drop roll() {
        Tier t = rollTier();
        return new Drop(t, make(t));
    }

    ItemStack make(Tier t) {
        List<Supplier<ItemStack>> l = table.get(t);
        return l.get(ThreadLocalRandom.current().nextInt(l.size())).get();
    }

    /** Item tylko do wyświetlania na taśmie (nie da się go wyjąć z GUI). */
    ItemStack display(Tier t) {
        if (t == Tier.ZLOTY) {
            return named(Material.PAPER, 1, "Karta MultiSport", Tier.ZLOTY, "Wejściówka do Opuszczonego Metra");
        }
        return make(t);
    }

    static int rnd(int min, int max) {
        return ThreadLocalRandom.current().nextInt(min, max + 1);
    }

    static ItemStack named(Material mat, int amount, String name, Tier tier, String... lore) {
        ItemStack it = new ItemStack(mat, amount);
        ItemMeta m = it.getItemMeta();
        m.displayName(Text.plain(name, tier.color));
        List<Component> l = new ArrayList<>();
        for (String s : lore) l.add(Text.plain(s, NamedTextColor.GRAY));
        l.add(Component.empty());
        l.add(Text.plain("Tier: " + tier.label, tier.color));
        m.lore(l);
        it.setItemMeta(m);
        return it;
    }
}
