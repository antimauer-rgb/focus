package pl.bezrobocie.core.managers;

import net.kyori.adventure.text.Component;
import org.bukkit.Bukkit;
import org.bukkit.Material;
import org.bukkit.configuration.ConfigurationSection;
import org.bukkit.entity.Player;
import org.bukkit.event.inventory.ClickType;
import org.bukkit.inventory.ItemStack;
import org.bukkit.inventory.meta.ItemMeta;
import pl.bezrobocie.core.BezrobocieCore;
import pl.bezrobocie.core.gui.Menu;
import pl.bezrobocie.core.models.Listing;
import pl.bezrobocie.core.utils.Items;
import pl.bezrobocie.core.utils.Msg;
import pl.bezrobocie.core.utils.TimeUtil;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Player market priced in minerals. The in-memory map is the source of truth on the main
 * thread (so two buyers can never take the same listing); the database is written async.
 */
public final class MarketManager {
    private final BezrobocieCore plugin;
    private final Map<Long, Listing> listings = new ConcurrentHashMap<>();
    private final Map<String, Material> aliases = new HashMap<>();
    private final Map<Material, String> currencyNames = new LinkedHashMap<>();
    private final Set<Material> blocked = ConcurrentHashMap.newKeySet();
    private final Set<UUID> busy = ConcurrentHashMap.newKeySet();

    public MarketManager(BezrobocieCore plugin) {
        this.plugin = plugin;
        reload();
        plugin.db().query("SELECT * FROM market_listings ORDER BY id", rs -> {
            List<Listing> l = new ArrayList<>();
            while (rs.next()) {
                try {
                    Material cur = Material.matchMaterial(rs.getString("currency"));
                    if (cur == null) continue;
                    l.add(new Listing(rs.getLong("id"), UUID.fromString(rs.getString("seller")), rs.getString("seller_name"),
                            Items.fromBase64(rs.getString("item")), cur, rs.getInt("price"), rs.getLong("created")));
                } catch (Exception ignored) {}
            }
            return l;
        }).thenAccept(l -> l.forEach(x -> listings.put(x.id(), x)));
        Bukkit.getScheduler().runTaskTimer(plugin, this::expire, 20L * 60, 20L * 60 * 10);
    }

    public void reload() {
        aliases.clear();
        currencyNames.clear();
        blocked.clear();
        var cfg = plugin.cfg("market.yml");
        ConfigurationSection cs = cfg.getConfigurationSection("currencies");
        if (cs != null) for (String k : cs.getKeys(false)) {
            Material m = Material.matchMaterial(k);
            if (m == null) continue;
            currencyNames.put(m, cs.getString(k + ".name", k));
            aliases.put(k.toLowerCase(Locale.ROOT), m);
            for (String a : cs.getStringList(k + ".aliases")) aliases.put(a.toLowerCase(Locale.ROOT), m);
        }
        for (String b : cfg.getStringList("blocked-items")) {
            Material m = Material.matchMaterial(b);
            if (m != null) blocked.add(m);
        }
    }

    private int maxPrice() { return plugin.cfg("market.yml").getInt("max-price", 2304); }

    public Material currency(String alias) { return aliases.get(alias.toLowerCase(Locale.ROOT)); }

    public List<String> currencyAliases() {
        List<String> l = new ArrayList<>();
        var cs = plugin.cfg("market.yml").getConfigurationSection("currencies");
        if (cs != null) for (String k : cs.getKeys(false)) {
            List<String> a = cs.getStringList(k + ".aliases");
            l.add(a.isEmpty() ? k.toLowerCase() : a.get(0));
        }
        return l;
    }

    public String priceText(Material cur, int price) {
        return price + "x " + Msg.plain(Msg.parse(currencyNames.getOrDefault(cur, cur.name())));
    }

    public int countListings(UUID seller) {
        int n = 0;
        for (Listing l : listings.values()) if (l.seller().equals(seller)) n++;
        return n;
    }

    public int limit(Player p) {
        int limit = plugin.cfg("market.yml").getInt("default-limit", 5);
        for (var info : p.getEffectivePermissions()) {
            String perm = info.getPermission().toLowerCase();
            if (!info.getValue() || !perm.startsWith("bezrobocie.market.limit.")) continue;
            try { limit = Math.max(limit, Integer.parseInt(perm.substring("bezrobocie.market.limit.".length()))); } catch (NumberFormatException ignored) {}
        }
        return limit;
    }

