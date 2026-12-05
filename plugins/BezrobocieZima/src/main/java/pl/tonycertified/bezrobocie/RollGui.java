package pl.tonycertified.bezrobocie;

import net.kyori.adventure.text.Component;
import net.kyori.adventure.text.format.NamedTextColor;
import net.kyori.adventure.title.Title;
import org.bukkit.Bukkit;
import org.bukkit.Material;
import org.bukkit.Sound;
import org.bukkit.entity.Player;
import org.bukkit.event.EventHandler;
import org.bukkit.event.EventPriority;
import org.bukkit.event.Listener;
import org.bukkit.event.inventory.InventoryClickEvent;
import org.bukkit.event.inventory.InventoryCloseEvent;
import org.bukkit.event.inventory.InventoryDragEvent;
import org.bukkit.event.player.PlayerQuitEvent;
import org.bukkit.inventory.Inventory;
import org.bukkit.inventory.InventoryHolder;
import org.bukkit.inventory.ItemStack;
import org.bukkit.inventory.meta.ItemMeta;
import org.bukkit.scheduler.BukkitTask;

import java.time.Duration;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ThreadLocalRandom;

/**
 * Animowane GUI (27 slotów) w stylu otwierania skrzynki CS:GO: środkowy rząd (sloty 9–17) przesuwa się
 * w lewo, ticki zwalniają po krzywej sześciennej, każdy krok klika, a ESC nie przerywa losowania.
 */
final class RollGui implements InventoryHolder {
    private static final Map<UUID, RollGui> ACTIVE = new HashMap<>();
    private static final int CENTER = 13;

    private final BezrobocieZima plugin;
    private final Player player;
    private final Inventory inv;
    private final List<ItemStack> reel = new ArrayList<>();
    private final List<Tier> reelTiers = new ArrayList<>();
    private final Loot.Drop reward;
    private final int totalSteps;
    private int step;
    private boolean done;
    private boolean rewarded;
    private BukkitTask task;

    private RollGui(BezrobocieZima plugin, Player player) {
        this.plugin = plugin;
        this.player = player;
        this.inv = Bukkit.createInventory(this, 27, Component.text("Zasiłek — losowanie…", NamedTextColor.DARK_GRAY));
        Loot loot = new Loot(plugin);
        this.reward = loot.roll();
        this.totalSteps = ThreadLocalRandom.current().nextInt(45, 56);
        // Taśma: losowe itemy z prawdziwymi szansami, wygrana dokładnie na środku po ostatnim kroku.
        for (int i = 0; i < totalSteps + 9; i++) {
            Tier t = loot.rollTier();
            reelTiers.add(t);
            reel.add(loot.display(t));
        }
        int win = totalSteps + 4;
        reelTiers.set(win, reward.tier());
        reel.set(win, reward.tier() == Tier.ZLOTY ? loot.display(Tier.ZLOTY) : reward.item().clone());
    }

    static boolean isRolling(Player p) {
        return ACTIVE.containsKey(p.getUniqueId());
    }

    static void open(BezrobocieZima plugin, Player p) {
        RollGui g = new RollGui(plugin, p);
        ACTIVE.put(p.getUniqueId(), g);
        g.render();
        p.openInventory(g.inv);
        p.playSound(p.getLocation(), Sound.BLOCK_CHEST_OPEN, 0.8f, 1.2f);
        g.schedule();
    }

    static void finishAll() {
        for (RollGui g : new ArrayList<>(ACTIVE.values())) g.finishNow();
    }

    @Override
    public Inventory getInventory() {
        return inv;
    }

    private void schedule() {
        double x = (double) step / totalSteps;
        long delay = 1 + Math.round(Math.pow(x, 3) * 9); // 1 tick na starcie → ~10 ticków na końcu
        task = Bukkit.getScheduler().runTaskLater(plugin, this::tick, delay);
    }

    private void tick() {
        if (done) return;
        step++;
        render();
        float pitch = 1.2f + 0.8f * (float) step / totalSteps;
        player.playSound(player.getLocation(), Sound.UI_BUTTON_CLICK, 0.35f, pitch);
        if (step >= totalSteps) {
            finish();
        } else {
            schedule();
        }
    }

    private void render() {
        for (int col = 0; col < 9; col++) {
            Tier t = reelTiers.get(step + col);
            inv.setItem(9 + col, reel.get(step + col));
            ItemStack pane = pane(t.pane, " ");
            inv.setItem(col, pane);
            inv.setItem(18 + col, pane);
        }
        inv.setItem(4, pane(Material.HOPPER, "▼ Twoja wygrana ▼"));
        inv.setItem(22, pane(Material.LIGHTNING_ROD, "▲"));
    }

