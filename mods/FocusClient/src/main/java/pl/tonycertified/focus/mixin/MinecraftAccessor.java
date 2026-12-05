package pl.tonycertified.focus.mixin;

import com.mojang.authlib.minecraft.UserApiService;
import com.mojang.authlib.yggdrasil.ProfileResult;
import net.minecraft.client.Minecraft;
import net.minecraft.client.User;
import net.minecraft.client.multiplayer.ProfileKeyPairManager;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Mutable;
import org.spongepowered.asm.mixin.gen.Accessor;

import java.util.concurrent.CompletableFuture;

@Mixin(Minecraft.class)
public interface MinecraftAccessor {
    @Mutable @Accessor("user") void focus$setUser(User user);
    @Mutable @Accessor("userApiService") void focus$setUserApiService(UserApiService s);
    @Mutable @Accessor("profileKeyPairManager") void focus$setProfileKeyPairManager(ProfileKeyPairManager m);
    @Mutable @Accessor("profileFuture") void focus$setProfileFuture(CompletableFuture<ProfileResult> f);
    @Mutable @Accessor("userPropertiesFuture") void focus$setUserPropertiesFuture(CompletableFuture<UserApiService.UserProperties> f);
}
