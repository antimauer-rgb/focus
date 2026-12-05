package pl.bezrobocie.core.models;

import org.bukkit.Material;
import org.bukkit.inventory.ItemStack;

import java.util.UUID;

public record Listing(long id, UUID seller, String sellerName, ItemStack item, Material currency, int price, long created) {}
