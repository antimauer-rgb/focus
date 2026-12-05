package pl.tonycertified.focus.mixin;

import com.llamalad7.mixinextras.injector.ModifyExpressionValue;
import net.minecraft.client.Minecraft;
import net.minecraft.client.MouseHandler;
import net.minecraft.client.input.MouseButtonInfo;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;
import pl.tonycertified.focus.feature.Zoom;
import pl.tonycertified.focus.module.hud.Stats;

@Mixin(MouseHandler.class)
public abstract class MouseHandlerMixin {
    @Inject(method = "onButton", at = @At("HEAD"))
    private void focus$cps(long window, MouseButtonInfo info, int action, CallbackInfo ci) {
        if (action == 1 && Minecraft.getInstance().screen == null) Stats.click(info.button());
    }

    @Inject(method = "onScroll", at = @At("HEAD"), cancellable = true)
    private void focus$zoomScroll(long window, double dx, double dy, CallbackInfo ci) {
        if (Minecraft.getInstance().screen == null && Zoom.scroll(dy)) ci.cancel();
    }

    @ModifyExpressionValue(method = "turnPlayer", at = @At(value = "INVOKE", target = "Lnet/minecraft/client/OptionInstance;get()Ljava/lang/Object;", ordinal = 0))
    private Object focus$zoomSensitivity(Object original) {
        if (original instanceof Double d && Zoom.active()) return Zoom.sensitivity(d);
        return original;
    }
}
