package pl.bezrobocie.core.utils;

import io.papermc.paper.registry.RegistryAccess;
import io.papermc.paper.registry.RegistryKey;
import net.kyori.adventure.text.Component;
import org.bukkit.Material;
import org.bukkit.NamespacedKey;
import org.bukkit.configuration.ConfigurationSection;
import org.bukkit.enchantments.Enchantment;
import org.bukkit.inventory.Inventory;
import org.bukkit.inventory.ItemStack;
import org.bukkit.inventory.meta.ItemMeta;

import java.util.ArrayList;
import java.util.Base64;
import java.util.List;

public final class Items {
    private Items() {}

    public static ItemStack of(Material m, String name, String... lore) {
        ItemStack it = new ItemStack(m);
        ItemMeta meta = it.getItemMeta();
        if (name != null) meta.displayName(Msg.item(name));
        if (lore.length > 0) {
            List<Component> l = new ArrayList<>();
            for (String s : lore) l.add(Msg.item(s));
            meta.lore(l);
        }
        meta.addItemFlags(org.bukkit.inventory.ItemFlag.values());
        it.setItemMeta(meta);
        return it;
    }

    public static ItemStack glass(Material m) {
        ItemStack it = new ItemStack(m);
        ItemMeta meta = it.getItemMeta();
        meta.displayName(Component.empty());
        meta.setHideTooltip(true);
        it.setItemMeta(meta);
        return it;
    }

    /** Builds an item from a config section: material, amount, name, lore, enchants, glow. */
    public static ItemStack fromConfig(ConfigurationSection s) {
        Material m = Material.matchMaterial(s.getString("material", "STONE"));
        if (m == null) m = Material.STONE;
        ItemStack it = new ItemStack(m, Math.max(1, s.getInt("amount", 1)));
        ItemMeta meta = it.getItemMeta();
        if (meta == null) return it;
        if (s.isString("name")) meta.displayName(Msg.item(s.getString("name")));
        if (s.isList("lore")) {
            List<Component> l = new ArrayList<>();
            for (String line : s.getStringList("lore")) l.add(Msg.item(line));
            meta.lore(l);
        }
        ConfigurationSection ench = s.getConfigurationSection("enchants");
        if (ench != null) {
            var reg = RegistryAccess.registryAccess().getRegistry(RegistryKey.ENCHANTMENT);
            for (String k : ench.getKeys(false)) {
                Enchantment e = reg.get(NamespacedKey.minecraft(k.toLowerCase()));
                if (e != null) meta.addEnchant(e, ench.getInt(k), true);
            }
        }
        if (s.getBoolean("glow")) meta.setEnchantmentGlintOverride(true);
        it.setItemMeta(meta);
        return it;
    }

    public static String toBase64(ItemStack it) {
        return Base64.getEncoder().encodeToString(it.serializeAsBytes());
    }

    public static ItemStack fromBase64(String s) {
        return ItemStack.deserializeBytes(Base64.getDecoder().decode(s));
    }

    public static Component name(ItemStack it) {
        ItemMeta meta = it.getItemMeta();
        Component base = meta != null && meta.hasDisplayName() ? meta.displayName() : Component.translatable(it.translationKey());
        return it.getAmount() > 1 ? Component.text(it.getAmount() + "x ").append(base) : base;
    }

    public static String plainName(ItemStack it) {
        return Msg.plain(name(it));
    }

    /** How many of this item still fit into the inventory's storage slots. */
    public static int spaceFor(Inventory inv, ItemStack item) {
        int max = item.getMaxStackSize(), free = 0;
        for (ItemStack s : inv.getStorageContents()) {
            if (s == null || s.getType().isAir()) free += max;
            else if (s.isSimilar(item)) free += Math.max(0, max - s.getAmount());
        }
        return free;
    }

    public static boolean fits(Inventory inv, ItemStack item) {
        return spaceFor(inv, item) >= item.getAmount();
    }

    /** Counts plain (no custom meta) items of a material. */
    public static int count(Inventory inv, Material m) {
        int n = 0;
        ItemStack plain = new ItemStack(m);
        for (ItemStack s : inv.getStorageContents()) if (s != null && s.isSimilar(plain)) n += s.getAmount();
        return n;
    }

    public static void remove(Inventory inv, Material m, int amount) {
        ItemStack plain = new ItemStack(m);
        ItemStack[] c = inv.getStorageContents();
        for (int i = 0; i < c.length && amount > 0; i++) {
            if (c[i] != null && c[i].isSimilar(plain)) {
                int take = Math.min(amount, c[i].getAmount());
                c[i].setAmount(c[i].getAmount() - take);
                if (c[i].getAmount() <= 0) c[i] = null;
                amount -= take;
            }
        }
        inv.setStorageContents(c);
    }

    /** Splits an amount of a material into max-size stacks. */
    public static List<ItemStack> stacks(Material m, int amount) {
        List<ItemStack> out = new ArrayList<>();
        int max = m.getMaxStackSize();
        while (amount > 0) {
            int n = Math.min(max, amount);
            out.add(new ItemStack(m, n));
            amount -= n;
        }
        return out;
    }
}
