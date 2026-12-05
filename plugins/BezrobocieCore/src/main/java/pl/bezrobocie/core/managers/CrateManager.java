package pl.bezrobocie.core.managers;

import org.bukkit.Bukkit;
import org.bukkit.Location;
import org.bukkit.Material;
import org.bukkit.NamespacedKey;
import org.bukkit.Sound;
import org.bukkit.block.Block;
import org.bukkit.configuration.ConfigurationSection;
import org.bukkit.entity.Player;
import org.bukkit.inventory.ItemStack;
import org.bukkit.inventory.meta.ItemMeta;
import org.bukkit.persistence.PersistentDataType;
import org.bukkit.scheduler.BukkitRunnable;
import pl.bezrobocie.core.BezrobocieCore;
import pl.bezrobocie.core.gui.Menu;
import pl.bezrobocie.core.utils.Items;
import pl.bezrobocie.core.utils.Msg;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ThreadLocalRandom;

/** Key-based crates with a spinning GUI animation and a pending-rewards queue for full inventories. */
public final class CrateManager {
    public final NamespacedKey keyTag;

    public record Reward(String id, double chance, ItemStack item, ItemStack display, List<String> commands, String name) {}

    public record Crate(String id, String display, ItemStack key, List<Reward> rewards, double total) {}

    private final BezrobocieCore plugin;
    private final Map<String, Crate> crates = new LinkedHashMap<>();
    private final Map<String, String> blocks = new HashMap<>(); // "world;x;y;z" -> crate id
    private final Set<UUID> opening = ConcurrentHashMap.newKeySet();

    public CrateManager(BezrobocieCore plugin) {
        this.plugin = plugin;
        this.keyTag = new NamespacedKey(plugin, "crate_key");
        reload();
    }

    public void reload() {
        crates.clear();
        blocks.clear();
        var cfg = plugin.cfg("crates.yml");
        ConfigurationSection cs = cfg.getConfigurationSection("crates");
        if (cs != null) for (String id : cs.getKeys(false)) {
            ConfigurationSection c = cs.getConfigurationSection(id);
            if (c == null) continue;
            ItemStack key = c.isConfigurationSection("key") ? Items.fromConfig(c.getConfigurationSection("key")) : new ItemStack(Material.TRIPWIRE_HOOK);
            ItemMeta meta = key.getItemMeta();
            meta.getPersistentDataContainer().set(keyTag, PersistentDataType.STRING, id);
            key.setItemMeta(meta);
            List<Reward> rewards = new ArrayList<>();
            double total = 0;
            ConfigurationSection rs = c.getConfigurationSection("rewards");
            if (rs != null) for (String rid : rs.getKeys(false)) {
                ConfigurationSection r = rs.getConfigurationSection(rid);
                if (r == null) continue;
                double chance = Math.max(0, r.getDouble("chance", 1));
                ItemStack item = r.isConfigurationSection("item") ? Items.fromConfig(r.getConfigurationSection("item")) : null;
                ItemStack display;
                if (item != null) display = item.clone();
                else {
                    Material m = Material.matchMaterial(r.getString("display-material", "CHEST"));
                    display = new ItemStack(m == null ? Material.CHEST : m);
                }
                String name = r.getString("display", null);
                if (name != null) {
                    ItemMeta dm = display.getItemMeta();
                    dm.displayName(Msg.item(name));
                    display.setItemMeta(dm);
                }
                String plainName = name != null ? Msg.plain(Msg.parse(name)) : (item != null ? Items.plainName(item) : rid);
                rewards.add(new Reward(rid, chance, item, display, r.getStringList("commands"), plainName));
                total += chance;
            }
            crates.put(id.toLowerCase(), new Crate(id.toLowerCase(), c.getString("display", id), key, rewards, total));
        }
        ConfigurationSection locs = cfg.getConfigurationSection("locations");
        if (locs != null) for (String k : locs.getKeys(false)) blocks.put(k, locs.getString(k));
    }

    public Map<String, Crate> crates() { return crates; }

    public Crate crate(String id) { return id == null ? null : crates.get(id.toLowerCase()); }

