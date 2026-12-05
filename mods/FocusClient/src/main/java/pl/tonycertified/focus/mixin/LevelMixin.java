package pl.tonycertified.focus.mixin;

import net.minecraft.client.multiplayer.ClientLevel;
import net.minecraft.world.level.Level;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;
import pl.tonycertified.focus.module.Modules;

@Mixin(Level.class)
public abstract class LevelMixin {
    @Inject(method = "getDayTime", at = @At("RETURN"), cancellable = true)
    private void focus$time(CallbackInfoReturnable<Long> cir) {
        if (Modules.TIME.enabled && (Object) this instanceof ClientLevel) {
            long day = cir.getReturnValueJ() / 24000L * 24000L;
            long t;
            if (Modules.TIME_CYCLE.on()) t = (System.currentTimeMillis() / 10L) % 24000L;
            else t = (long) ((Modules.TIME_VALUE.get() * 1000.0 + 18000.0) % 24000.0); // hour 6 = tick 0
            cir.setReturnValue(day + t);
        }
    }

    @Inject(method = "getRainLevel", at = @At("RETURN"), cancellable = true)
    private void focus$rain(float partial, CallbackInfoReturnable<Float> cir) {
        if (Modules.WEATHER.enabled && (Object) this instanceof ClientLevel) cir.setReturnValue(0f);
    }

    @Inject(method = "getThunderLevel", at = @At("RETURN"), cancellable = true)
    private void focus$thunder(float partial, CallbackInfoReturnable<Float> cir) {
        if (Modules.WEATHER.enabled && (Object) this instanceof ClientLevel) cir.setReturnValue(0f);
    }
}