    // ------------------------------------------------------------ listing
    public void list(Player p, String priceArg, String currencyArg) {
        if (!plugin.getConfig().getBoolean("market.enabled", true)) return;
        ItemStack hand = p.getInventory().getItemInMainHand();
        if (hand.getType().isAir()) { Msg.send(p, "market.no-item"); return; }
        if (blocked.contains(hand.getType())) { Msg.send(p, "market.blocked-item"); return; }
        Material cur = currency(currencyArg);
        if (cur == null) { Msg.send(p, "market.unknown-currency", "currency", currencyArg, "list", String.join(", ", currencyAliases())); return; }
        int price;
        try { price = Integer.parseInt(priceArg); } catch (NumberFormatException e) { price = -1; }
        if (price < 1 || price > maxPrice()) { Msg.send(p, "market.bad-price", "max", String.valueOf(maxPrice())); return; }
        int limit = limit(p);
        if (countListings(p.getUniqueId()) >= limit) { Msg.send(p, "market.limit", "limit", String.valueOf(limit)); return; }
        if (!busy.add(p.getUniqueId())) return;
        ItemStack item = hand.clone();
        p.getInventory().setItemInMainHand(null);
        long now = System.currentTimeMillis();
        int fPrice = price;
        plugin.db().insert("INSERT INTO market_listings (seller, seller_name, item, currency, price, created) VALUES (?, ?, ?, ?, ?, ?)",
                p.getUniqueId().toString(), p.getName(), Items.toBase64(item), cur.name(), price, now).whenComplete((id, err) -> plugin.sync(() -> {
            busy.remove(p.getUniqueId());
            if (err != null) {
                giveOrPayout(p.getUniqueId(), p, item);
                Msg.send(p, "general.database-error");
                return;
            }
            listings.put(id, new Listing(id, p.getUniqueId(), p.getName(), item, cur, fPrice, now));
            Msg.send(p, "market.listed", "item", Items.plainName(item), "price", priceText(cur, fPrice));
            if (plugin.cfg("market.yml").getBoolean("broadcast-new-listings")) {
                Bukkit.getOnlinePlayers().forEach(o -> { if (o != p) Msg.send(o, "market.listed", "item", p.getName() + ": " + Items.plainName(item), "price", priceText(cur, fPrice)); });
            }
        }));
    }

    // ------------------------------------------------------------ GUI
    public void open(Player p, int page) {
        List<Listing> all = new ArrayList<>(listings.values());
        all.sort((a, b) -> Long.compare(b.created(), a.created()));
        int pages = Math.max(1, (all.size() + 44) / 45);
        int pg = Math.max(0, Math.min(pages - 1, page));
        Menu m = new Menu(6, Msg.parse(Msg.rawString("market.title"), "page", String.valueOf(pg + 1), "pages", String.valueOf(pages)));
        for (int i = 0; i < 45 && pg * 45 + i < all.size(); i++) {
            Listing l = all.get(pg * 45 + i);
            m.set(i, display(l, l.seller().equals(p.getUniqueId()) ? "<yellow>To Twoja oferta" : "<green>Kliknij, aby kupić"), e -> buy(p, l.id(), pg));
        }
        ItemStack bar = Items.glass(Material.BLACK_STAINED_GLASS_PANE);
        for (int i = 45; i < 54; i++) m.set(i, bar);
        if (pg > 0) m.set(45, Items.of(Material.ARROW, "<white>« Poprzednia strona"), e -> open(p, pg - 1));
        if (pg < pages - 1) m.set(53, Items.of(Material.ARROW, "<white>Następna strona »"), e -> open(p, pg + 1));
        m.set(48, Items.of(Material.CHEST, "<gold>Moje oferty", "<gray>Anuluj swoje oferty"), e -> openMine(p));
        m.set(49, Items.of(Material.EMERALD, "<green>Jak sprzedawać?", "<gray>Weź przedmiot do ręki i wpisz:", "<white>/wystaw <cena> <waluta>", "<gray>np. <white>/wystaw 5 diamentów"));
        m.set(50, Items.of(Material.HOPPER, "<aqua>Odbierz zarobki", "<gray>/rynek odbierz"), e -> claim(p));
        m.open(p);
    }

