package pl.bezrobocie.core.commands;

import org.bukkit.command.CommandSender;
import org.bukkit.entity.Player;
import pl.bezrobocie.core.BezrobocieCore;

import java.util.List;

public final class AuthCommands extends BaseCommand {
    public AuthCommands(BezrobocieCore plugin) { super(plugin); }

    @Override
    protected void execute(CommandSender sender, String cmd, String label, String[] args) {
        Player p = player(sender);
        if (p == null) return;
        switch (cmd) {
            case "register" -> {
                if (args.length < 2) { usage(p, "/register <hasło> <hasło>"); return; }
                plugin.auth().register(p, args[0], args[1]);
            }
            case "login" -> {
                if (args.length < 1) { usage(p, "/login <hasło>"); return; }
                plugin.auth().login(p, args[0], true);
            }
            case "changepassword" -> {
                if (args.length < 2) { usage(p, "/changepassword <stare> <nowe>"); return; }
                plugin.auth().changePassword(p, args[0], args[1]);
            }
            case "premium" -> plugin.auth().premium(p);
            default -> {}
        }
    }

    @Override
    protected List<String> complete(CommandSender sender, String cmd, String[] args) {
        return List.of();
    }
}
