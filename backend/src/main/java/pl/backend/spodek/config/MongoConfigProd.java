package pl.backend.spodek.config;

import com.mongodb.ConnectionString;
import com.mongodb.client.MongoClient;
import com.mongodb.client.MongoClients;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Profile;
import org.springframework.data.mongodb.config.AbstractMongoClientConfiguration;
import org.springframework.data.mongodb.core.MongoTemplate;

@Configuration
@Profile("prod")
public class MongoConfigProd extends AbstractMongoClientConfiguration {

    @Value("${MONGO_URI}")
    private String mongoUri;

    @Override
    @Bean
    public MongoClient mongoClient() {
        return MongoClients.create(mongoUri);
    }

    @Bean
    public MongoTemplate mongoTemplate() {
        return new MongoTemplate(mongoClient(), getDatabaseName());
    }

    @Override
    protected String getDatabaseName() {
        String uriDatabase = new ConnectionString(mongoUri).getDatabase();
        return (uriDatabase != null && !uriDatabase.isBlank()) ? uriDatabase : "spodek_prod";
    }

    @Override
    protected boolean autoIndexCreation() {
        return false;
    }
}
