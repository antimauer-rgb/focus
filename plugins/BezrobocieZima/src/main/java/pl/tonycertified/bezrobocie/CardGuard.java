package pl.tonycertified.bezrobocie;

import org.bukkit.event.EventHandler;
import org.bukkit.event.Listener;
import org.bukkit.event.inventory.PrepareAnvilEvent;
import org.bukkit.event.inventory.PrepareItemCraftEvent;
import org.bukkit.inventory.ItemStack;

/** Karta MultiSport nie przechodzi przez kowadło ani crafting (żadnych przeróbek / podróbek). */
final class CardGuard implements Listener {
    private final BezrobocieZima plugin;

    CardGuard(BezrobocieZima plugin) {
        this.plugin = plugin;
    }

    @EventHandler
    public void onAnvil(PrepareAnvilEvent e) {
        for (ItemStack it : e.getInventory().getContents()) {
            if (MultiSportCard.isCard(plugin, it)) {
                e.setResult(null);
                return;
            }
        }
    }

    @EventHandler
    public void onCraft(PrepareItemCraftEvent e) {
        for (ItemStack it : e.getInventory().getMatrix()) {
            if (MultiSportCard.isCard(plugin, it)) {
                e.getInventory().setResult(null);
                return;
            }
        }
    }
}
