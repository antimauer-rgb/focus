package pl.bezrobocie.core.commands;

import org.bukkit.command.CommandSender;
import pl.bezrobocie.core.BezrobocieCore;
import pl.bezrobocie.core.utils.Msg;

import java.util.List;
import java.util.Map;

public final class HelpCommand extends BaseCommand {
    public HelpCommand(BezrobocieCore plugin) { super(plugin); }

    @Override
    protected void execute(CommandSender s, String cmd, String label, String[] args) {
        List<Map<?, ?>> pages = plugin.cfg("help.yml").getMapList("pages");
        if (pages.isEmpty()) return;
        int page = 1;
        if (args.length > 0) {
            try { page = Integer.parseInt(args[0]); } catch (NumberFormatException e) { Msg.send(s, "general.invalid-number", "value", args[0]); return; }
        }
        page = Math.max(1, Math.min(pages.size(), page));
        Map<?, ?> p = pages.get(page - 1);
        Msg.sendRaw(s, "<dark_gray><st>          </st></dark_gray> <bold><gradient:#38bdf8:#818cf8>Pomoc</gradient></bold> <gray>— {title} <dark_gray>(<white>{page}</white>/<white>{pages}</white>) <st>          </st>",
                "title", String.valueOf(p.get("title")), "page", String.valueOf(page), "pages", String.valueOf(pages.size()));
        Object lines = p.get("lines");
        if (lines instanceof List<?> l) for (Object line : l) Msg.sendRaw(s, " <dark_gray>•</dark_gray> " + line);
        String prev = page > 1 ? "<click:run_command:'/pomoc " + (page - 1) + "'><hover:show_text:'Poprzednia strona'><white>« Poprzednia</white></hover></click>" : "<dark_gray>« Poprzednia";
        String next = page < pages.size() ? "<click:run_command:'/pomoc " + (page + 1) + "'><hover:show_text:'Następna strona'><white>Następna »</white></hover></click>" : "<dark_gray>Następna »";
        Msg.sendRaw(s, "   " + prev + "  <dark_gray>|</dark_gray>  " + next);
    }

    @Override
    protected List<String> complete(CommandSender s, String cmd, String[] args) {
        return List.of();
    }
}