    private static ItemStack pane(Material m, String name) {
        ItemStack it = new ItemStack(m);
        ItemMeta meta = it.getItemMeta();
        meta.displayName(Text.plain(name, NamedTextColor.GOLD));
        it.setItemMeta(meta);
        return it;
    }

    private void finish() {
        done = true;
        Tier t = reward.tier();
        // Podświetl wygraną: cały górny/dolny rząd w kolorze tieru.
        for (int col = 0; col < 9; col++) {
            if (col != 4) inv.setItem(col, pane(t.pane, t.label));
            if (col != 4) inv.setItem(18 + col, pane(t.pane, t.label));
        }
        give();
        player.playSound(player.getLocation(), t.winSound, 1f, t == Tier.SZARY ? 0.6f : 1f);
        if (t == Tier.ZLOTY) player.playSound(player.getLocation(), Sound.ENTITY_FIREWORK_ROCKET_TWINKLE, 1f, 1f);
        player.showTitle(Title.title(
                Text.bold(t.label.toUpperCase(), t.color),
                Text.plain(itemName(reward.item()), NamedTextColor.WHITE),
                Title.Times.times(Duration.ofMillis(150), Duration.ofMillis(1800), Duration.ofMillis(400))));
        if (t.rare() && plugin.getConfig().getBoolean("oglaszaj-rzadkie", true)) {
            Bukkit.broadcast(Text.msg(player.getName() + " wylosował z zasiłku: ", NamedTextColor.GRAY)
                    .append(Text.bold(itemName(reward.item()), t.color))
                    .append(Component.text(" (" + t.label + ")", t.color)));
        }
        ACTIVE.remove(player.getUniqueId());
        // Zostaw ekran z wygraną na chwilę, potem zamknij.
        Bukkit.getScheduler().runTaskLater(plugin, () -> {
            if (player.isOnline() && player.getOpenInventory().getTopInventory().getHolder() == this) player.closeInventory();
        }, 50L);
    }

    /** Natychmiastowe zakończenie (wyjście z serwera / wyłączenie pluginu) — nagroda nie przepada. */
    void finishNow() {
        if (task != null) task.cancel();
        done = true;
        give();
        ACTIVE.remove(player.getUniqueId());
    }

    private void give() {
        if (rewarded) return;
        rewarded = true;
        ItemStack it = reward.item().clone();
        player.getInventory().addItem(it).values()
                .forEach(left -> player.getWorld().dropItemNaturally(player.getLocation(), left));
        player.sendMessage(Text.msg("Zasiłek wypłacony: ", NamedTextColor.GRAY)
                .append(Text.bold(itemName(it), reward.tier().color))
                .append(Component.text(" x" + it.getAmount(), NamedTextColor.GRAY)));
    }

    static String itemName(ItemStack it) {
        ItemMeta m = it.getItemMeta();
        if (m != null && m.hasDisplayName() && m.displayName() != null) {
            return net.kyori.adventure.text.serializer.plain.PlainTextComponentSerializer.plainText().serialize(m.displayName());
        }
        String n = it.getType().name().toLowerCase().replace('_', ' ');
        return Character.toUpperCase(n.charAt(0)) + n.substring(1);
    }

    /** Blokuje wyciąganie itemów, przeciąganie i zamykanie ESC w trakcie losowania. */
    static final class Guard implements Listener {
        @EventHandler(priority = EventPriority.LOWEST)
        public void onClick(InventoryClickEvent e) {
            if (e.getView().getTopInventory().getHolder() instanceof RollGui) e.setCancelled(true);
        }

        @EventHandler(priority = EventPriority.LOWEST)
        public void onDrag(InventoryDragEvent e) {
            if (e.getView().getTopInventory().getHolder() instanceof RollGui) e.setCancelled(true);
        }

        @EventHandler
        public void onClose(InventoryCloseEvent e) {
            if (!(e.getInventory().getHolder() instanceof RollGui g) || g.done) return;
            if (!(e.getPlayer() instanceof Player p)) return;
            // ESC w trakcie losowania → otwórz ponownie w następnym ticku.
            Bukkit.getScheduler().runTask(g.plugin, () -> {
                if (!g.done && p.isOnline() && ACTIVE.get(p.getUniqueId()) == g) p.openInventory(g.inv);
            });
        }

        @EventHandler
        public void onQuit(PlayerQuitEvent e) {
            RollGui g = ACTIVE.get(e.getPlayer().getUniqueId());
            if (g != null) g.finishNow();
        }
    }
}
