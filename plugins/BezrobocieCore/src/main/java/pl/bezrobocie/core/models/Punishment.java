package pl.bezrobocie.core.models;

public record Punishment(long id, String type, String targetName, String reason, String actor, long created, long expires) {
    public boolean permanent() { return expires <= 0; }
    public boolean expired() { return !permanent() && expires < System.currentTimeMillis(); }
}
