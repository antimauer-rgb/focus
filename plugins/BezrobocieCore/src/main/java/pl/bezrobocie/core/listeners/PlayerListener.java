package pl.bezrobocie.core.listeners;

import org.bukkit.entity.Player;
import org.bukkit.event.EventHandler;
import org.bukkit.event.EventPriority;
import org.bukkit.event.Listener;
import org.bukkit.event.entity.EntityDamageEvent;
import org.bukkit.event.player.PlayerJoinEvent;
import org.bukkit.event.player.PlayerMoveEvent;
import org.bukkit.event.player.PlayerQuitEvent;
import org.bukkit.event.player.PlayerRespawnEvent;
import pl.bezrobocie.core.BezrobocieCore;

public final class PlayerListener implements Listener {
    private final BezrobocieCore plugin;

    public PlayerListener(BezrobocieCore plugin) { this.plugin = plugin; }

    @EventHandler(priority = EventPriority.MONITOR)
    public void onJoin(PlayerJoinEvent e) {
        Player p = e.getPlayer();
        plugin.messages().load(p);
        plugin.locations().homes(p);
    }

    @EventHandler(priority = EventPriority.HIGHEST)
    public void onQuit(PlayerQuitEvent e) {
        Player p = e.getPlayer();
        plugin.combat().onQuit(p);
        plugin.teleport().cancel(p, null);
        plugin.tpa().clear(p);
        plugin.messages().unload(p);
        plugin.locations().unload(p);
        plugin.punishments().unload(p);
        plugin.scoreboards().remove(p);
    }

    @EventHandler(priority = EventPriority.MONITOR, ignoreCancelled = true)
    public void onMove(PlayerMoveEvent e) {
        if (e.hasChangedBlock()) plugin.teleport().onMove(e.getPlayer(), e.getTo());
    }

    @EventHandler(priority = EventPriority.MONITOR, ignoreCancelled = true)
    public void onDamage(EntityDamageEvent e) {
        if (e.getEntity() instanceof Player p) plugin.teleport().onDamage(p);
    }

    @EventHandler
    public void onRespawn(PlayerRespawnEvent e) {
        if (e.isBedSpawn() || e.isAnchorSpawn()) return;
        var spawn = plugin.locations().spawn();
        if (spawn != null) e.setRespawnLocation(spawn);
    }
}
