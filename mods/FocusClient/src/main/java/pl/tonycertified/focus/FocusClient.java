package pl.tonycertified.focus;

import com.mojang.blaze3d.platform.InputConstants;
import net.fabricmc.api.ClientModInitializer;
import net.fabricmc.fabric.api.client.event.lifecycle.v1.ClientLifecycleEvents;
import net.fabricmc.fabric.api.client.event.lifecycle.v1.ClientTickEvents;
import net.fabricmc.fabric.api.client.keybinding.v1.KeyBindingHelper;
import net.fabricmc.fabric.api.client.rendering.v1.hud.HudElementRegistry;
import net.fabricmc.fabric.api.client.rendering.v1.hud.VanillaHudElements;
import net.fabricmc.fabric.api.event.player.AttackEntityCallback;
import net.minecraft.client.KeyMapping;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.resources.Identifier;
import net.minecraft.world.InteractionResult;
import org.lwjgl.glfw.GLFW;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import pl.tonycertified.focus.feature.Crosshair;
import pl.tonycertified.focus.feature.Freelook;
import pl.tonycertified.focus.feature.MotionBlur;
import pl.tonycertified.focus.feature.Zoom;
import pl.tonycertified.focus.gui.FocusMenuScreen;
import pl.tonycertified.focus.gui.HudEditorScreen;
import pl.tonycertified.focus.module.HudModule;
import pl.tonycertified.focus.module.Modules;
import pl.tonycertified.focus.module.hud.Stats;

public class FocusClient implements ClientModInitializer {
    public static final String ID = "focus";
    public static final Logger LOG = LoggerFactory.getLogger("Focus Client");

    public static KeyMapping KEY_MENU, KEY_ZOOM, KEY_FREELOOK, KEY_HUD, KEY_MUSIC, KEY_MUSIC_TOGGLE, KEY_MUSIC_NEXT, KEY_MUSIC_PREV;

    @Override
    public void onInitializeClient() {
        // Touch the registry so every module + HUD element exists before config load.
        LOG.info("Focus Client — {} modules", Modules.ALL.size());
        Config.load();

        KeyMapping.Category cat = KeyMapping.Category.register(Identifier.fromNamespaceAndPath(ID, "main"));
        KEY_MENU = KeyBindingHelper.registerKeyBinding(new KeyMapping("key.focus.menu", InputConstants.Type.KEYSYM, GLFW.GLFW_KEY_RIGHT_SHIFT, cat));
        KEY_ZOOM = KeyBindingHelper.registerKeyBinding(new KeyMapping("key.focus.zoom", InputConstants.Type.KEYSYM, GLFW.GLFW_KEY_C, cat));
        KEY_FREELOOK = KeyBindingHelper.registerKeyBinding(new KeyMapping("key.focus.freelook", InputConstants.Type.KEYSYM, GLFW.GLFW_KEY_LEFT_ALT, cat));
        KEY_HUD = KeyBindingHelper.registerKeyBinding(new KeyMapping("key.focus.hud", InputConstants.Type.KEYSYM, GLFW.GLFW_KEY_UNKNOWN, cat));
        KEY_MUSIC = KeyBindingHelper.registerKeyBinding(new KeyMapping("key.focus.music", InputConstants.Type.KEYSYM, GLFW.GLFW_KEY_M, cat));
        KEY_MUSIC_TOGGLE = KeyBindingHelper.registerKeyBinding(new KeyMapping("key.focus.music_toggle", InputConstants.Type.KEYSYM, GLFW.GLFW_KEY_KP_5, cat));
        KEY_MUSIC_NEXT = KeyBindingHelper.registerKeyBinding(new KeyMapping("key.focus.music_next", InputConstants.Type.KEYSYM, GLFW.GLFW_KEY_KP_6, cat));
        KEY_MUSIC_PREV = KeyBindingHelper.registerKeyBinding(new KeyMapping("key.focus.music_prev", InputConstants.Type.KEYSYM, GLFW.GLFW_KEY_KP_4, cat));

        ClientTickEvents.END_CLIENT_TICK.register(FocusClient::tick);
        ClientLifecycleEvents.CLIENT_STOPPING.register(mc -> Config.save());

        AttackEntityCallback.EVENT.register((player, level, hand, entity, hit) -> {
            if (level.isClientSide() && player == Minecraft.getInstance().player) Stats.onAttack(entity);
            return InteractionResult.PASS;
        });

        HudElementRegistry.addLast(Identifier.fromNamespaceAndPath(ID, "hud"), (g, delta) -> renderHud(g));
        HudElementRegistry.replaceElement(VanillaHudElements.CROSSHAIR, vanilla -> (g, delta) -> {
            Minecraft mc = Minecraft.getInstance();
            if (Modules.CROSSHAIR.enabled && mc.options.getCameraType().isFirstPerson() && !mc.options.hideGui
                    && !(mc.screen instanceof HudEditorScreen) && !mc.getDebugOverlay().showDebugScreen()) {
                Crosshair.render(g);
            } else vanilla.render(g, delta);
        });

        Bridge.start();
    }

    private static void tick(Minecraft mc) {
        while (KEY_MENU.consumeClick()) {
            if (mc.screen == null) mc.setScreen(new FocusMenuScreen(null));
        }
        while (KEY_HUD.consumeClick()) {
            if (mc.screen == null) mc.setScreen(new HudEditorScreen(null));
        }
        while (KEY_MUSIC.consumeClick()) {
            if (mc.screen == null) mc.setScreen(new pl.tonycertified.focus.gui.MusicScreen(null));
        }
        while (KEY_MUSIC_TOGGLE.consumeClick()) pl.tonycertified.focus.feature.Music.control("toggle");
        while (KEY_MUSIC_NEXT.consumeClick()) pl.tonycertified.focus.feature.Music.control("next");
        while (KEY_MUSIC_PREV.consumeClick()) pl.tonycertified.focus.feature.Music.control("previous");
        pl.tonycertified.focus.feature.Music.tick(mc);
        Zoom.tick(KEY_ZOOM.isDown());
        Freelook.tick(KEY_FREELOOK.isDown());
        MotionBlur.tick();
        Stats.tick();

        if (mc.player != null && Modules.TOGGLE_SPRINT.enabled && mc.screen == null) {
            var p = mc.player;
            if (mc.options.keyUp.isDown() && !p.isShiftKeyDown() && !p.isUsingItem() && !p.horizontalCollision && p.getFoodData().getFoodLevel() > 6 && !p.isSprinting()) {
                p.setSprinting(true);
            }
        }
        Config.tick();
    }

    private static void renderHud(GuiGraphics g) {
        Minecraft mc = Minecraft.getInstance();
        if (mc.options.hideGui || mc.screen instanceof HudEditorScreen) return;
        if (mc.getDebugOverlay().showDebugScreen()) return;
        for (HudModule m : Modules.HUD) {
            if (!m.enabled) continue;
            drawModule(g, m, false);
        }
    }

    public static void drawModule(GuiGraphics g, HudModule m, boolean editor) {
        int sw = g.guiWidth(), sh = g.guiHeight();
        int x = m.px(sw), y = m.py(sh);
        // keep on screen
        x = Math.max(0, Math.min(sw - Math.round(m.w * m.scale), x));
        y = Math.max(0, Math.min(sh - Math.round(m.h * m.scale), y));
        var pose = g.pose();
        pose.pushMatrix();
        pose.translate(x, y);
        pose.scale(m.scale, m.scale);
        try {
            m.draw(g, editor);
        } catch (Exception e) {
            LOG.debug("HUD {} failed: {}", m.id, e.toString());
        }
        pose.popMatrix();
    }
}
