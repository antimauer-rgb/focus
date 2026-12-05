package pl.bezrobocie.core;

import org.bukkit.Bukkit;
import org.bukkit.command.PluginCommand;
import org.bukkit.command.TabExecutor;
import org.bukkit.configuration.file.YamlConfiguration;
import org.bukkit.plugin.java.JavaPlugin;
import pl.bezrobocie.core.auth.PremiumHandler;
import pl.bezrobocie.core.commands.*;
import pl.bezrobocie.core.database.Database;
import pl.bezrobocie.core.listeners.*;
import pl.bezrobocie.core.managers.*;
import pl.bezrobocie.core.tasks.BroadcastTask;
import pl.bezrobocie.core.utils.Msg;

import java.io.File;
import java.util.HashMap;
import java.util.Map;
import java.util.logging.Level;

public final class BezrobocieCore extends JavaPlugin {
    private static BezrobocieCore instance;

    private Database database;
    private final Map<String, YamlConfiguration> configs = new HashMap<>();

    private AuthManager auth;
    private TeleportManager teleport;
    private LocationManager locations;
    private TpaManager tpa;
    private CombatManager combat;
    private MessageManager messages;
    private PunishmentManager punishments;
    private CrateManager crates;
    private MarketManager market;
    private ScoreboardManager scoreboards;
    private ChatManager chat;
    private BroadcastTask broadcast;
    private PremiumHandler premium;

    public static BezrobocieCore get() { return instance; }

    @Override
    public void onEnable() {
        instance = this;
        saveDefaultConfig();
        for (String f : new String[]{"messages.yml", "market.yml", "crates.yml", "motd.yml", "broadcast.yml", "scoreboard.yml", "help.yml"}) {
            if (!new File(getDataFolder(), f).exists()) saveResource(f, false);
        }
        loadConfigs();

        database = new Database(this);
        try {
            database.connect(getConfig().getConfigurationSection("database"));
        } catch (Exception e) {
            getLogger().log(Level.SEVERE, "Nie można połączyć z bazą danych — wyłączam plugin.", e);
            Bukkit.getPluginManager().disablePlugin(this);
            return;
        }

        auth = new AuthManager(this);
        teleport = new TeleportManager(this);
        locations = new LocationManager(this);
        tpa = new TpaManager(this);
        combat = new CombatManager(this);
        messages = new MessageManager(this);
        punishments = new PunishmentManager(this);
        crates = new CrateManager(this);
        market = new MarketManager(this);
        scoreboards = new ScoreboardManager(this);
        chat = new ChatManager(this);
        broadcast = new BroadcastTask(this);

        var pm = Bukkit.getPluginManager();
        pm.registerEvents(new AuthListener(this), this);
        pm.registerEvents(new PlayerListener(this), this);
        pm.registerEvents(new CombatListener(this), this);
        pm.registerEvents(new ChatListener(this), this);
        pm.registerEvents(new MotdListener(this), this);
        pm.registerEvents(new CrateListener(this), this);
        pm.registerEvents(new GuiListener(), this);

        register("register", new AuthCommands(this));
        register("login", new AuthCommands(this));
        register("changepassword", new AuthCommands(this));
        register("premium", new AuthCommands(this));
        register("auth", new AuthAdminCommand(this));
        TeleportCommands tp = new TeleportCommands(this);
        for (String c : new String[]{"spawn", "setspawn", "warp", "setwarp", "delwarp", "home", "sethome", "delhome", "tpa", "tpahere", "tpaccept", "tpdeny"}) register(c, tp);
        MessageCommands mc = new MessageCommands(this);
        for (String c : new String[]{"msg", "r", "ignore", "socialspy"}) register(c, mc);
        register("crate", new CrateCommand(this));
        UtilityCommands uc = new UtilityCommands(this);
        for (String c : new String[]{"wb", "ec", "trash", "hat", "gm", "fly", "heal", "feed"}) register(c, uc);
        ModerationCommands mod = new ModerationCommands(this);
        for (String c : new String[]{"mute", "unmute", "kick", "ban", "unban"}) register(c, mod);
        MarketCommands mk = new MarketCommands(this);
        register("rynek", mk);
        register("wystaw", mk);
        register("pomoc", new HelpCommand(this));
        register("bezrobocie", new AdminCommand(this));

        if (pm.getPlugin("packetevents") != null) {
            try {
                premium = new PremiumHandler(this);
                premium.register();
                getLogger().info("PacketEvents wykryty — logowanie premium aktywne.");
            } catch (Throwable t) {
                premium = null;
                getLogger().log(Level.WARNING, "Nie udało się włączyć obsługi premium (PacketEvents)", t);
            }
        } else {
            getLogger().warning("Brak PacketEvents — /premium jest wyłączone (gracze logują się hasłem).");
        }

        // players already online after /reload
        for (var p : Bukkit.getOnlinePlayers()) auth.forceLogin(p, false);
        getLogger().info("Bezrobocie.pl Core włączony.");
    }

    @Override
    public void onDisable() {
        if (scoreboards != null) scoreboards.shutdown();
        if (combat != null) combat.shutdown();
        if (premium != null) premium.unregister();
        if (database != null) database.close();
    }

    private void register(String name, TabExecutor exec) {
        PluginCommand cmd = getCommand(name);
        if (cmd == null) {
            getLogger().warning("Brak komendy w plugin.yml: " + name);
            return;
        }
        cmd.setExecutor(exec);
        cmd.setTabCompleter(exec);
    }

    public void loadConfigs() {
        reloadConfig();
        configs.clear();
        for (String f : new String[]{"messages.yml", "market.yml", "crates.yml", "motd.yml", "broadcast.yml", "scoreboard.yml", "help.yml"}) {
            configs.put(f, YamlConfiguration.loadConfiguration(new File(getDataFolder(), f)));
        }
        Msg.load(configs.get("messages.yml"));
    }

    public void reloadAll() {
        loadConfigs();
        crates.reload();
        market.reload();
        scoreboards.reload();
        broadcast.reload();
    }

    public YamlConfiguration cfg(String file) { return configs.get(file); }

    public void saveCfg(String file) {
        try {
            configs.get(file).save(new File(getDataFolder(), file));
        } catch (Exception e) {
            getLogger().log(Level.WARNING, "Nie można zapisać " + file, e);
        }
    }

    public void sync(Runnable r) {
        if (Bukkit.isPrimaryThread()) r.run();
        else Bukkit.getScheduler().runTask(this, r);
    }

    public Database db() { return database; }
    public AuthManager auth() { return auth; }
    public TeleportManager teleport() { return teleport; }
    public LocationManager locations() { return locations; }
    public TpaManager tpa() { return tpa; }
    public CombatManager combat() { return combat; }
    public MessageManager messages() { return messages; }
    public PunishmentManager punishments() { return punishments; }
    public CrateManager crates() { return crates; }
    public MarketManager market() { return market; }
    public ScoreboardManager scoreboards() { return scoreboards; }
    public ChatManager chat() { return chat; }
    public PremiumHandler premium() { return premium; }
}
