package pl.bezrobocie.core.tasks;

import org.bukkit.Bukkit;
import org.bukkit.scheduler.BukkitTask;
import pl.bezrobocie.core.BezrobocieCore;
import pl.bezrobocie.core.utils.Msg;

import java.util.List;
import java.util.concurrent.ThreadLocalRandom;

public final class BroadcastTask {
    private final BezrobocieCore plugin;
    private BukkitTask task;
    private int index = 0;

    public BroadcastTask(BezrobocieCore plugin) {
        this.plugin = plugin;
        reload();
    }

    public void reload() {
        if (task != null) task.cancel();
        task = null;
        if (!plugin.getConfig().getBoolean("broadcast.enabled", true)) return;
        long interval = Math.max(10, plugin.cfg("broadcast.yml").getLong("interval-seconds", 300)) * 20L;
        task = Bukkit.getScheduler().runTaskTimer(plugin, this::run, interval, interval);
    }

    private void run() {
        List<String> msgs = plugin.cfg("broadcast.yml").getStringList("messages");
        if (msgs.isEmpty() || Bukkit.getOnlinePlayers().isEmpty()) return;
        String m = plugin.cfg("broadcast.yml").getBoolean("random") ? msgs.get(ThreadLocalRandom.current().nextInt(msgs.size())) : msgs.get(index++ % msgs.size());
        var c = Msg.parse(m);
        Bukkit.getOnlinePlayers().forEach(p -> { if (plugin.auth().isLoggedIn(p)) p.sendMessage(c); });
    }
}
