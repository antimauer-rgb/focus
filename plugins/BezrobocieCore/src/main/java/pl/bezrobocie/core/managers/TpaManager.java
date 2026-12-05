package pl.bezrobocie.core.managers;

import org.bukkit.Bukkit;
import org.bukkit.entity.Player;
import pl.bezrobocie.core.BezrobocieCore;
import pl.bezrobocie.core.utils.Msg;

import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

public final class TpaManager {
    private final BezrobocieCore plugin;
    /** target -> (sender -> request) */
    private final Map<UUID, Map<UUID, Request>> requests = new ConcurrentHashMap<>();

    private record Request(boolean here, long time) {}

    public TpaManager(BezrobocieCore plugin) { this.plugin = plugin; }

    public void request(Player from, Player to, boolean here) {
        if (from.equals(to)) { Msg.send(from, "teleport.tpa-self"); return; }
        if (plugin.messages().isIgnoring(to, from)) { Msg.send(from, "messaging.ignored"); return; }
        requests.computeIfAbsent(to.getUniqueId(), k -> new LinkedHashMap<>()).put(from.getUniqueId(), new Request(here, System.currentTimeMillis()));
        Msg.send(from, "teleport.tpa-sent", "player", to.getName());
        Msg.send(to, here ? "teleport.tpahere-received" : "teleport.tpa-received", "player", from.getName());
    }

    /** Returns the sender's UUID of the matching (or latest) valid request. */
    private UUID find(Player target, String fromName) {
        Map<UUID, Request> m = requests.get(target.getUniqueId());
        if (m == null || m.isEmpty()) return null;
        long expire = plugin.getConfig().getLong("teleport.tpa-expire-seconds", 60) * 1000L;
        m.entrySet().removeIf(e -> System.currentTimeMillis() - e.getValue().time() > expire);
        if (fromName != null) {
            Player f = Bukkit.getPlayerExact(fromName);
            return f != null && m.containsKey(f.getUniqueId()) ? f.getUniqueId() : null;
        }
        UUID last = null;
        for (UUID id : m.keySet()) last = id;
        return last;
    }

    public void accept(Player target, String fromName) {
        UUID id = find(target, fromName);
        if (id == null) { Msg.send(target, "teleport.tpa-none"); return; }
        Request r = requests.get(target.getUniqueId()).remove(id);
        Player from = Bukkit.getPlayer(id);
        if (from == null) { Msg.send(target, "teleport.tpa-none"); return; }
        Msg.send(target, "teleport.tpa-accepted");
        Msg.send(from, "teleport.tpa-accepted");
        if (r.here()) plugin.teleport().teleport(target, from.getLocation());
        else plugin.teleport().teleport(from, target.getLocation());
    }

    public void deny(Player target, String fromName) {
        UUID id = find(target, fromName);
        if (id == null) { Msg.send(target, "teleport.tpa-none"); return; }
        requests.get(target.getUniqueId()).remove(id);
        Msg.send(target, "teleport.tpa-denied");
        Player from = Bukkit.getPlayer(id);
        if (from != null) Msg.send(from, "teleport.tpa-denied");
    }

    public void clear(Player p) {
        requests.remove(p.getUniqueId());
        requests.values().forEach(m -> m.remove(p.getUniqueId()));
    }
}
