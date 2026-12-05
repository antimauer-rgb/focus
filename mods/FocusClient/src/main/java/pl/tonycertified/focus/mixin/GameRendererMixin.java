package pl.tonycertified.focus.mixin;

import com.mojang.blaze3d.vertex.PoseStack;
import net.minecraft.client.Camera;
import net.minecraft.client.renderer.GameRenderer;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;
import pl.tonycertified.focus.feature.Zoom;
import pl.tonycertified.focus.module.Modules;

@Mixin(GameRenderer.class)
public abstract class GameRendererMixin {
    @Inject(method = "getFov", at = @At("RETURN"), cancellable = true)
    private void focus$zoom(Camera camera, float partialTick, boolean useFovSetting, CallbackInfoReturnable<Float> cir) {
        float m = Zoom.fovMultiplier();
        if (m != 1f) cir.setReturnValue(cir.getReturnValueF() * m);
    }

    @Inject(method = "bobHurt", at = @At("HEAD"), cancellable = true)
    private void focus$noHurtCam(PoseStack pose, float partialTick, CallbackInfo ci) {
        if (Modules.NO_HURT_CAM.enabled) ci.cancel();
    }
}
