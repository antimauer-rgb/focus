package pl.bezrobocie.core.commands;

import org.bukkit.Bukkit;
import org.bukkit.command.CommandSender;
import org.bukkit.entity.Player;
import pl.bezrobocie.core.BezrobocieCore;
import pl.bezrobocie.core.utils.Msg;
import pl.bezrobocie.core.utils.TimeUtil;

import java.util.List;

public final class AuthAdminCommand extends BaseCommand {
    public AuthAdminCommand(BezrobocieCore plugin) { super(plugin); }

    @Override
    protected void execute(CommandSender s, String cmd, String label, String[] args) {
        if (!perm(s, "bezrobocie.auth.admin")) return;
        if (args.length < 1) { usage(s, "/auth <info|unregister|changepass|forcelogin|unpremium|reload> <gracz>"); return; }
        String sub = args[0].toLowerCase();
        if (sub.equals("reload")) {
            plugin.reloadAll();
            Msg.send(s, "general.reloaded");
            return;
        }
        if (args.length < 2) { usage(s, "/auth " + sub + " <gracz>"); return; }
        String name = args[1];
        switch (sub) {
            case "info" -> plugin.auth().lookup(name).thenAccept(u -> plugin.sync(() -> {
                if (!u.registered()) { Msg.send(s, "auth.admin-unknown", "player", name); return; }
                Msg.send(s, "auth.admin-info", "player", u.name, "registered", u.registered > 0 ? TimeUtil.date(u.registered) : "-",
                        "premium", u.premium ? "tak" : "nie", "ip", u.lastIp == null ? "-" : u.lastIp, "last", u.lastLogin > 0 ? TimeUtil.date(u.lastLogin) : "-");
            }));
            case "unregister" -> plugin.auth().adminUnregister(name).thenAccept(ok -> plugin.sync(() -> {
                Msg.send(s, ok ? "auth.admin-unregistered" : "auth.admin-unknown", "player", name);
                Player t = Bukkit.getPlayerExact(name);
                if (ok && t != null) t.kick(Msg.parse("<red>Twoje konto zostało usunięte. Wejdź ponownie i zarejestruj się."));
            }));
            case "changepass" -> {
                if (args.length < 3) { usage(s, "/auth changepass <gracz> <hasło>"); return; }
                plugin.auth().adminPassword(name, args[2]).thenAccept(ok -> plugin.sync(() -> Msg.send(s, ok ? "auth.admin-password" : "auth.admin-unknown", "player", name)));
            }
            case "forcelogin" -> {
                Player t = online(s, name);
                if (t == null) return;
                plugin.auth().forceLogin(t, true);
                Msg.send(s, "auth.admin-forcelogin", "player", t.getName());
            }
            case "unpremium" -> plugin.auth().adminUnpremium(name).thenAccept(ok -> plugin.sync(() -> Msg.send(s, ok ? "auth.admin-unpremium" : "auth.admin-unknown", "player", name)));
            default -> usage(s, "/auth <info|unregister|changepass|forcelogin|unpremium|reload> <gracz>");
        }
    }

    @Override
    protected List<String> complete(CommandSender sender, String cmd, String[] args) {
        if (args.length == 1) return List.of("info", "unregister", "changepass", "forcelogin", "unpremium", "reload");
        if (args.length == 2) return players();
        return List.of();
    }
}