    private ItemStack display(Listing l, String action) {
        ItemStack d = l.item().clone();
        ItemMeta meta = d.getItemMeta();
        List<Component> lore = meta.hasLore() ? new ArrayList<>(meta.lore()) : new ArrayList<>();
        lore.add(Component.empty());
        lore.add(Msg.item("<gray>Cena: <white>" + Msg.MM.escapeTags(priceText(l.currency(), l.price()))));
        lore.add(Msg.item("<gray>Sprzedawca: <white>" + Msg.MM.escapeTags(l.sellerName())));
        lore.add(Msg.item("<gray>Wystawiono: <white>" + TimeUtil.date(l.created())));
        lore.add(Msg.item(action));
        meta.lore(lore);
        d.setItemMeta(meta);
        return d;
    }

    public void openMine(Player p) {
        Menu m = new Menu(6, Msg.get("market.my-title"));
        int i = 0;
        for (Listing l : listings.values()) {
            if (!l.seller().equals(p.getUniqueId()) || i >= 45) continue;
            m.set(i++, display(l, "<red>Kliknij, aby anulować"), e -> cancel(p, l.id()));
        }
        ItemStack bar = Items.glass(Material.BLACK_STAINED_GLASS_PANE);
        for (int s = 45; s < 54; s++) m.set(s, bar);
        m.set(49, Items.of(Material.ARROW, "<white>« Wróć na rynek"), e -> open(p, 0));
        m.open(p);
    }

    private void buy(Player p, long id, int page) {
        Listing l = listings.get(id);
        if (l == null) { Msg.send(p, "market.gone"); open(p, page); return; }
        if (l.seller().equals(p.getUniqueId())) { Msg.send(p, "market.own"); return; }
        String price = priceText(l.currency(), l.price());
        if (Items.count(p.getInventory(), l.currency()) < l.price()) { Msg.send(p, "market.not-enough", "price", price); return; }
        // full-inventory protection: the item must fit after paying (paying can only free space)
        if (!Items.fits(p.getInventory(), l.item())) {
            ItemStack[] snapshot = p.getInventory().getStorageContents();
            Items.remove(p.getInventory(), l.currency(), l.price());
            boolean fits = Items.fits(p.getInventory(), l.item());
            p.getInventory().setStorageContents(snapshot);
            if (!fits) { Msg.send(p, "market.inventory-full"); return; }
        }
        if (listings.remove(id) == null) { Msg.send(p, "market.gone"); return; }
        Items.remove(p.getInventory(), l.currency(), l.price());
        p.getInventory().addItem(l.item().clone());
        plugin.db().update("DELETE FROM market_listings WHERE id = ?", id);
        Msg.send(p, "market.bought", "item", Items.plainName(l.item()), "price", price);
        p.playSound(p.getLocation(), org.bukkit.Sound.ENTITY_EXPERIENCE_ORB_PICKUP, 0.8f, 1.2f);
        // pay the seller
        Player seller = Bukkit.getPlayer(l.seller());
        if (seller != null && plugin.auth().isLoggedIn(seller) && Items.spaceFor(seller.getInventory(), new ItemStack(l.currency())) >= l.price()) {
            Items.stacks(l.currency(), l.price()).forEach(st -> seller.getInventory().addItem(st));
            Msg.send(seller, "market.sold", "item", Items.plainName(l.item()), "price", price);
        } else {
            plugin.db().update("INSERT INTO market_payouts (owner, currency, amount, item, created) VALUES (?, ?, ?, NULL, ?)", l.seller().toString(), l.currency().name(), l.price(), System.currentTimeMillis());
            if (seller != null) {
                Msg.send(seller, "market.sold", "item", Items.plainName(l.item()), "price", price);
                Msg.send(seller, "market.payouts-waiting");
            }
        }
        open(p, page);
    }

    private void cancel(Player p, long id) {
        Listing l = listings.get(id);
        if (l == null || !l.seller().equals(p.getUniqueId())) { Msg.send(p, "market.gone"); openMine(p); return; }
        if (!Items.fits(p.getInventory(), l.item())) { Msg.send(p, "market.inventory-full"); return; }
        listings.remove(id);
        p.getInventory().addItem(l.item().clone());
        plugin.db().update("DELETE FROM market_listings WHERE id = ?", id);
        Msg.send(p, "market.cancelled");
        openMine(p);
    }

