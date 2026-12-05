package pl.bezrobocie.core.commands;

import org.bukkit.Bukkit;
import org.bukkit.command.CommandSender;
import org.bukkit.entity.Player;
import pl.bezrobocie.core.BezrobocieCore;
import pl.bezrobocie.core.utils.Msg;
import pl.bezrobocie.core.utils.TimeUtil;

import java.util.List;

public final class ModerationCommands extends BaseCommand {
    public ModerationCommands(BezrobocieCore plugin) { super(plugin); }

    private boolean protectedTarget(CommandSender s, Player t) {
        if (t != null && t.hasPermission("bezrobocie.moderation.bypass") && !(s instanceof org.bukkit.command.ConsoleCommandSender)) {
            Msg.send(s, "moderation.cannot-punish");
            return true;
        }
        return false;
    }

    @Override
    protected void execute(CommandSender s, String cmd, String label, String[] args) {
        String actor = s instanceof Player p ? p.getName() : "Konsola";
        switch (cmd) {
            case "kick" -> {
                if (!perm(s, "bezrobocie.moderation.kick")) return;
                if (args.length < 1) { usage(s, "/kick <gracz> [powód]"); return; }
                Player t = online(s, args[0]);
                if (t == null || protectedTarget(s, t)) return;
                String reason = args.length > 1 ? join(args, 1) : null;
                plugin.punishments().punish("KICK", t.getName(), t.getUniqueId(), reason, actor, 0).thenAccept(pun -> plugin.sync(() -> {
                    t.kick(Msg.get("moderation.kick-screen", "reason", pun.reason(), "actor", actor));
                    Msg.send(s, "moderation.kick-done", "player", t.getName());
                }));
            }
            case "ban", "mute" -> {
                boolean ban = cmd.equals("ban");
                if (!perm(s, ban ? "bezrobocie.moderation.ban" : "bezrobocie.moderation.mute")) return;
                if (args.length < 1) { usage(s, "/" + cmd + " <gracz> [czas] [powód]"); return; }
                String name = args[0];
                if (!name.matches("[A-Za-z0-9_]{3,16}")) { Msg.send(s, "general.player-not-found", "player", name); return; }
                Player t = Bukkit.getPlayerExact(name);
                if (protectedTarget(s, t)) return;
                long dur = 0;
                int reasonFrom = 1;
                if (args.length > 1) {
                    long d = TimeUtil.parse(args[1]);
                    if (d > 0) { dur = d; reasonFrom = 2; }
                }
                String reason = args.length > reasonFrom ? join(args, reasonFrom) : null;
                String type = ban ? "BAN" : "MUTE";
                plugin.punishments().punish(type, t != null ? t.getName() : name, t != null ? t.getUniqueId() : null, reason, actor, dur).thenAccept(pun -> plugin.sync(() -> {
                    String until = plugin.punishments().until(pun);
                    String shown = t != null ? t.getName() : name;
                    if (ban) {
                        if (t != null) t.kick(plugin.punishments().banScreen(pun));
                        Msg.send(s, "moderation.ban-done", "player", shown, "until", Msg.raw(until), "reason", pun.reason());
                        Bukkit.getOnlinePlayers().forEach(o -> Msg.send(o, "moderation.broadcast-ban", "player", shown, "actor", actor, "until", Msg.raw(until), "reason", pun.reason()));
                    } else {
                        if (t != null) {
                            plugin.punishments().applyMute(t.getUniqueId(), pun);
                            plugin.punishments().sendMuted(t);
                        }
                        Msg.send(s, "moderation.mute-done", "player", shown, "until", Msg.raw(until), "reason", pun.reason());
                        Bukkit.getOnlinePlayers().forEach(o -> { if (o != t) Msg.send(o, "moderation.broadcast-mute", "player", shown, "actor", actor, "until", Msg.raw(until)); });
                    }
                })).exceptionally(err -> { plugin.sync(() -> Msg.send(s, "general.database-error")); return null; });
            }
            case "unban", "unmute" -> {
                boolean ban = cmd.equals("unban");
                if (!perm(s, ban ? "bezrobocie.moderation.ban" : "bezrobocie.moderation.mute")) return;
                if (args.length < 1) { usage(s, "/" + cmd + " <gracz>"); return; }
                plugin.punishments().revoke(ban ? "BAN" : "MUTE", args[0]).thenAccept(ok -> plugin.sync(() ->
                        Msg.send(s, ok ? (ban ? "moderation.unban-done" : "moderation.unmute-done") : (ban ? "moderation.not-banned" : "moderation.not-muted"), "player", args[0])));
            }
            default -> {}
        }
    }

    @Override
    protected List<String> complete(CommandSender s, String cmd, String[] args) {
        if (args.length == 1) return players();
        if (args.length == 2 && (cmd.equals("ban") || cmd.equals("mute"))) return List.of("30m", "1h", "12h", "1d", "7d", "30d");
        return List.of();
    }
}
