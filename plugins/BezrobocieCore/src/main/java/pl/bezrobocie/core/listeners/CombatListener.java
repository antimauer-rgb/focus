package pl.bezrobocie.core.listeners;

import org.bukkit.entity.Player;
import org.bukkit.entity.Projectile;
import org.bukkit.entity.TNTPrimed;
import org.bukkit.event.EventHandler;
import org.bukkit.event.EventPriority;
import org.bukkit.event.Listener;
import org.bukkit.event.entity.EntityDamageByEntityEvent;
import org.bukkit.event.entity.PlayerDeathEvent;
import org.bukkit.event.player.PlayerCommandPreprocessEvent;
import pl.bezrobocie.core.BezrobocieCore;
import pl.bezrobocie.core.utils.Msg;

import java.util.List;

public final class CombatListener implements Listener {
    private final BezrobocieCore plugin;

    public CombatListener(BezrobocieCore plugin) { this.plugin = plugin; }

    private static Player attacker(EntityDamageByEntityEvent e) {
        if (e.getDamager() instanceof Player p) return p;
        if (e.getDamager() instanceof Projectile pr && pr.getShooter() instanceof Player p) return p;
        if (e.getDamager() instanceof TNTPrimed t && t.getSource() instanceof Player p) return p;
        return null;
    }

    @EventHandler(priority = EventPriority.MONITOR, ignoreCancelled = true)
    public void onDamage(EntityDamageByEntityEvent e) {
        if (!(e.getEntity() instanceof Player victim)) return;
        Player a = attacker(e);
        if (a == null || a.equals(victim)) return;
        plugin.combat().tag(victim);
        plugin.combat().tag(a);
    }

    @EventHandler(priority = EventPriority.HIGH, ignoreCancelled = true)
    public void onCommand(PlayerCommandPreprocessEvent e) {
        Player p = e.getPlayer();
        if (!plugin.combat().isTagged(p) || p.hasPermission("bezrobocie.combat.bypass")) return;
        String cmd = e.getMessage().substring(1).split(" ")[0].toLowerCase();
        if (cmd.contains(":")) cmd = cmd.substring(cmd.indexOf(':') + 1);
        List<String> allowed = plugin.getConfig().getStringList("combat.allowed-commands");
        if (!allowed.contains(cmd)) {
            e.setCancelled(true);
            Msg.send(p, "combat.blocked-command");
        }
    }

    @EventHandler(priority = EventPriority.MONITOR)
    public void onDeath(PlayerDeathEvent e) {
        Player dead = e.getEntity();
        plugin.combat().untag(dead);
        plugin.auth().addStat(dead, false);
        Player killer = dead.getKiller();
        if (killer != null && !killer.equals(dead)) plugin.auth().addStat(killer, true);
    }
}
