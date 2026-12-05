package pl.tonycertified.focus.feature;

import com.google.gson.JsonObject;
import com.mojang.authlib.minecraft.UserApiService;
import com.mojang.authlib.yggdrasil.YggdrasilAuthenticationService;
import net.minecraft.client.Minecraft;
import net.minecraft.client.User;
import net.minecraft.client.multiplayer.ProfileKeyPairManager;
import pl.tonycertified.focus.Bridge;
import pl.tonycertified.focus.FocusClient;
import pl.tonycertified.focus.mixin.MinecraftAccessor;

import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;

/** In-game Microsoft account switching through the launcher (which owns the refresh tokens). */
public final class Accounts {
    private Accounts() {}

    public static UUID parseUuid(String s) {
        String h = s.replace("-", "");
        if (h.length() != 32) return UUID.nameUUIDFromBytes(("OfflinePlayer:" + s).getBytes());
        return UUID.fromString(h.replaceFirst("(\\w{8})(\\w{4})(\\w{4})(\\w{4})(\\w{12})", "$1-$2-$3-$4-$5"));
    }

    public static CompletableFuture<String> switchTo(String accountId) {
        JsonObject body = new JsonObject();
        body.addProperty("id", accountId);
        return Bridge.post("/v1/session", body).thenCompose(o -> {
            String name = o.get("name").getAsString();
            UUID uuid = parseUuid(o.get("uuid").getAsString());
            String token = o.get("token").getAsString();
            CompletableFuture<String> done = new CompletableFuture<>();
            Minecraft.getInstance().execute(() -> {
                try {
                    apply(name, uuid, token);
                    done.complete(name);
                } catch (Throwable t) {
                    FocusClient.LOG.error("Account switch failed", t);
                    done.completeExceptionally(t);
                }
            });
            return done;
        });
    }

    public static void apply(String name, UUID uuid, String token) {
        Minecraft mc = Minecraft.getInstance();
        MinecraftAccessor acc = (MinecraftAccessor) mc;
        User user = new User(name, uuid, token, Optional.empty(), Optional.empty());
        acc.focus$setUser(user);
        UserApiService api;
        try {
            api = new YggdrasilAuthenticationService(mc.getProxy()).createUserApiService(token);
        } catch (Exception e) {
            api = UserApiService.OFFLINE;
        }
        acc.focus$setUserApiService(api);
        acc.focus$setProfileKeyPairManager(ProfileKeyPairManager.create(api, user, mc.gameDirectory.toPath()));
        final UserApiService fApi = api;
        acc.focus$setUserPropertiesFuture(CompletableFuture.supplyAsync(() -> {
            try { return fApi.fetchProperties(); } catch (Exception e) { return UserApiService.OFFLINE_PROPERTIES; }
        }));
        acc.focus$setProfileFuture(CompletableFuture.supplyAsync(() -> mc.services().sessionService().fetchProfile(uuid, true)));
        mc.updateTitle();
    }
}