    private void giveOrPayout(UUID owner, Player online, ItemStack item) {
        if (online != null && Items.fits(online.getInventory(), item)) online.getInventory().addItem(item);
        else plugin.db().update("INSERT INTO market_payouts (owner, currency, amount, item, created) VALUES (?, NULL, 0, ?, ?)", owner.toString(), Items.toBase64(item), System.currentTimeMillis());
    }

    /** Returns expired listings to their sellers (as payouts). */
    private void expire() {
        long days = plugin.cfg("market.yml").getLong("listing-expire-days", 7);
        if (days <= 0) return;
        long cutoff = System.currentTimeMillis() - days * 86_400_000L;
        for (Listing l : new ArrayList<>(listings.values())) {
            if (l.created() > cutoff) continue;
            if (listings.remove(l.id()) == null) continue;
            plugin.db().update("DELETE FROM market_listings WHERE id = ?", l.id());
            giveOrPayout(l.seller(), null, l.item());
        }
    }

    // ------------------------------------------------------------ payouts
    public void notifyPayouts(Player p) {
        plugin.db().query("SELECT COUNT(*) FROM market_payouts WHERE owner = ?", rs -> rs.next() ? rs.getInt(1) : 0, p.getUniqueId().toString())
                .thenAccept(n -> { if (n > 0) plugin.sync(() -> Msg.send(p, "market.payouts-waiting")); });
    }

    public void claim(Player p) {
        if (!busy.add(p.getUniqueId())) return;
        plugin.db().query("SELECT id, currency, amount, item FROM market_payouts WHERE owner = ? ORDER BY id", rs -> {
            List<Object[]> rows = new ArrayList<>();
            while (rs.next()) rows.add(new Object[]{rs.getLong(1), rs.getString(2), rs.getInt(3), rs.getString(4)});
            return rows;
        }, p.getUniqueId().toString()).whenComplete((rows, err) -> plugin.sync(() -> {
            busy.remove(p.getUniqueId());
            if (err != null) { Msg.send(p, "general.database-error"); return; }
            if (rows.isEmpty()) { Msg.send(p, "market.no-payouts"); return; }
            Map<String, Integer> summary = new LinkedHashMap<>();
            boolean full = false;
            for (Object[] r : rows) {
                long id = (long) r[0];
                if (r[3] != null) {
                    ItemStack it;
                    try { it = Items.fromBase64((String) r[3]); } catch (Exception e) { plugin.db().update("DELETE FROM market_payouts WHERE id = ?", id); continue; }
                    if (!Items.fits(p.getInventory(), it)) { full = true; break; }
                    p.getInventory().addItem(it);
                    summary.merge(Items.plainName(it), 1, Integer::sum);
                    plugin.db().update("DELETE FROM market_payouts WHERE id = ?", id);
                    continue;
                }
                Material cur = Material.matchMaterial(String.valueOf(r[1]));
                int amount = (int) r[2];
                if (cur == null || amount <= 0) { plugin.db().update("DELETE FROM market_payouts WHERE id = ?", id); continue; }
                int space = Items.spaceFor(p.getInventory(), new ItemStack(cur));
                int give = Math.min(space, amount);
                if (give <= 0) { full = true; break; }
                Items.stacks(cur, give).forEach(st -> p.getInventory().addItem(st));
                summary.merge(priceText(cur, 1).replaceFirst("^1x ", ""), give, Integer::sum);
                if (give == amount) plugin.db().update("DELETE FROM market_payouts WHERE id = ?", id);
                else {
                    plugin.db().update("UPDATE market_payouts SET amount = ? WHERE id = ?", amount - give, id);
                    full = true;
                    break;
                }
            }
            if (!summary.isEmpty()) {
                List<String> parts = new ArrayList<>();
                summary.forEach((k, v) -> parts.add(v + "x " + k));
                Msg.send(p, "market.payouts", "payouts", String.join(", ", parts));
            }
            if (full) Msg.send(p, "market.inventory-full");
        }));
    }
}
