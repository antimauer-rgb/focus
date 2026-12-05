package pl.bezrobocie.core.commands;

import org.bukkit.command.CommandSender;
import org.bukkit.entity.Player;
import pl.bezrobocie.core.BezrobocieCore;

import java.util.ArrayList;
import java.util.List;

public final class MessageCommands extends BaseCommand {
    public MessageCommands(BezrobocieCore plugin) { super(plugin); }

    @Override
    protected void execute(CommandSender s, String cmd, String label, String[] args) {
        Player p = player(s);
        if (p == null) return;
        switch (cmd) {
            case "msg" -> {
                if (args.length < 2) { usage(p, "/" + label + " <gracz> <wiadomość>"); return; }
                Player t = online(p, args[0]);
                if (t == null) return;
                plugin.messages().send(p, t, join(args, 1));
            }
            case "r" -> {
                if (args.length < 1) { usage(p, "/r <wiadomość>"); return; }
                plugin.messages().reply(p, join(args, 0));
            }
            case "ignore" -> {
                if (args.length < 1) { usage(p, "/ignore <gracz|list>"); return; }
                if (args[0].equalsIgnoreCase("list") || args[0].equalsIgnoreCase("lista")) { plugin.messages().listIgnores(p); return; }
                Player t = online(p, args[0]);
                if (t == null || t.equals(p)) return;
                plugin.messages().toggleIgnore(p, t);
            }
            case "socialspy" -> {
                if (!perm(p, "bezrobocie.socialspy.use")) return;
                plugin.messages().toggleSpy(p);
            }
            default -> {}
        }
    }

    @Override
    protected List<String> complete(CommandSender s, String cmd, String[] args) {
        if (args.length != 1 || cmd.equals("r") || cmd.equals("socialspy")) return List.of();
        List<String> l = new ArrayList<>(players());
        if (cmd.equals("ignore")) l.add("list");
        return l;
    }
}
