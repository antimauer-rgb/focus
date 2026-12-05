package pl.tonycertified.bezrobocie;

import net.kyori.adventure.text.format.NamedTextColor;
import org.bukkit.Bukkit;
import org.bukkit.Location;
import org.bukkit.Sound;
import org.bukkit.World;
import org.bukkit.configuration.ConfigurationSection;
import org.bukkit.entity.Player;
import org.bukkit.event.EventHandler;
import org.bukkit.event.EventPriority;
import org.bukkit.event.Listener;
import org.bukkit.event.player.PlayerMoveEvent;
import org.bukkit.event.player.PlayerTeleportEvent;
import org.bukkit.util.BoundingBox;
import org.bukkit.util.Vector;

import java.util.HashMap;
import java.util.Map;
import java.util.UUID;

/**
 * Opuszczone Metro: prostopadłościan (pos1/pos2) z expiarką. Bramki wpuszczają tylko z ważną Kartą
 * MultiSport, a co sekundę sprawdzamy graczy w środku — gdy karta wygaśnie albo zniknie z EQ,
 * ochrona wyrzuca ich przed bramki (punkt /metro wyjscie).
 */
final class MetroZone implements Listener {
    private final BezrobocieZima plugin;
    private final Map<UUID, Long> lastMsg = new HashMap<>();
    private String world;
    private BoundingBox box;
    private Location exit;

    MetroZone(BezrobocieZima plugin) {
        this.plugin = plugin;
        load();
    }

    void load() {
        ConfigurationSection s = plugin.getConfig().getConfigurationSection("metro");
        world = null;
        box = null;
        exit = null;
        if (s == null) return;
        world = s.getString("swiat");
        if (s.isSet("pos1") && s.isSet("pos2")) {
            Vector a = s.getVector("pos1"), b = s.getVector("pos2");
            if (a != null && b != null) {
                box = BoundingBox.of(a, b);
                box.expand(0, 0, 0, 1, 1, 1); // pełne bloki włącznie
            }
        }
        exit = s.getLocation("wyjscie");
    }

    void setPos(int which, Location l) {
        plugin.getConfig().set("metro.swiat", l.getWorld().getName());
        plugin.getConfig().set("metro.pos" + which, l.toBlockLocation().toVector());
        plugin.saveConfig();
        load();
    }

    void setExit(Location l) {
        plugin.getConfig().set("metro.wyjscie", l);
        plugin.saveConfig();
        load();
    }

    void clear() {
        plugin.getConfig().set("metro", null);
        plugin.saveConfig();
        load();
    }

    String describe() {
        if (box == null) return "Strefa nieustawiona (/metro pos1 + /metro pos2).";
        return "Świat " + world + ", od " + fmt(box.getMin()) + " do " + fmt(box.getMax()) + ", wyjście: "
                + (exit == null ? "spawn świata (ustaw /metro wyjscie)" : fmt(exit.toVector()));
    }

    private static String fmt(Vector v) {
        return v.getBlockX() + " " + v.getBlockY() + " " + v.getBlockZ();
    }

    boolean contains(Location l) {
        return box != null && l != null && l.getWorld() != null && l.getWorld().getName().equals(world) && box.contains(l.toVector());
    }

    private boolean allowed(Player p) {
        return p.hasPermission("bezrobocie.metro.bypass") || MultiSportCard.hasValid(plugin, p);
    }

    void start() {
        Bukkit.getScheduler().runTaskTimer(plugin, () -> {
            if (box == null) return;
            for (Player p : Bukkit.getOnlinePlayers()) {
                if (contains(p.getLocation()) && !allowed(p)) kickOut(p);
            }
        }, 40L, 20L);
    }

    private void kickOut(Player p) {
        Location to = exit;
        if (to == null) {
            World w = p.getWorld();
            to = w.getSpawnLocation();
        }
        p.teleport(to);
        p.playSound(to, Sound.BLOCK_IRON_DOOR_CLOSE, 1f, 0.8f);
        p.sendMessage(Text.msg("Twoja Karta MultiSport wygasła albo zniknęła z EQ — ochrona wyprowadza Cię przed bramki.", NamedTextColor.RED));
    }

    @EventHandler(priority = EventPriority.HIGH, ignoreCancelled = true)
    public void onMove(PlayerMoveEvent e) {
        Location from = e.getFrom(), to = e.getTo();
        if (box == null || to == null || from.getBlockX() == to.getBlockX() && from.getBlockY() == to.getBlockY() && from.getBlockZ() == to.getBlockZ()) return;
        boolean wasIn = contains(from), in = contains(to);
        if (wasIn || !in) return;
        Player p = e.getPlayer();
        if (!allowed(p)) {
            e.setCancelled(true);
            Vector push = from.toVector().subtract(box.getCenter()).setY(0);
            if (push.lengthSquared() > 0) {
                Vector v = push.normalize().multiply(0.6).setY(0.25);
                Bukkit.getScheduler().runTask(plugin, () -> p.setVelocity(v));
            }
            gateDenied(p);
        } else {
            long left = MultiSportCard.bestRemaining(plugin, p);
            if (throttle(p)) {
                p.sendActionBar(Text.plain("✔ Karta MultiSport zaakceptowana — ważna jeszcze " + Text.duration(left), NamedTextColor.GREEN));
                p.playSound(p.getLocation(), Sound.BLOCK_NOTE_BLOCK_PLING, 0.7f, 1.6f);
            }
        }
    }

    @EventHandler(priority = EventPriority.HIGH, ignoreCancelled = true)
    public void onTeleport(PlayerTeleportEvent e) {
        if (box == null || !contains(e.getTo()) || contains(e.getFrom())) return;
        if (!allowed(e.getPlayer())) {
            e.setCancelled(true);
            gateDenied(e.getPlayer());
        }
    }

    private void gateDenied(Player p) {
        if (!throttle(p)) return;
        p.sendActionBar(Text.plain("⛔ Bramka zamknięta — potrzebujesz ważnej Karty MultiSport", NamedTextColor.RED));
        p.playSound(p.getLocation(), Sound.BLOCK_IRON_DOOR_CLOSE, 0.8f, 1.2f);
    }

    private boolean throttle(Player p) {
        long now = System.currentTimeMillis();
        Long last = lastMsg.get(p.getUniqueId());
        if (last != null && now - last < 1500) return false;
        lastMsg.put(p.getUniqueId(), now);
        return true;
    }
}
