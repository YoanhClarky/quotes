import nextEnv from "@next/env";
import { Pool } from "pg";

import { dateAsText, getMigrationPool } from "../lib/db/pool.ts";
import {
  appRoleName,
  applyGrants,
  connectionUrlFor,
  createRole,
  grantAll,
  inspectRole,
  newPassword,
  roleExists,
  roleProblems,
  setRolePassword,
} from "../lib/db/roles.ts";
import { loadMigrationEnv } from "./load-migration-env.ts";

nextEnv.loadEnvConfig(process.cwd());
loadMigrationEnv();

const USAGE = `Les deux rôles PostgreSQL de Quotes (à lancer sur le serveur, jamais depuis le site).

  npm run db:roles -- setup     créer le rôle de l'application : lire et écrire les lignes, rien d'autre
  npm run db:roles -- rotate    lui donner un nouveau mot de passe
  npm run db:roles -- grants    remettre ses droits à jour sans toucher au mot de passe (db:migrate le fait déjà)
  npm run db:roles -- check     dire ce que peut faire l'accès de DATABASE_URL

« setup », « rotate » et « grants » se connectent avec le propriétaire : MIGRATION_DATABASE_URL (dans .env.migration ou dans
le shell), à défaut DATABASE_URL. Le nom du rôle est quotes_app, ou APP_DB_ROLE.`;

function poolFor(url: string): Pool {
  return new Pool({ connectionString: url, max: 1, connectionTimeoutMillis: 5_000, ssl: process.env.DATABASE_SSL === "true" ? { rejectUnauthorized: true } : undefined, types: dateAsText });
}

function say(problems: string[]): void {
  for (const problem of problems) console.error(`  ✘ ${problem}`);
}

/** Connects as the application role, with the URL just made, and says what it can do: the proof that it works before the site is switched. */
async function verify(url: string, role: string): Promise<boolean> {
  const pool = poolFor(url);
  try {
    const facts = await inspectRole(pool);
    const problems = roleProblems(facts);
    if (facts.user !== role) problems.push(`la connexion s'est faite en tant que « ${facts.user} », pas « ${role} ».`);
    if (problems.length > 0) {
      console.error("Connexion réussie, mais :");
      say(problems);
      return false;
    }
    console.log(`Vérifié : en se connectant comme ${role}, on peut lire et écrire les lignes, et rien de plus (ni créer, ni modifier, ni supprimer une table).`);
    return true;
  } catch (error) {
    console.error(`Impossible de se connecter comme ${role} : ${error instanceof Error ? error.message : String(error)}`);
    console.error("Si le mot de passe est refusé, vérifiez pg_hba.conf : il doit accepter l'authentification par mot de passe (scram-sha-256) pour ce rôle depuis la machine du site.");
    return false;
  } finally {
    await pool.end();
  }
}

function printUrl(url: string, role: string): void {
  console.log("\nÀ mettre dans l'environnement du site, à la place de l'ancienne DATABASE_URL :\n");
  console.log(`  DATABASE_URL=${url}\n`);
  console.log("Cette ligne ne sera plus jamais affichée : copiez-la maintenant.");
  console.log(`\nL'ancienne DATABASE_URL (celle du propriétaire) ne doit plus être lue par le site. Mettez-la dans un fichier .env.migration :`);
  console.log("  MIGRATION_DATABASE_URL=<l'ancienne DATABASE_URL>");
  console.log("Ce fichier n'est jamais chargé par le site ; seuls npm run db:migrate et npm run db:roles le lisent.");
  console.log(`\nPuis redémarrez le site, et vérifiez : npm run db:roles -- check   (le rôle de DATABASE_URL doit être ${role})`);
}

async function main(): Promise<number> {
  const command = process.argv[2];
  if (!["setup", "rotate", "grants", "check"].includes(command ?? "")) {
    console.log(USAGE);
    return command ? 2 : 0;
  }
  const role = appRoleName();

  if (command === "check") {
    if (!process.env.DATABASE_URL?.trim()) throw new Error("DATABASE_URL n'est pas défini.");
    const pool = poolFor(process.env.DATABASE_URL);
    try {
      const facts = await inspectRole(pool);
      console.log(`DATABASE_URL se connecte comme : ${facts.user}`);
      const problems = roleProblems(facts);
      if (problems.length === 0) {
        console.log("  ✔ Rien à signaler : cet accès lit et écrit les lignes, et ne peut ni créer, ni modifier, ni supprimer une table.");
        return 0;
      }
      say(problems);
      console.error(`\nPour séparer l'application du propriétaire : npm run db:roles -- setup   (puis DATABASE_URL = l'URL de ${role})`);
      return 1;
    } finally {
      await pool.end();
    }
  }

  const owner = getMigrationPool();
  try {
    const exists = await roleExists(owner, role);
    if (command === "setup" && exists) throw new Error(`Le rôle ${role} existe déjà. « rotate » lui donne un nouveau mot de passe, « grants » remet ses droits à jour.`);
    if (command !== "setup" && !exists) throw new Error(`Le rôle ${role} n'existe pas encore : npm run db:roles -- setup`);

    if (command === "grants") {
      const report = await grantAll(owner, role);
      console.log(`Droits de ${role} remis à jour sur le schéma ${report.schema}.`);
      if (report.withdrewPublicCreate) console.log("Le droit de créer des objets dans ce schéma, donné à tout le monde (PUBLIC), a été retiré.");
      return 0;
    }

    const password = newPassword();
    const client = await owner.connect();
    let report;
    try {
      await client.query("BEGIN");
      if (command === "setup") await createRole(client, role, password);
      else await setRolePassword(client, role, password);
      report = await applyGrants(client, role);
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      if ((error as { code?: string }).code === "42501") {
        throw new Error(
          "Ce propriétaire n'a pas le droit de créer des rôles ni de donner des droits. Donnez-lui CREATEROLE pour cette commande seulement (ALTER ROLE <propriétaire> CREATEROLE, puis NOCREATEROLE après), ou lancez-la avec un accès administrateur de PostgreSQL (par exemple postgres) :\n  MIGRATION_DATABASE_URL=<url administrateur> npm run db:roles -- " +
            command +
            `\n\nRéponse de PostgreSQL : ${(error as Error).message}`,
        );
      }
      throw error;
    } finally {
      client.release();
    }

    console.log(command === "setup" ? `Rôle ${role} créé.` : `Nouveau mot de passe pour ${role}.`);
    console.log(`Il peut lire et écrire les lignes du schéma ${report.schema}, ajouter au journal d'audit et aux statistiques, et rien d'autre.`);
    if (report.withdrewPublicCreate) console.log("Le droit de créer des objets dans ce schéma, donné à tout le monde (PUBLIC), a été retiré.");

    const template = process.env.DATABASE_URL?.trim() || process.env.MIGRATION_DATABASE_URL?.trim();
    if (!template) throw new Error("Aucune URL de connexion à copier : définissez DATABASE_URL ou MIGRATION_DATABASE_URL.");
    const url = connectionUrlFor(template, role, password);
    const working = await verify(url, role);
    printUrl(url, role);
    return working ? 0 : 1;
  } finally {
    await owner.end();
  }
}

try {
  process.exitCode = await main();
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
