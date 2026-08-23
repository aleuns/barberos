import { applyTestEnvOverrides, assertTestDatabaseUrl } from './test-env';
import { ensureDatabaseExists, resetTestDatabase } from './test-db';

const { databaseUrl } = applyTestEnvOverrides();

// Protección: sólo permite operaciones destructivas sobre una DB local *_test.
assertTestDatabaseUrl(databaseUrl);

ensureDatabaseExists(databaseUrl);

resetTestDatabase();
