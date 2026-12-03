package io.github.hienpham0344.stayfinder.config;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import javax.sql.DataSource;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.datasource.DriverManagerDataSource;

class SchemaMigrationVerifierTest {
    @Test
    void springCanStartTheVerifierWithTheConfiguredDataSource() {
        new ApplicationContextRunner()
                .withPropertyValues("stayfinder.db.verify-migrations=true")
                .withBean(DataSource.class, DriverManagerDataSource::new)
                .withUserConfiguration(SchemaMigrationVerifier.class)
                .run(context -> assertThat(context).hasSingleBean(SchemaMigrationVerifier.class));
    }

    @Test
    void reportsMissingAndMismatchedMigrations() {
        List<String> problems = SchemaMigrationVerifier.verify(
                Map.of("000_a.sql", "aa", "001_b.sql", "bb", "002_c.sql", "cc"),
                Map.of("000_a.sql", "AA", "001_b.sql", "xx"));
        assertThat(problems).containsExactlyInAnyOrder("checksum mismatch 001_b.sql", "missing 002_c.sql");
    }

    @Test
    void acceptsConsistentState() {
        assertThat(SchemaMigrationVerifier.verify(Map.of("000_a.sql", "aa"), Map.of("000_a.sql", "aa", "extra.sql", "z")))
                .isEmpty();
    }

    @Test
    void parsesManifestAndRejectsMalformedOrEmpty() throws Exception {
        var ok = new SchemaMigrationVerifier(null, new ByteArrayResource("# c\nabc  000_a.sql\nde *001_b.sql\n".getBytes(StandardCharsets.UTF_8)));
        assertThat(ok.readManifest()).containsEntry("000_a.sql", "abc").containsEntry("001_b.sql", "de");
        var bad = new SchemaMigrationVerifier(null, new ByteArrayResource("lonely\n".getBytes(StandardCharsets.UTF_8)));
        assertThatThrownBy(bad::readManifest).isInstanceOf(IllegalStateException.class);
        var empty = new SchemaMigrationVerifier(null, new ByteArrayResource(new byte[0]));
        assertThatThrownBy(empty::readManifest).isInstanceOf(IllegalStateException.class);
    }

    @Test
    void shippedManifestMatchesMigrationFiles() throws Exception {
        var manifest = new SchemaMigrationVerifier(null, new ClassPathResource(SchemaMigrationVerifier.MANIFEST)).readManifest();
        Path dir = Path.of("db", "migrations");
        try (var files = Files.list(dir)) {
            List<Path> sql = files.filter(p -> p.getFileName().toString().endsWith(".sql")).toList();
            assertThat(sql.stream().map(p -> p.getFileName().toString())).containsExactlyInAnyOrderElementsOf(manifest.keySet());
            for (Path p : sql) {
                String digest = HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(Files.readAllBytes(p)));
                assertThat(manifest.get(p.getFileName().toString())).as(p.toString()).isEqualTo(digest);
            }
        }
    }
}
