package pl.tonycertified.focus.mixin;

import com.llamalad7.mixinextras.injector.ModifyExpressionValue;
import net.minecraft.client.renderer.LightTexture;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import pl.tonycertified.focus.module.Modules;

@Mixin(LightTexture.class)
public abstract class LightTextureMixin {
    /** The 3rd OptionInstance#get in updateLightTexture is options.gamma(). */
    @ModifyExpressionValue(method = "updateLightTexture", at = @At(value = "INVOKE", target = "Lnet/minecraft/client/OptionInstance;get()Ljava/lang/Object;", ordinal = 2))
    private Object focus$fullbright(Object original) {
        if (Modules.FULLBRIGHT.enabled && original instanceof Double) return 16.0;
        return original;
    }
}
