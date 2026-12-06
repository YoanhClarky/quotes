import { inspectRole, roleProblems, type RoleFacts } from "../db/roles.ts";
import { loadKeys } from "../security/vault.ts";
import { listAccounts, type Db } from "./store.ts";

/**
 * What the administrator should be told about the setup, on the dashboard: the two protections that need a step on the
 * server (a database role that cannot change the structure, an encryption key for the second factors), and whether each
 * is really in place. It asks the database and the environment, it does not trust the configuration to be what it says.
 */

export interface SecurityFacts {
  /** What the site's own database connection can do; null when that could not be asked. */
  role: RoleFacts | null;
  /** Accounts with a second factor, and how many of them have it in the clear. */
  withSecondFactor: number;
  inTheClear: number;
  key: "ok" | "missing" | "malformed";
}

export interface SecurityNotice {
  id: "database_role" | "key_missing" | "key_malformed" | "secrets_in_the_clear";
  text: string;
  details: string[];
  fix: string;
}

export function securityNotices(facts: SecurityFacts): SecurityNotice[] {
  const notices: SecurityNotice[] = [];

  const problems = facts.role ? roleProblems(facts.role) : [];
  if (problems.length > 0) {
    notices.push({
      id: "database_role",
      text: "Le site se connecte à la base avec un accès qui peut aussi en changer la structure. Un défaut du site pourrait alors supprimer des tables, ou effacer le journal des actions.",
      details: problems,
      fix: "npm run db:roles -- setup, puis mettre l'URL affichée dans DATABASE_URL et redémarrer le site.",
    });
  }

  if (facts.key === "malformed") {
    notices.push({
      id: "key_malformed",
      text: "DATA_ENCRYPTION_KEY n'est pas une clé valide : aucun double facteur ne peut être enregistré ni lu tant qu'elle ne l'est pas.",
      details: [],
      fix: "npm run admin -- key fabrique une clé valide (32 octets en 64 caractères hexadécimaux ou en base64).",
    });
  } else if (facts.key === "missing" && facts.inTheClear > 0) {
    notices.push({
      id: "key_missing",
      text: `${facts.inTheClear} compte(s) administrateur ont leur double facteur enregistré en clair dans la base, et aucune clé de chiffrement n'est configurée (DATA_ENCRYPTION_KEY).`,
      details: [],
      fix: "npm run admin -- key, mettre la clé dans l'environnement du site, redémarrer, puis npm run admin -- encrypt-secrets.",
    });
  }

  if (facts.key === "ok" && facts.inTheClear > 0) {
    notices.push({
      id: "secrets_in_the_clear",
      text: `${facts.inTheClear} compte(s) administrateur sur ${facts.withSecondFactor} ont encore leur double facteur en clair dans la base : une copie de la base suffirait à le lire.`,
      details: [],
      fix: "npm run admin -- encrypt-secrets",
    });
  }
  return notices;
}

export async function readSecurityFacts(db: Db, env: Record<string, string | undefined> = process.env): Promise<SecurityFacts> {
  let role: RoleFacts | null = null;
  try {
    role = await inspectRole(db);
  } catch {
    // Not being able to ask is not a reason to alarm anybody, or to break the dashboard.
  }
  const accounts = (await listAccounts(db)).filter((account) => account.totp);
  let key: SecurityFacts["key"];
  try {
    key = loadKeys(env).current ? "ok" : "missing";
  } catch {
    key = "malformed";
  }
  return { role, withSecondFactor: accounts.length, inTheClear: accounts.filter((account) => !account.totpSealed).length, key };
}
