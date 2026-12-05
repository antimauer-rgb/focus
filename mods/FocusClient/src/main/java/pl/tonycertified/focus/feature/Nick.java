package pl.tonycertified.focus.feature;

import net.minecraft.client.Minecraft;
import net.minecraft.network.chat.Component;
import net.minecraft.network.chat.MutableComponent;
import pl.tonycertified.focus.module.Modules;

import java.util.List;

/** Client-side nick hider: swaps your real name for the chosen one in tab, nametags and chat. */
public final class Nick {
    private Nick() {}

    public static boolean active() {
        String n = Modules.NICK_NAME.get();
        return Modules.NICK.enabled && n != null && !n.isBlank() && Minecraft.getInstance().getUser() != null;
    }

    public static Component replace(Component c) {
        if (c == null) return null;
        String real = Minecraft.getInstance().getUser().getName();
        String fake = Modules.NICK_NAME.get();
        if (real.isEmpty() || !c.getString().contains(real)) return c;
        return rebuild(c, real, fake);
    }

    private static MutableComponent rebuild(Component c, String real, String fake) {
        MutableComponent out;
        var contents = c.getContents();
        if (contents instanceof net.minecraft.network.chat.contents.PlainTextContents.LiteralContents lit) {
            out = Component.literal(lit.text().replace(real, fake));
        } else if (contents instanceof net.minecraft.network.chat.contents.TranslatableContents tr) {
            Object[] args = tr.getArgs().clone();
            for (int i = 0; i < args.length; i++) {
                if (args[i] instanceof Component ac) args[i] = rebuild(ac, real, fake);
                else if (args[i] instanceof String s) args[i] = s.replace(real, fake);
            }
            out = Component.translatableWithFallback(tr.getKey(), tr.getFallback(), args);
        } else {
            out = c.plainCopy();
        }
        out.setStyle(c.getStyle());
        List<Component> sib = c.getSiblings();
        for (Component s : sib) out.append(rebuild(s, real, fake));
        return out;
    }
}
