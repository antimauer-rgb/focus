package pl.tonycertified.focus.feature;

import net.minecraft.client.Minecraft;
import net.minecraft.resources.Identifier;
import pl.tonycertified.focus.mixin.GameRendererAccessor;
import pl.tonycertified.focus.module.Modules;

public final class MotionBlur {
    private MotionBlur() {}

    private static Identifier applied;
    private static int failures;

    public static void tick() {
        Minecraft mc = Minecraft.getInstance();
        var gr = mc.gameRenderer;
        if (gr == null) return;
        Identifier cur = gr.currentPostEffect();
        boolean ours = cur != null && cur.getNamespace().equals("focus");
        if (Modules.MOTION_BLUR.enabled && mc.level != null && failures < 3) {
            Identifier want = Identifier.fromNamespaceAndPath("focus", "motion_blur_" + Modules.BLUR_STRENGTH.i());
            if (cur == null || (ours && !cur.equals(want))) {
                try {
                    ((GameRendererAccessor) gr).focus$setPostEffect(want);
                    applied = want;
                } catch (Throwable t) {
                    failures++;
                }
            }
        } else if (ours) {
            gr.clearPostEffect();
            applied = null;
        }
    }
}
