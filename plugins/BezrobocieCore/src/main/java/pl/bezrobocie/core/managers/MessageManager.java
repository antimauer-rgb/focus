package pl.bezrobocie.core.managers;

import org.bukkit.Bukkit;
import org.bukkit.entity.Player;
import pl.bezrobocie.core.BezrobocieCore;
import pl.bezrobocie.core.utils.Msg;

import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

/** Private messages, replies, ignore lists and social spy. */
public final class MessageManager {
    private final BezrobocieCore plugin;
    private final Map<UUID, UUID> reply = new ConcurrentHashMap<>();
    private final Map<UUID, Map<UUID, String>> ignores = new ConcurrentHashMap<>();
    private final Set<UUID> spies = ConcurrentHashMap.newKeySet();

    public MessageManager(BezrobocieCore plugin) { this.plugin = plugin; }

    public void load(Player p) {
        plugin.db().query("SELECT target, target_name FROM ignores WHERE owner = ?", rs -> {
            Map<UUID, String> m = new ConcurrentHashMap<>();
            while (rs.next()) m.put(UUID.fromString(rs.getString(1)), rs.getString(2));
            return m;
        }, p.getUniqueId().toString()).thenAccept(m -> ignores.put(p.getUniqueId(), m));
    }

    public void unload(Player p) {
        ignores.remove(p.getUniqueId());
        reply.remove(p.getUniqueId());
        spies.remove(p.getUniqueId());
    }

    /** Does {@code who} ignore {@code target}? */
    public boolean isIgnoring(Player who, Player target) {
        Map<UUID, String> m = ignores.get(who.getUniqueId());
        return m != null && m.containsKey(target.getUniqueId()) && !target.hasPermission("bezrobocie.moderation.bypass");
    }

    public void send(Player from, Player to, String message) {
        if (from.equals(to)) { Msg.send(from, "messaging.self"); return; }
        if (plugin.punishments().isMuted(from)) { plugin.punishments().sendMuted(from); return; }
        if (isIgnoring(to, from)) { Msg.send(from, "messaging.ignored"); return; }
        Msg.send(from, "messaging.to", "player", to.getName(), "message", message);
        Msg.send(to, "messaging.from", "player", from.getName(), "message", message);
        reply.put(to.getUniqueId(), from.getUniqueId());
        reply.put(from.getUniqueId(), to.getUniqueId());
        for (UUID id : spies) {
            Player spy = Bukkit.getPlayer(id);
            if (spy != null && !spy.equals(from) && !spy.equals(to)) Msg.send(spy, "messaging.spy", "from", from.getName(), "to", to.getName(), "message", message);
        }
    }

    public void reply(Player from, String message) {
        UUID id = reply.get(from.getUniqueId());
        Player to = id == null ? null : Bukkit.getPlayer(id);
        if (to == null) { Msg.send(from, "messaging.no-reply"); return; }
        send(from, to, message);
    }

    public void toggleIgnore(Player p, Player target) {
        Map<UUID, String> m = ignores.computeIfAbsent(p.getUniqueId(), k -> new ConcurrentHashMap<>());
        if (m.remove(target.getUniqueId()) != null) {
            plugin.db().update("DELETE FROM ignores WHERE owner = ? AND target = ?", p.getUniqueId().toString(), target.getUniqueId().toString());
            Msg.send(p, "messaging.ignore-removed", "player", target.getName());
        } else {
            m.put(target.getUniqueId(), target.getName());
            plugin.db().update("REPLACE INTO ignores (owner, target, target_name) VALUES (?, ?, ?)", p.getUniqueId().toString(), target.getUniqueId().toString(), target.getName());
            Msg.send(p, "messaging.ignore-added", "player", target.getName());
        }
    }

    public void listIgnores(Player p) {
        Map<UUID, String> m = ignores.getOrDefault(p.getUniqueId(), Map.of());
        Msg.send(p, "messaging.ignore-list", "players", m.isEmpty() ? "-" : String.join(", ", m.values()));
    }

    public void toggleSpy(Player p) {
        if (spies.remove(p.getUniqueId())) Msg.send(p, "messaging.spy-off");
        else {
            spies.add(p.getUniqueId());
            Msg.send(p, "messaging.spy-on");
        }
    }
}
