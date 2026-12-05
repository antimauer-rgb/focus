package pl.bezrobocie.core.listeners;

import io.papermc.paper.event.player.AsyncChatEvent;
import net.kyori.adventure.text.Component;
import net.kyori.adventure.text.minimessage.tag.resolver.Placeholder;
import net.kyori.adventure.text.minimessage.tag.resolver.TagResolver;
import org.bukkit.entity.Player;
import org.bukkit.event.EventHandler;
import org.bukkit.event.EventPriority;
import org.bukkit.event.Listener;
import pl.bezrobocie.core.BezrobocieCore;
import pl.bezrobocie.core.utils.Msg;

import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

public final class ChatListener implements Listener {
    private final BezrobocieCore plugin;
    private final Map<UUID, Long> lastMessage = new ConcurrentHashMap<>();
    private final Map<UUID, String> lastText = new ConcurrentHashMap<>();

    public ChatListener(BezrobocieCore plugin) { this.plugin = plugin; }

    @EventHandler(priority = EventPriority.HIGH, ignoreCancelled = true)
    public void onChat(AsyncChatEvent e) {
        Player p = e.getPlayer();
        if (plugin.punishments().isMuted(p)) {
            e.setCancelled(true);
            plugin.punishments().sendMuted(p);
            return;
        }
        String text = Msg.plain(e.message()).trim();
        if (!p.hasPermission("bezrobocie.chat.bypass")) {
            long cd = plugin.getConfig().getLong("chat.cooldown-ms", 1500);
            long now = System.currentTimeMillis();
            Long last = lastMessage.get(p.getUniqueId());
            if (last != null && now - last < cd) {
                e.setCancelled(true);
                Msg.send(p, "moderation.chat-cooldown", "seconds", String.format(java.util.Locale.ROOT, "%.1f", cd / 1000.0));
                return;
            }
            if (plugin.getConfig().getBoolean("chat.block-repeated", true) && text.equalsIgnoreCase(lastText.get(p.getUniqueId()))) {
                e.setCancelled(true);
                Msg.send(p, "moderation.chat-repeat");
                return;
            }
            lastMessage.put(p.getUniqueId(), now);
            lastText.put(p.getUniqueId(), text);
        }
        // viewers who ignore the sender don't see the message
        e.viewers().removeIf(a -> a instanceof Player v && plugin.messages().isIgnoring(v, p));

        Component message = p.hasPermission("bezrobocie.chat.color") ? Msg.MM.deserialize(text) : Component.text(text);
        String format = plugin.getConfig().getString("chat.format", "{prefix}<white>{player}</white><dark_gray> » </dark_gray><gray>{message}");
        Component line = plugin.chat().render(p, format.replace("{message}", "<chat_message>"),
                TagResolver.resolver(Placeholder.component("chat_message", message)), "player", p.getName());
        e.renderer((source, displayName, msg, viewer) -> line);
    }

    public void forget(UUID id) {
        lastMessage.remove(id);
        lastText.remove(id);
    }
}
