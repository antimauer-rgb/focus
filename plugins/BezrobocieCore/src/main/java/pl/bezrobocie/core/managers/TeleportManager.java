package pl.bezrobocie.core.managers;

import org.bukkit.Bukkit;
import org.bukkit.Location;
import org.bukkit.Sound;
import org.bukkit.entity.Player;
import org.bukkit.scheduler.BukkitTask;
import pl.bezrobocie.core.BezrobocieCore;
import pl.bezrobocie.core.utils.Msg;

import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

/** Teleports with a countdown that is cancelled by moving or taking damage. */
public final class TeleportManager {
    private final BezrobocieCore plugin;
    private final Map<UUID, Pending> pending = new ConcurrentHashMap<>();

    private record Pending(Location origin, BukkitTask task) {}

    public TeleportManager(BezrobocieCore plugin) { this.plugin = plugin; }

    public void teleport(Player p, Location target) {
        if (target == null) return;
        if (plugin.combat().isTagged(p) && !p.hasPermission("bezrobocie.combat.bypass")) {
            Msg.send(p, "combat.blocked-teleport");
            return;
        }
        cancel(p, null);
        int delay = plugin.getConfig().getInt("teleport.delay", 5);
        if (delay <= 0 || p.hasPermission("bezrobocie.teleport.bypass")) {
            go(p, target);
            return;
        }
        int[] left = {delay};
        BukkitTask task = Bukkit.getScheduler().runTaskTimer(plugin, () -> {
            if (!p.isOnline()) { cancel(p, null); return; }
            if (left[0] <= 0) {
                pending.remove(p.getUniqueId()).task().cancel();
                go(p, target);
                return;
            }
            Msg.actionBar(p, "teleport.countdown", "seconds", String.valueOf(left[0]));
            p.playSound(p.getLocation(), Sound.BLOCK_NOTE_BLOCK_HAT, 0.6f, 1.2f);
            left[0]--;
        }, 0L, 20L);
        pending.put(p.getUniqueId(), new Pending(p.getLocation().clone(), task));
    }

    private void go(Player p, Location target) {
        p.teleportAsync(target).thenAccept(ok -> {
            if (ok) {
                Msg.send(p, "teleport.done");
                p.playSound(target, Sound.ENTITY_ENDERMAN_TELEPORT, 0.7f, 1.3f);
            }
        });
    }

    public void onMove(Player p, Location to) {
        Pending pd = pending.get(p.getUniqueId());
        if (pd == null || !plugin.getConfig().getBoolean("teleport.cancel-on-move", true)) return;
        Location o = pd.origin();
        if (o.getWorld() != to.getWorld() || o.distanceSquared(to) > 0.25) cancel(p, "teleport.cancelled-move");
    }

    public void onDamage(Player p) {
        if (pending.containsKey(p.getUniqueId()) && plugin.getConfig().getBoolean("teleport.cancel-on-damage", true)) cancel(p, "teleport.cancelled-damage");
    }

    public void cancel(Player p, String message) {
        Pending pd = pending.remove(p.getUniqueId());
        if (pd == null) return;
        pd.task().cancel();
        if (message != null) Msg.send(p, message);
    }
}
