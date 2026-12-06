import nextEnv from "@next/env";

import { MigrationError, runMigrations } from "../lib/db/migrate.ts";
import { loadMigrations } from "../lib/db/migrations.ts";
import { getMigrationPool } from "../lib/db/pool.ts";
import { appRoleName, grantAll, roleExists } from "../lib/db/roles.ts";
import { loadMigrationEnv } from "./load-migration-env.ts";

nextEnv.loadEnvConfig(process.cwd());
loadMigrationEnv();

const pool = getMigrationPool();

try {
  const report = await runMigrations(pool, await loadMigrations());
  if (report.baselined.length > 0) {
    console.log("Base existante reconnue : ces migrations y étaient déjà, elles sont notées comme faites (et non rejouées) :");
    for (const name of report.baselined) console.log(`  ${name}`);
  }
  for (const name of report.applied) console.log(`Appliquée : ${name}`);
  console.log(report.applied.length === 0 ? "Rien à appliquer : le schéma est à jour." : `${report.applied.length} migration(s) appliquée(s).`);

  // The application's role gets what a new table needs, and loses what a new rule takes away: every time, so it cannot be forgotten.
  const role = appRoleName();
  if (await roleExists(pool, role)) {
    const granted = await grantAll(pool, role);
    console.log(`Droits du rôle ${role} remis à jour sur le schéma ${granted.schema} (lecture et écriture des lignes, rien d'autre).`);
    if (granted.withdrewPublicCreate) console.log("  Le droit de créer des objets dans ce schéma, qui était donné à tout le monde (PUBLIC), a été retiré.");
  } else {
    console.log(`Le rôle ${role} n'existe pas : l'application et les migrations utilisent le même accès. Pour les séparer : npm run db:roles -- setup`);
  }
  console.log("Database schema is ready.");
} catch (error) {
  const failure = error as { code?: string; cause?: { code?: string } } | null;
  if ((failure?.code ?? failure?.cause?.code) === "42501") {
    console.error("Cet accès ne peut pas modifier le schéma (c'est voulu pour le rôle de l'application). Lancez cette commande avec le rôle propriétaire :");
    console.error("  MIGRATION_DATABASE_URL=<url du propriétaire> npm run db:migrate   (ou la ligne MIGRATION_DATABASE_URL=... dans .env.migration)");
    console.error(error instanceof Error ? `\n${error.message}` : "");
  } else {
    console.error(error instanceof MigrationError || error instanceof Error ? error.message : error);
  }
  process.exitCode = 1;
} finally {
  await pool.end();
}
