package pl.bezrobocie.core.listeners;

import com.destroystokyo.paper.event.server.PaperServerListPingEvent;
import net.kyori.adventure.text.Component;
import org.bukkit.configuration.ConfigurationSection;
import org.bukkit.event.EventHandler;
import org.bukkit.event.Listener;
import pl.bezrobocie.core.BezrobocieCore;
import pl.bezrobocie.core.utils.Msg;

import java.util.List;
import java.util.Map;
import java.util.UUID;

/** Animated MOTD: every ping shows the frame for the current time slot. */
public final class MotdListener implements Listener {
    private final BezrobocieCore plugin;

    public MotdListener(BezrobocieCore plugin) { this.plugin = plugin; }

    @EventHandler
    public void onPing(PaperServerListPingEvent e) {
        if (!plugin.getConfig().getBoolean("motd.enabled", true)) return;
        var cfg = plugin.cfg("motd.yml");
        List<Map<?, ?>> frames = cfg.getMapList("frames");
        String online = String.valueOf(e.getNumPlayers()), max = String.valueOf(e.getMaxPlayers());
        if (!frames.isEmpty()) {
            long interval = Math.max(1, cfg.getLong("interval-seconds", 2)) * 1000L;
            Map<?, ?> f = frames.get((int) ((System.currentTimeMillis() / interval) % frames.size()));
            String l1 = String.valueOf(f.get("line1") == null ? "" : f.get("line1"));
            String l2 = String.valueOf(f.get("line2") == null ? "" : f.get("line2"));
            e.motd(Msg.parse(l1, "online", online, "max", max).append(Component.newline()).append(Msg.parse(l2, "online", online, "max", max)));
        }
        List<String> hover = cfg.getStringList("hover");
        if (!hover.isEmpty()) {
            e.getListedPlayers().clear();
            for (String line : hover) {
                String legacy = Msg.SECTION.serialize(Msg.parse(line, "online", online, "max", max));
                e.getListedPlayers().add(new PaperServerListPingEvent.ListedPlayerInfo(legacy, UUID.randomUUID()));
            }
        }
    }
}
