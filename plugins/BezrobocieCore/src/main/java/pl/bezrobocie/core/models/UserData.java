package pl.bezrobocie.core.models;

/** Cached row of the users table. */
public final class UserData {
    public final String nameLower;
    public String name;
    public String uuid;
    public String passwordHash;
    public boolean premium;
    public String lastIp;
    public long registered;
    public long lastLogin;
    public int kills;
    public int deaths;

    public UserData(String name) {
        this.name = name;
        this.nameLower = name.toLowerCase();
    }

    public boolean registered() { return passwordHash != null && !passwordHash.isEmpty(); }
}
