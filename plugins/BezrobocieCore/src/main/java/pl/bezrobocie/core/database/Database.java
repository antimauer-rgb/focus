package pl.bezrobocie.core.database;

import com.zaxxer.hikari.HikariConfig;
import com.zaxxer.hikari.HikariDataSource;
import org.bukkit.configuration.ConfigurationSection;
import pl.bezrobocie.core.BezrobocieCore;

import java.io.File;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.logging.Level;

/** HikariCP pool (SQLite or MySQL) with async helpers returning CompletableFutures. */
public final class Database {
    @FunctionalInterface
    public interface Mapper<T> { T map(ResultSet rs) throws SQLException; }

    private final BezrobocieCore plugin;
    private HikariDataSource ds;
    private ExecutorService exec;
    private boolean mysql;

    public Database(BezrobocieCore plugin) { this.plugin = plugin; }

    public boolean isMysql() { return mysql; }

    public void connect(ConfigurationSection cfg) {
        mysql = "mysql".equalsIgnoreCase(cfg.getString("type", "sqlite"));
        HikariConfig hc = new HikariConfig();
        hc.setPoolName("Bezrobocie-Pool");
        if (mysql) {
            ConfigurationSection m = cfg.getConfigurationSection("mysql");
            hc.setDriverClassName("com.mysql.cj.jdbc.Driver");
            hc.setJdbcUrl("jdbc:mysql://" + m.getString("host") + ":" + m.getInt("port") + "/" + m.getString("database") + "?" + m.getString("params", ""));
            hc.setUsername(m.getString("user"));
            hc.setPassword(m.getString("password"));
            hc.setMaximumPoolSize(Math.max(2, cfg.getInt("pool-size", 8)));
            hc.addDataSourceProperty("cachePrepStmts", "true");
            hc.addDataSourceProperty("prepStmtCacheSize", "250");
        } else {
            File f = new File(plugin.getDataFolder(), cfg.getString("sqlite-file", "database.db"));
            hc.setDriverClassName("org.sqlite.JDBC");
            hc.setJdbcUrl("jdbc:sqlite:" + f.getAbsolutePath());
            hc.setMaximumPoolSize(1); // SQLite allows one writer
            hc.setConnectionInitSql("PRAGMA journal_mode=WAL;");
        }
        hc.setConnectionTimeout(10_000);
        ds = new HikariDataSource(hc);
        exec = Executors.newFixedThreadPool(mysql ? 4 : 1, r -> {
            Thread t = new Thread(r, "Bezrobocie-DB");
            t.setDaemon(true);
            return t;
        });
        createSchema();
    }

    private String id() { return mysql ? "BIGINT PRIMARY KEY AUTO_INCREMENT" : "INTEGER PRIMARY KEY AUTOINCREMENT"; }