    private static String key(Location l) {
        return l.getWorld().getName() + ";" + l.getBlockX() + ";" + l.getBlockY() + ";" + l.getBlockZ();
    }

    public Crate at(Block b) { return crate(blocks.get(key(b.getLocation()))); }

    public void setBlock(Block b, Crate c) {
        blocks.put(key(b.getLocation()), c.id());
        plugin.cfg("crates.yml").set("locations." + key(b.getLocation()), c.id());
        plugin.saveCfg("crates.yml");
    }

    public boolean removeBlock(Block b) {
        String k = key(b.getLocation());
        if (blocks.remove(k) == null) return false;
        plugin.cfg("crates.yml").set("locations." + k, null);
        plugin.saveCfg("crates.yml");
        return true;
    }

    public ItemStack key(Crate c, int amount) {
        ItemStack k = c.key().clone();
        k.setAmount(amount);
        return k;
    }

    public String keyId(ItemStack it) {
        if (it == null || !it.hasItemMeta()) return null;
        return it.getItemMeta().getPersistentDataContainer().get(keyTag, PersistentDataType.STRING);
    }

    public void giveKeys(Player p, Crate c, int amount) {
        for (ItemStack left : p.getInventory().addItem(key(c, amount)).values()) queuePending(p.getUniqueId(), left);
    }

    private Reward roll(Crate c) {
        double r = ThreadLocalRandom.current().nextDouble() * c.total();
        for (Reward rw : c.rewards()) {
            r -= rw.chance();
            if (r <= 0) return rw;
        }
        return c.rewards().get(c.rewards().size() - 1);
    }

    // ------------------------------------------------------------ preview
    public void preview(Player p, Crate c) {
        int rows = Math.max(1, Math.min(6, (c.rewards().size() + 8) / 9));
        Menu m = new Menu(rows, Msg.item(c.display() + " <dark_gray>— podgląd"));
        int i = 0;
        for (Reward r : c.rewards()) {
            ItemStack d = r.display().clone();
            ItemMeta meta = d.getItemMeta();
            List<net.kyori.adventure.text.Component> lore = meta.hasLore() ? new ArrayList<>(meta.lore()) : new ArrayList<>();
            lore.add(net.kyori.adventure.text.Component.empty());
            lore.add(Msg.item("<gray>Szansa: <white>" + String.format(java.util.Locale.ROOT, "%.2f", r.chance() * 100 / c.total()) + "%"));
            meta.lore(lore);
            d.setItemMeta(meta);
            m.set(i++, d);
        }
        m.open(p);
    }

    // ------------------------------------------------------------ opening
    public void open(Player p, Crate c) {
        if (c.rewards().isEmpty()) return;
        if (!opening.add(p.getUniqueId())) { Msg.send(p, "crates.busy"); return; }
        Reward win = roll(c);
        Msg.send(p, "crates.opening", "crate", Msg.plain(Msg.parse(c.display())));
        Menu menu = new Menu(3, Msg.item(c.display()));
        ItemStack frame = Items.glass(Material.GRAY_STAINED_GLASS_PANE);
        for (int i = 0; i < 27; i++) menu.set(i, frame);
        menu.set(4, Items.of(Material.HOPPER, "<gold>▼"));
        menu.set(22, Items.of(Material.HOPPER, "<gold>▲"));
        int total = Math.max(20, plugin.cfg("crates.yml").getInt("animation-ticks", 60));
        // reel: random rewards, the winner lands in the middle slot (13) on the last step
        List<ItemStack> reel = new ArrayList<>();
        int steps = 28;
        for (int i = 0; i < steps + 9; i++) reel.add(roll(c).display());
        reel.set(steps + 4, win.display());
        boolean[] done = {false};
        menu.onClose(pl -> {
            if (!done[0]) {
                done[0] = true;
                finish(p, c, win);
            }
        });
        menu.open(p);
        new BukkitRunnable() {
            int step = 0, wait = 0, elapsed = 0;
            final Material[] glass = {Material.PURPLE_STAINED_GLASS_PANE, Material.LIGHT_BLUE_STAINED_GLASS_PANE, Material.MAGENTA_STAINED_GLASS_PANE, Material.CYAN_STAINED_GLASS_PANE};

            @Override
            public void run() {
                if (done[0]) { cancel(); return; }
                elapsed++;
                if (wait-- > 0) return;
                for (int i = 0; i < 9; i++) menu.getInventory().setItem(9 + i, reel.get(step + i));
                for (int i : new int[]{0, 1, 2, 3, 5, 6, 7, 8, 18, 19, 20, 21, 23, 24, 25, 26})
                    menu.getInventory().setItem(i, Items.glass(glass[ThreadLocalRandom.current().nextInt(glass.length)]));
                p.playSound(p.getLocation(), Sound.BLOCK_NOTE_BLOCK_HAT, 0.7f, 1.0f + step / (float) steps);
                step++;
                // ease out: the wait between steps grows towards the end
                float progress = step / (float) steps;
                wait = (int) (progress * progress * (total / 10f));
                if (step >= steps) {
                    cancel();
                    done[0] = true;
                    p.playSound(p.getLocation(), Sound.ENTITY_PLAYER_LEVELUP, 1f, 1.2f);
                    Bukkit.getScheduler().runTaskLater(plugin, () -> {
                        finish(p, c, win);
                        if (p.getOpenInventory().getTopInventory().getHolder(false) == menu) p.closeInventory();
                    }, 30L);
                }
            }
        }.runTaskTimer(plugin, 5L, 1L);
    }

