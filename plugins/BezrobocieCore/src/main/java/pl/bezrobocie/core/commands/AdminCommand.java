package pl.bezrobocie.core.commands;

import org.bukkit.command.CommandSender;
import pl.bezrobocie.core.BezrobocieCore;
import pl.bezrobocie.core.utils.Msg;

import java.util.List;

public final class AdminCommand extends BaseCommand {
    public AdminCommand(BezrobocieCore plugin) { super(plugin); }

    @Override
    protected void execute(CommandSender s, String cmd, String label, String[] args) {
        if (!perm(s, "bezrobocie.admin")) return;
        if (args.length > 0 && args[0].equalsIgnoreCase("reload")) {
            plugin.reloadAll();
            Msg.send(s, "general.reloaded");
            return;
        }
        Msg.sendRaw(s, "{prefix}Bezrobocie.pl Core <white>" + plugin.getPluginMeta().getVersion() + "</white> <dark_gray>|</dark_gray> premium: " + (plugin.premium() != null ? "<green>tak" : "<red>nie") + " <dark_gray>|</dark_gray> baza: <white>" + (plugin.db().isMysql() ? "MySQL" : "SQLite"));
        usage(s, "/bezrobocie reload");
    }

    @Override
    protected List<String> complete(CommandSender s, String cmd, String[] args) {
        return args.length == 1 ? List.of("reload") : List.of();
    }
}
