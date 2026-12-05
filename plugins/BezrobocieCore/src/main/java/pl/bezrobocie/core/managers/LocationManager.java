package pl.bezrobocie.core.managers;

import org.bukkit.Bukkit;
import org.bukkit.Location;
import org.bukkit.World;
import org.bukkit.entity.Player;
import org.bukkit.permissions.PermissionAttachmentInfo;
import pl.bezrobocie.core.BezrobocieCore;

import java.util.Map;
import java.util.TreeMap;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ConcurrentHashMap;

/** Spawn (config.yml), warps (DB, cached) and homes (DB, cached per online player). */
public final class LocationManager {
    private final BezrobocieCore plugin;
    private final Map<String, Location> warps = new ConcurrentHashMap<>();
    private final Map<UUID, Map<String, Location>> homes = new ConcurrentHashMap<>();

    public LocationManager(BezrobocieCore plugin) {
        this.plugin = plugin;
        plugin.db().query("SELECT * FROM warps", rs -> {
            Map<String, Location> m = new TreeMap<>();
            while (rs.next()) {
                Location l = loc(rs.getString("world"), rs.getDouble("x"), rs.getDouble("y"), rs.getDouble("z"), rs.getFloat("yaw"), rs.getFloat("pitch"));
                if (l != null) m.put(rs.getString("name").toLowerCase(), l);
            }
            return m;
        }).thenAccept(warps::putAll);
    }

    private static Location loc(String world, double x, double y, double z, float yaw, float pitch) {
        World w = Bukkit.getWorld(world);
        return w == null ? null : new Location(w, x, y, z, yaw, pitch);
    }

    // ---------------- spawn
    public Location spawn() {
        var c = plugin.getConfig();
        if (!c.isString("spawn.world")) return null;
        return loc(c.getString("spawn.world"), c.getDouble("spawn.x"), c.getDouble("spawn.y"), c.getDouble("spawn.z"), (float) c.getDouble("spawn.yaw"), (float) c.getDouble("spawn.pitch"));
    }

    public void setSpawn(Location l) {
        var c = plugin.getConfig();
        c.set("spawn.world", l.getWorld().getName());
        c.set("spawn.x", l.getX());
        c.set("spawn.y", l.getY());
        c.set("spawn.z", l.getZ());
        c.set("spawn.yaw", l.getYaw());
        c.set("spawn.pitch", l.getPitch());
        plugin.saveConfig();
        l.getWorld().setSpawnLocation(l);
    }

    // ---------------- warps
    public Map<String, Location> warps() { return warps; }

    public void setWarp(String name, Location l) {
        warps.put(name.toLowerCase(), l);
        plugin.db().update("REPLACE INTO warps (name, world, x, y, z, yaw, pitch) VALUES (?, ?, ?, ?, ?, ?, ?)",
                name.toLowerCase(), l.getWorld().getName(), l.getX(), l.getY(), l.getZ(), l.getYaw(), l.getPitch());
    }

    public boolean delWarp(String name) {
        if (warps.remove(name.toLowerCase()) == null) return false;
        plugin.db().update("DELETE FROM warps WHERE name = ?", name.toLowerCase());
        return true;
    }

    // ---------------- homes
    public CompletableFuture<Map<String, Location>> homes(Player p) {
        Map<String, Location> cached = homes.get(p.getUniqueId());
        if (cached != null) return CompletableFuture.completedFuture(cached);
        return plugin.db().query("SELECT * FROM homes WHERE owner = ?", rs -> {
            Map<String, Location> m = new TreeMap<>();
            while (rs.next()) {
                Location l = loc(rs.getString("world"), rs.getDouble("x"), rs.getDouble("y"), rs.getDouble("z"), rs.getFloat("yaw"), rs.getFloat("pitch"));
                if (l != null) m.put(rs.getString("name"), l);
            }
            return m;
        }, p.getUniqueId().toString()).thenApply(m -> {
            Map<String, Location> c = new ConcurrentHashMap<>(m);
            homes.put(p.getUniqueId(), c);
            return c;
        });
    }

    public void setHome(Player p, String name, Location l) {
        homes.computeIfAbsent(p.getUniqueId(), k -> new ConcurrentHashMap<>()).put(name, l);
        plugin.db().update("REPLACE INTO homes (owner, name, world, x, y, z, yaw, pitch) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
                p.getUniqueId().toString(), name, l.getWorld().getName(), l.getX(), l.getY(), l.getZ(), l.getYaw(), l.getPitch());
    }

    public void delHome(Player p, String name) {
        Map<String, Location> m = homes.get(p.getUniqueId());
        if (m != null) m.remove(name);
        plugin.db().update("DELETE FROM homes WHERE owner = ? AND name = ?", p.getUniqueId().toString(), name);
    }

    public void unload(Player p) { homes.remove(p.getUniqueId()); }

    /** Highest bezrobocie.homes.<n> permission, or the configured default. */
    public int homeLimit(Player p) {
        int limit = plugin.getConfig().getInt("homes.default-limit", 1);
        for (PermissionAttachmentInfo info : p.getEffectivePermissions()) {
            String perm = info.getPermission().toLowerCase();
            if (!info.getValue() || !perm.startsWith("bezrobocie.homes.")) continue;
            String n = perm.substring("bezrobocie.homes.".length());
            if (n.equals("*") || n.equals("unlimited")) return Integer.MAX_VALUE;
            try { limit = Math.max(limit, Integer.parseInt(n)); } catch (NumberFormatException ignored) {}
        }
        return limit;
    }
}