    private void finish(Player p, Crate c, Reward win) {
        opening.remove(p.getUniqueId());
        if (win.item() != null) {
            var left = p.getInventory().addItem(win.item().clone());
            if (!left.isEmpty()) {
                left.values().forEach(it -> queuePending(p.getUniqueId(), it));
                Msg.send(p, "crates.pending");
            }
        }
        for (String cmd : win.commands()) Bukkit.dispatchCommand(Bukkit.getConsoleSender(), cmd.replace("{player}", p.getName()));
        String crateName = Msg.plain(Msg.parse(c.display()));
        Msg.send(p, "crates.won", "reward", win.name());
        double pct = win.chance() * 100 / c.total();
        if (pct <= plugin.cfg("crates.yml").getDouble("broadcast-rare-chance", 5.0)) {
            Bukkit.getOnlinePlayers().forEach(o -> Msg.send(o, "crates.won-broadcast", "player", p.getName(), "reward", win.name(), "crate", crateName));
        }
    }

    // ------------------------------------------------------------ pending rewards
    public void queuePending(UUID owner, ItemStack item) {
        plugin.db().update("INSERT INTO pending_rewards (owner, item, created) VALUES (?, ?, ?)", owner.toString(), Items.toBase64(item), System.currentTimeMillis());
    }

    public void notifyPending(Player p) {
        plugin.db().query("SELECT COUNT(*) FROM pending_rewards WHERE owner = ?", rs -> rs.next() ? rs.getInt(1) : 0, p.getUniqueId().toString())
                .thenAccept(n -> { if (n > 0) plugin.sync(() -> Msg.send(p, "crates.pending")); });
    }

    public void claim(Player p) {
        plugin.db().query("SELECT id, item FROM pending_rewards WHERE owner = ? ORDER BY id", rs -> {
            Map<Long, String> m = new LinkedHashMap<>();
            while (rs.next()) m.put(rs.getLong(1), rs.getString(2));
            return m;
        }, p.getUniqueId().toString()).thenAccept(rows -> plugin.sync(() -> {
            if (rows.isEmpty()) { Msg.send(p, "crates.nothing-pending"); return; }
            int claimed = 0;
            for (var e : rows.entrySet()) {
                ItemStack it;
                try { it = Items.fromBase64(e.getValue()); } catch (Exception ex) { continue; }
                if (!Items.fits(p.getInventory(), it)) break;
                p.getInventory().addItem(it);
                plugin.db().update("DELETE FROM pending_rewards WHERE id = ?", e.getKey());
                claimed++;
            }
            if (claimed == 0) Msg.send(p, "market.inventory-full");
            else Msg.send(p, "crates.claimed", "amount", String.valueOf(claimed));
        }));
    }
}
