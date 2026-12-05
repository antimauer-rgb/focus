package pl.bezrobocie.core.commands;

import org.bukkit.command.CommandSender;
import org.bukkit.entity.Player;
import pl.bezrobocie.core.BezrobocieCore;

import java.util.List;

public final class MarketCommands extends BaseCommand {
    public MarketCommands(BezrobocieCore plugin) { super(plugin); }

    @Override
    protected void execute(CommandSender s, String cmd, String label, String[] args) {
        Player p = player(s);
        if (p == null) return;
        if (!plugin.getConfig().getBoolean("market.enabled", true)) return;
        if (cmd.equals("wystaw")) {
            if (args.length < 2) { usage(p, "/wystaw <cena> <waluta>  (np. /wystaw 5 diamentów)"); return; }
            plugin.market().list(p, args[0], args[1]);
            return;
        }
        String sub = args.length > 0 ? args[0].toLowerCase() : "";
        switch (sub) {
            case "odbierz", "claim" -> plugin.market().claim(p);
            case "moje", "mine" -> plugin.market().openMine(p);
            default -> plugin.market().open(p, 0);
        }
    }

    @Override
    protected List<String> complete(CommandSender s, String cmd, String[] args) {
        if (cmd.equals("wystaw")) {
            if (args.length == 1) return List.of("1", "5", "10", "32", "64");
            if (args.length == 2) return plugin.market().currencyAliases();
            return List.of();
        }
        return args.length == 1 ? List.of("odbierz", "moje") : List.of();
    }
}
