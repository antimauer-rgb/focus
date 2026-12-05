package pl.bezrobocie.core.commands;

import org.bukkit.Location;
import org.bukkit.command.CommandSender;
import org.bukkit.entity.Player;
import pl.bezrobocie.core.BezrobocieCore;
import pl.bezrobocie.core.utils.Msg;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

public final class TeleportCommands extends BaseCommand {
    public TeleportCommands(BezrobocieCore plugin) { super(plugin); }

    @Override
    protected void execute(CommandSender s, String cmd, String label, String[] args) {
        Player p = player(s);
        if (p == null) return;
        var loc = plugin.locations();
        switch (cmd) {
            case "spawn" -> {
                Location sp = loc.spawn();
                if (sp == null) { Msg.send(p, "teleport.spawn-missing"); return; }
                plugin.teleport().teleport(p, sp);
            }
            case "setspawn" -> {
                if (!perm(p, "bezrobocie.spawn.set")) return;
                loc.setSpawn(p.getLocation());
                Msg.send(p, "teleport.spawn-set");
            }
            case "warp" -> {
                if (!perm(p, "bezrobocie.warp.use")) return;
                if (args.length == 0) {
                    Msg.send(p, "teleport.warp-list", "warps", loc.warps().isEmpty() ? "-" : String.join(", ", loc.warps().keySet()));
                    return;
                }
                Location w = loc.warps().get(args[0].toLowerCase());
                if (w == null) { Msg.send(p, "teleport.warp-missing", "warp", args[0]); return; }
                if (!p.hasPermission("bezrobocie.warp.use." + args[0].toLowerCase()) && p.isPermissionSet("bezrobocie.warp.use." + args[0].toLowerCase())) {
                    Msg.send(p, "general.no-permission");
                    return;
                }
                plugin.teleport().teleport(p, w);
            }
            case "setwarp" -> {
                if (!perm(p, "bezrobocie.warp.set")) return;
                if (args.length == 0 || !args[0].matches("[A-Za-z0-9_-]{1,32}")) { usage(p, "/setwarp <nazwa>"); return; }
                loc.setWarp(args[0], p.getLocation());
                Msg.send(p, "teleport.warp-set", "warp", args[0].toLowerCase());
            }
            case "delwarp" -> {
                if (!perm(p, "bezrobocie.warp.delete")) return;
                if (args.length == 0) { usage(p, "/delwarp <nazwa>"); return; }
                Msg.send(p, loc.delWarp(args[0]) ? "teleport.warp-deleted" : "teleport.warp-missing", "warp", args[0]);
            }
            case "home" -> loc.homes(p).thenAccept(homes -> plugin.sync(() -> {
                if (homes.isEmpty()) { Msg.send(p, "teleport.no-homes"); return; }
                String name = args.length > 0 ? args[0] : (homes.containsKey("dom") ? "dom" : homes.size() == 1 ? homes.keySet().iterator().next() : null);
                if (name == null) { Msg.send(p, "teleport.home-list", "homes", String.join(", ", homes.keySet())); return; }
                Location h = homes.get(name);
                if (h == null) { Msg.send(p, "teleport.home-missing", "home", name); return; }
                plugin.teleport().teleport(p, h);
            }));
            case "sethome" -> {
                String name = args.length > 0 ? args[0] : "dom";
                if (!name.matches("[A-Za-z0-9_-]{1,32}")) { usage(p, "/sethome [nazwa]"); return; }
                Location here = p.getLocation();
                loc.homes(p).thenAccept(homes -> plugin.sync(() -> {
                    int limit = loc.homeLimit(p);
                    if (!homes.containsKey(name) && homes.size() >= limit) {
                        Msg.send(p, "teleport.home-limit", "limit", String.valueOf(limit));
                        return;
                    }
                    loc.setHome(p, name, here);
                    Msg.send(p, "teleport.home-set", "home", name);
                }));
            }
            case "delhome" -> {
                if (args.length == 0) { usage(p, "/delhome <nazwa>"); return; }
                loc.homes(p).thenAccept(homes -> plugin.sync(() -> {
                    if (!homes.containsKey(args[0])) { Msg.send(p, "teleport.home-missing", "home", args[0]); return; }
                    loc.delHome(p, args[0]);
                    Msg.send(p, "teleport.home-deleted", "home", args[0]);
                }));
            }
            case "tpa", "tpahere" -> {
                if (!perm(p, "bezrobocie.tpa.use")) return;
                if (args.length == 0) { usage(p, "/" + cmd + " <gracz>"); return; }
                Player t = online(p, args[0]);
                if (t == null) return;
                plugin.tpa().request(p, t, cmd.equals("tpahere"));
            }
            case "tpaccept" -> plugin.tpa().accept(p, args.length > 0 ? args[0] : null);
            case "tpdeny" -> plugin.tpa().deny(p, args.length > 0 ? args[0] : null);
            default -> {}
        }
    }

    @Override
    protected List<String> complete(CommandSender s, String cmd, String[] args) {
        if (args.length != 1) return List.of();
        return switch (cmd) {
            case "warp", "delwarp" -> new ArrayList<>(plugin.locations().warps().keySet());
            case "home", "delhome" -> {
                if (s instanceof Player p) {
                    Map<String, Location> h = plugin.locations().homes(p).getNow(Map.of());
                    yield new ArrayList<>(h.keySet());
                }
                yield List.of();
            }
            case "tpa", "tpahere", "tpaccept", "tpdeny" -> players();
            default -> List.of();
        };
    }
}
