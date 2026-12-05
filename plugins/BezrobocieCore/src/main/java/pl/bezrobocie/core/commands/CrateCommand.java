package pl.bezrobocie.core.commands;

import org.bukkit.block.Block;
import org.bukkit.command.CommandSender;
import org.bukkit.entity.Player;
import pl.bezrobocie.core.BezrobocieCore;
import pl.bezrobocie.core.utils.Msg;

import java.util.ArrayList;
import java.util.List;

public final class CrateCommand extends BaseCommand {
    public CrateCommand(BezrobocieCore plugin) { super(plugin); }

    @Override
    protected void execute(CommandSender s, String cmd, String label, String[] args) {
        var cm = plugin.crates();
        String sub = args.length > 0 ? args[0].toLowerCase() : "claim";
        switch (sub) {
            case "claim", "odbierz" -> {
                Player p = player(s);
                if (p != null) cm.claim(p);
            }
            case "list", "lista" -> Msg.send(s, "crates.list", "crates", String.join(", ", cm.crates().keySet()));
            case "preview", "podglad" -> {
                Player p = player(s);
                if (p == null) return;
                if (args.length < 2) { usage(s, "/crate preview <skrzynka>"); return; }
                var c = cm.crate(args[1]);
                if (c == null) { Msg.send(s, "crates.unknown", "crate", args[1]); return; }
                cm.preview(p, c);
            }
            case "give", "daj" -> {
                if (!perm(s, "bezrobocie.crate.admin")) return;
                if (args.length < 3) { usage(s, "/crate give <gracz|all> <skrzynka> [ilość]"); return; }
                var c = cm.crate(args[2]);
                if (c == null) { Msg.send(s, "crates.unknown", "crate", args[2]); return; }
                int amount = 1;
                if (args.length > 3) {
                    try { amount = Math.max(1, Math.min(2304, Integer.parseInt(args[3]))); }
                    catch (NumberFormatException ex) { Msg.send(s, "general.invalid-number", "value", args[3]); return; }
                }
                String crateName = Msg.plain(Msg.parse(c.display()));
                List<Player> targets = new ArrayList<>();
                if (args[1].equalsIgnoreCase("all") || args[1].equals("*")) targets.addAll(org.bukkit.Bukkit.getOnlinePlayers());
                else {
                    Player t = online(s, args[1]);
                    if (t == null) return;
                    targets.add(t);
                }
                for (Player t : targets) {
                    cm.giveKeys(t, c, amount);
                    Msg.send(t, "crates.received", "amount", String.valueOf(amount), "crate", crateName);
                }
                Msg.send(s, "crates.given", "amount", String.valueOf(amount), "crate", crateName, "player", targets.size() == 1 ? targets.get(0).getName() : "wszystkim (" + targets.size() + ")");
            }
            case "set", "ustaw" -> {
                if (!perm(s, "bezrobocie.crate.admin")) return;
                Player p = player(s);
                if (p == null) return;
                if (args.length < 2) { usage(s, "/crate set <skrzynka>"); return; }
                var c = cm.crate(args[1]);
                if (c == null) { Msg.send(s, "crates.unknown", "crate", args[1]); return; }
                Block b = p.getTargetBlockExact(5);
                if (b == null || b.getType().isAir()) { Msg.send(s, "crates.not-looking"); return; }
                cm.setBlock(b, c);
                Msg.send(s, "crates.set", "crate", c.id());
            }
            case "remove", "usun" -> {
                if (!perm(s, "bezrobocie.crate.admin")) return;
                Player p = player(s);
                if (p == null) return;
                Block b = p.getTargetBlockExact(5);
                if (b == null || !cm.removeBlock(b)) { Msg.send(s, "crates.not-looking"); return; }
                Msg.send(s, "crates.removed");
            }
            default -> usage(s, "/crate <claim|list|preview|give|set|remove>");
        }
    }

    @Override
    protected List<String> complete(CommandSender s, String cmd, String[] args) {
        boolean admin = s.hasPermission("bezrobocie.crate.admin");
        if (args.length == 1) return admin ? List.of("claim", "list", "preview", "give", "set", "remove") : List.of("claim", "list", "preview");
        String sub = args[0].toLowerCase();
        List<String> crates = new ArrayList<>(plugin.crates().crates().keySet());
        if (args.length == 2 && sub.equals("give")) { List<String> l = new ArrayList<>(players()); l.add("all"); return l; }
        if (args.length == 2 && (sub.equals("set") || sub.equals("preview"))) return crates;
        if (args.length == 3 && sub.equals("give")) return crates;
        if (args.length == 4 && sub.equals("give")) return List.of("1", "5", "10");
        return List.of();
    }
}