    private void createSchema() {
        String[] ddl = {
                "CREATE TABLE IF NOT EXISTS users (name_lower VARCHAR(16) PRIMARY KEY, name VARCHAR(16) NOT NULL, uuid VARCHAR(36), password VARCHAR(100), premium INT DEFAULT 0, last_ip VARCHAR(64), registered BIGINT DEFAULT 0, last_login BIGINT DEFAULT 0, kills INT DEFAULT 0, deaths INT DEFAULT 0)",
                "CREATE TABLE IF NOT EXISTS homes (owner VARCHAR(36) NOT NULL, name VARCHAR(32) NOT NULL, world VARCHAR(64), x DOUBLE, y DOUBLE, z DOUBLE, yaw FLOAT, pitch FLOAT, PRIMARY KEY (owner, name))",
                "CREATE TABLE IF NOT EXISTS warps (name VARCHAR(32) PRIMARY KEY, world VARCHAR(64), x DOUBLE, y DOUBLE, z DOUBLE, yaw FLOAT, pitch FLOAT)",
                "CREATE TABLE IF NOT EXISTS ignores (owner VARCHAR(36) NOT NULL, target VARCHAR(36) NOT NULL, target_name VARCHAR(16), PRIMARY KEY (owner, target))",
                "CREATE TABLE IF NOT EXISTS punishments (id " + id() + ", type VARCHAR(8) NOT NULL, target_name VARCHAR(16) NOT NULL, target_uuid VARCHAR(36), reason VARCHAR(255), actor VARCHAR(32), created BIGINT, expires BIGINT, active INT DEFAULT 1)",
                "CREATE TABLE IF NOT EXISTS pending_rewards (id " + id() + ", owner VARCHAR(36) NOT NULL, item TEXT NOT NULL, created BIGINT)",
                "CREATE TABLE IF NOT EXISTS market_listings (id " + id() + ", seller VARCHAR(36) NOT NULL, seller_name VARCHAR(16), item TEXT NOT NULL, currency VARCHAR(32) NOT NULL, price INT NOT NULL, created BIGINT)",
                "CREATE TABLE IF NOT EXISTS market_payouts (id " + id() + ", owner VARCHAR(36) NOT NULL, currency VARCHAR(32), amount INT DEFAULT 0, item TEXT, created BIGINT)"
        };
        try (Connection c = ds.getConnection(); Statement st = c.createStatement()) {
            for (String s : ddl) st.execute(s);
            try { st.execute("CREATE INDEX idx_pun_target ON punishments (target_name)"); } catch (SQLException ignored) {}
        } catch (SQLException e) {
            plugin.getLogger().log(Level.SEVERE, "Nie udało się utworzyć tabel", e);
        }
    }

    private static void bind(PreparedStatement ps, Object... params) throws SQLException {
        for (int i = 0; i < params.length; i++) ps.setObject(i + 1, params[i]);
    }

    public CompletableFuture<Integer> update(String sql, Object... params) {
        return CompletableFuture.supplyAsync(() -> updateSync(sql, params), exec);
    }

    public int updateSync(String sql, Object... params) {
        try (Connection c = ds.getConnection(); PreparedStatement ps = c.prepareStatement(sql)) {
            bind(ps, params);
            return ps.executeUpdate();
        } catch (SQLException e) {
            plugin.getLogger().log(Level.WARNING, "SQL: " + sql, e);
            throw new RuntimeException(e);
        }
    }

    public CompletableFuture<Long> insert(String sql, Object... params) {
        return CompletableFuture.supplyAsync(() -> {
            try (Connection c = ds.getConnection(); PreparedStatement ps = c.prepareStatement(sql, Statement.RETURN_GENERATED_KEYS)) {
                bind(ps, params);
                ps.executeUpdate();
                try (ResultSet rs = ps.getGeneratedKeys()) {
                    return rs.next() ? rs.getLong(1) : -1L;
                }
            } catch (SQLException e) {
                plugin.getLogger().log(Level.WARNING, "SQL: " + sql, e);
                throw new RuntimeException(e);
            }
        }, exec);
    }

    public <T> CompletableFuture<T> query(String sql, Mapper<T> mapper, Object... params) {
        return CompletableFuture.supplyAsync(() -> querySync(sql, mapper, params), exec);
    }

    public <T> T querySync(String sql, Mapper<T> mapper, Object... params) {
        try (Connection c = ds.getConnection(); PreparedStatement ps = c.prepareStatement(sql)) {
            bind(ps, params);
            try (ResultSet rs = ps.executeQuery()) {
                return mapper.map(rs);
            }
        } catch (SQLException e) {
            plugin.getLogger().log(Level.WARNING, "SQL: " + sql, e);
            throw new RuntimeException(e);
        }
    }

    /** Runs arbitrary work on the database thread. */
    public <T> CompletableFuture<T> async(java.util.function.Supplier<T> work) {
        return CompletableFuture.supplyAsync(work, exec);
    }

    public void close() {
        if (exec != null) {
            exec.shutdown();
            try { exec.awaitTermination(10, TimeUnit.SECONDS); } catch (InterruptedException ignored) {}
        }
        if (ds != null) ds.close();
    }
}
