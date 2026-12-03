package io.github.hienpham0344.stayfinder.config;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import javax.sql.DataSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.core.io.ClassPathResource;
import org.springframework.core.io.Resource;
import org.springframework.stereotype.Component;

/** Fails startup when the database was not migrated with the shipped, unmodified migrations. */
@Component
@ConditionalOnProperty(name = "stayfinder.db.verify-migrations", havingValue = "true")
public class SchemaMigrationVerifier implements ApplicationRunner {
    static final String MANIFEST = "db/migrations.sha256";
    private final DataSource dataSource;
    private final Resource manifest;

    @Autowired
    public SchemaMigrationVerifier(DataSource dataSource) {
        this(dataSource, new ClassPathResource(MANIFEST));
    }

    SchemaMigrationVerifier(DataSource dataSource, Resource manifest) {
        this.dataSource = dataSource;
        this.manifest = manifest;
    }

    @Override
    public void run(ApplicationArguments args) throws Exception {
        try (Connection connection = dataSource.getConnection()) {
            String product = connection.getMetaData().getDatabaseProductName();
            if (!"PostgreSQL".equalsIgnoreCase(product)) {
                return;
            }
            List<String> problems = verify(readManifest(), readApplied(connection));
            if (!problems.isEmpty()) {
                throw new IllegalStateException("Database schema is not migrated as expected ("
                        + String.join("; ", problems) + "). Run Backend/scripts/migrate-database.py "
                        + "or set VERIFY_MIGRATIONS=false.");
            }
        }
    }

    /** Returns one message per missing or mismatched migration (empty when consistent). */
    static List<String> verify(Map<String, String> expected, Map<String, String> applied) {
        List<String> problems = new ArrayList<>();
        expected.forEach((filename, sha) -> {
            String actual = applied.get(filename);
            if (actual == null) {
                problems.add("missing " + filename);
            } else if (!actual.equalsIgnoreCase(sha)) {
                problems.add("checksum mismatch " + filename);
            }
        });
        return problems;
    }

    Map<String, String> readManifest() throws IOException {
        Map<String, String> entries = new LinkedHashMap<>();
        try (BufferedReader reader = new BufferedReader(
                new InputStreamReader(manifest.getInputStream(), StandardCharsets.UTF_8))) {
            String line;
            while ((line = reader.readLine()) != null) {
                line = line.strip();
                if (line.isEmpty() || line.startsWith("#")) {
                    continue;
                }
                String[] parts = line.split("\\s+", 2);
                if (parts.length != 2) {
                    throw new IllegalStateException("Malformed migration manifest line: " + line);
                }
                entries.put(parts[1].strip().replaceFirst("^\\*", ""), parts[0]);
            }
        }
        if (entries.isEmpty()) {
            throw new IllegalStateException("Migration manifest is empty");
        }
        return entries;
    }

    private Map<String, String> readApplied(Connection connection) throws SQLException {
        Map<String, String> applied = new LinkedHashMap<>();
        try (PreparedStatement exists = connection.prepareStatement(
                "select to_regclass('stayfinder_meta.schema_migrations') is not null");
                ResultSet present = exists.executeQuery()) {
            present.next();
            if (!present.getBoolean(1)) {
                return applied;
            }
        }
        try (PreparedStatement query = connection.prepareStatement(
                "select filename, sha256 from stayfinder_meta.schema_migrations");
                ResultSet rows = query.executeQuery()) {
            while (rows.next()) {
                applied.put(rows.getString(1), rows.getString(2));
            }
        }
        return applied;
    }
}
