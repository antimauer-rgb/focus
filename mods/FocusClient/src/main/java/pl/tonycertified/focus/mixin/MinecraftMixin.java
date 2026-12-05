package pl.tonycertified.focus.mixin;

import net.minecraft.SharedConstants;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.gui.screens.TitleScreen;
import net.minecraft.world.InteractionHand;
import net.minecraft.world.phys.HitResult;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.ModifyVariable;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;
import pl.tonycertified.focus.Bridge;
import pl.tonycertified.focus.gui.FocusTitleScreen;
import pl.tonycertified.focus.module.Modules;

@Mixin(Minecraft.class)
public abstract class MinecraftMixin {
    private static boolean focus$readySent = false;

    @Inject(method = "createTitle", at = @At("RETURN"), cancellable = true)
    private void focus$title(CallbackInfoReturnable<String> cir) {
        cir.setReturnValue("Focus " + SharedConstants.getCurrentVersion().name());
    }

    @ModifyVariable(method = "setScreen", at = @At("HEAD"), argsOnly = true)
    private Screen focus$replaceTitle(Screen screen) {
        if (screen instanceof TitleScreen && Modules.MENU.enabled) {
            if (!focus$readySent) {
                focus$readySent = true;
                Bridge.ready();
            }
            return new FocusTitleScreen();
        }
        if (screen instanceof FocusTitleScreen && !focus$readySent) {
            focus$readySent = true;
            Bridge.ready();
        }
        return screen;
    }

    /** 1.7 animations: keep swinging while eating/drinking/drawing a bow if attack is held on a block. */
    @Inject(method = "continueAttack", at = @At("HEAD"))
    private void focus$swingWhileUsing(boolean leftClick, CallbackInfo ci) {
        Minecraft mc = (Minecraft) (Object) this;
        if (!leftClick || mc.player == null || !mc.player.isUsingItem()) return;
        if (!Modules.OLD_ANIM.enabled || !Modules.ANIM_SWING_USE.on()) return;
        if (mc.hitResult == null || mc.hitResult.getType() != HitResult.Type.BLOCK) return;
        var p = mc.player;
        if (!p.swinging || p.swingTime >= 3 || p.swingTime < 0) {
            p.swingTime = -1;
            p.swinging = true;
            p.swingingArm = InteractionHand.MAIN_HAND;
        }
    }
}
