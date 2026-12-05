package pl.bezrobocie.core.managers;

import net.kyori.adventure.bossbar.BossBar;
import org.bukkit.Bukkit;
import org.bukkit.GameMode;
import org.bukkit.entity.Player;
import org.bukkit.scheduler.BukkitTask;
import pl.bezrobocie.core.BezrobocieCore;
import pl.bezrobocie.core.utils.Msg;

import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

/** Combat tag: blocks commands/teleports during PvP and kills combat loggers. */
public final class CombatManager {
    private final BezrobocieCore plugin;
    private final Map<UUID, Long> tagged = new ConcurrentHashMap<>();
    private final Map<UUID, BossBar> bars = new ConcurrentHashMap<>();
    private final BukkitTask task;

    public CombatManager(BezrobocieCore plugin) {
        this.plugin = plugin;
        task = Bukkit.getScheduler().runTaskTimer(plugin, this::tick, 20L, 10L);
    }

    private int duration() { return plugin.getConfig().getInt("combat.duration", 20); }

    public boolean enabled() { return plugin.getConfig().getBoolean("combat.enabled", true); }

    public boolean isTagged(Player p) {
        Long until = tagged.get(p.getUniqueId());
        return until != null && until > System.currentTimeMillis();
    }

    public void tag(Player p) {
        if (!enabled() || p.hasPermission("bezrobocie.combat.bypass")) return;
        boolean was = isTagged(p);
        tagged.put(p.getUniqueId(), System.currentTimeMillis() + duration() * 1000L);
        if (!was) Msg.send(p, "combat.tagged", "seconds", String.valueOf(duration()));
        plugin.teleport().cancel(p, "teleport.cancelled-damage");
        if (plugin.getConfig().getBoolean("combat.disable-fly", true) && p.getAllowFlight() && (p.getGameMode() == GameMode.SURVIVAL || p.getGameMode() == GameMode.ADVENTURE)) {
            p.setFlying(false);
            p.setAllowFlight(false);
        }
    }

    private void tick() {
        long now = System.currentTimeMillis();
        boolean bossbar = plugin.getConfig().getBoolean("combat.bossbar", true);
        for (var e : tagged.entrySet()) {
            Player p = Bukkit.getPlayer(e.getKey());
            if (p == null) continue;
            long left = e.getValue() - now;
            if (left <= 0) {
                tagged.remove(e.getKey());
                hideBar(p);
                Msg.send(p, "combat.ended");
                continue;
            }
            String secs = String.valueOf((left + 999) / 1000);
            if (bossbar) {
                float progress = Math.max(0f, Math.min(1f, left / (duration() * 1000f)));
                BossBar bar = bars.computeIfAbsent(p.getUniqueId(), k -> {
                    BossBar b = BossBar.bossBar(Msg.get("combat.bossbar", "seconds", secs), progress, BossBar.Color.RED, BossBar.Overlay.NOTCHED_20);
                    p.showBossBar(b);
                    return b;
                });
                bar.name(Msg.get("combat.bossbar", "seconds", secs));
                bar.progress(progress);
            } else {
                Msg.actionBar(p, "combat.actionbar", "seconds", secs);
            }
        }
    }

    private void hideBar(Player p) {
        BossBar b = bars.remove(p.getUniqueId());
        if (b != null) p.hideBossBar(b);
    }

    public void untag(Player p) {
        tagged.remove(p.getUniqueId());
        hideBar(p);
    }

    /** Called on quit: kills the player when they log out during combat. */
    public void onQuit(Player p) {
        if (isTagged(p) && plugin.getConfig().getBoolean("combat.kill-on-logout", true) && !p.isDead()) {
            p.setHealth(0);
            for (Player o : Bukkit.getOnlinePlayers()) if (o != p) Msg.send(o, "combat.logout-broadcast", "player", p.getName());
        }
        untag(p);
    }

    public void shutdown() {
        task.cancel();
        for (var e : bars.entrySet()) {
            Player p = Bukkit.getPlayer(e.getKey());
            if (p != null) p.hideBossBar(e.getValue());
        }
        bars.clear();
    }
}
