package pl.tonycertified.bezrobocie;

import org.bukkit.NamespacedKey;
import org.bukkit.command.CommandExecutor;
import org.bukkit.command.PluginCommand;
import org.bukkit.command.TabCompleter;
import org.bukkit.plugin.PluginManager;
import org.bukkit.plugin.java.JavaPlugin;

/**
 * BezrobocieZima — zasiłek na zimę.
 * <ul>
 *   <li>/zasilek (lub klik w Urzędnika) — losowanie w stylu skrzynki CS:GO, raz na 24h per UUID</li>
 *   <li>Karta MultiSport — PDC + timestamp wygaśnięcia (72h), nie do podrobienia w kowadle</li>
 *   <li>Opuszczone Metro — bramki wpuszczające tylko z ważną kartą</li>
 * </ul>
 */
public final class BezrobocieZima extends JavaPlugin {
    private Cooldowns cooldowns;
    private MetroZone metro;
    private NamespacedKey cardExpiresKey;
    private NamespacedKey cardIdKey;
    private NamespacedKey npcKey;

    @Override
    public void onEnable() {
        saveDefaultConfig();
        cardExpiresKey = new NamespacedKey(this, "multisport_expires_at");
        cardIdKey = new NamespacedKey(this, "multisport_id");
        npcKey = new NamespacedKey(this, "urzednik");
        cooldowns = new Cooldowns(this);
        metro = new MetroZone(this);

        ZasilekCommand zasilek = new ZasilekCommand(this);
        bind("zasilek", zasilek, zasilek);
        MetroCommand metroCmd = new MetroCommand(this);
        bind("metro", metroCmd, metroCmd);

        PluginManager pm = getServer().getPluginManager();
        pm.registerEvents(new RollGui.Guard(), this);
        pm.registerEvents(new NpcListener(this, zasilek), this);
        pm.registerEvents(new CardGuard(this), this);
        pm.registerEvents(metro, this);
        metro.start();
        getLogger().info("Zima idzie, zasiłek czeka. Plugin gotowy.");
    }

    @Override
    public void onDisable() {
        RollGui.finishAll();
        if (cooldowns != null) cooldowns.save();
    }

    private void bind(String name, CommandExecutor exec, TabCompleter tab) {
        PluginCommand c = getCommand(name);
        if (c == null) {
            getLogger().warning("Brak komendy " + name + " w plugin.yml");
            return;
        }
        c.setExecutor(exec);
        c.setTabCompleter(tab);
    }

    public Cooldowns cooldowns() { return cooldowns; }
    public MetroZone metro() { return metro; }
    public NamespacedKey cardExpiresKey() { return cardExpiresKey; }
    public NamespacedKey cardIdKey() { return cardIdKey; }
    public NamespacedKey npcKey() { return npcKey; }
}
