import { createInterface } from "node:readline";
import nextEnv from "@next/env";

import { hashPassword, MIN_PASSWORD_LENGTH, passwordProblem } from "../lib/admin/password.ts";
import {
  closeAllSessions,
  createAdminAccount,
  findAccountByEmail,
  listAccounts,
  looksLikeEmail,
  normalizeEmail,
  recordAudit,
  sealStoredSecrets,
  setDisabled,
  setPassword,
  setTotpSecret,
} from "../lib/admin/store.ts";
import { generateTotpSecret, otpauthUri, verifyTotp } from "../lib/admin/totp.ts";
import { getPool } from "../lib/db/pool.ts";
import { loadKeys, newKey, requireKey } from "../lib/security/vault.ts";

nextEnv.loadEnvConfig(process.cwd());

const USAGE = `Comptes administrateurs de Quotes (à lancer sur le serveur, jamais depuis le site).

  npm run admin -- create <email> [--no-2fa]   créer un compte (double facteur activé par défaut)
  npm run admin -- password <email>            changer le mot de passe (déconnecte partout)
  npm run admin -- 2fa <email>                 (re)configurer le double facteur (déconnecte partout)
  npm run admin -- disable <email>             bloquer un compte et le déconnecter
  npm run admin -- enable <email>              débloquer un compte
  npm run admin -- revoke <email>              déconnecter un compte de partout
  npm run admin -- list                        lister les comptes (et si leur double facteur est chiffré)
  npm run admin -- key                         fabriquer une clé de chiffrement (à mettre dans DATA_ENCRYPTION_KEY)
  npm run admin -- encrypt-secrets             chiffrer les doubles facteurs encore en clair, ou avec une ancienne clé

Le double facteur est chiffré dans la base avec DATA_ENCRYPTION_KEY, une clé qui reste sur le serveur.
Le mot de passe est demandé au clavier (jamais en argument de commande, donc jamais dans l'historique).`;

// Typed on a terminal, a password is not echoed. Piped in (a script, a test), lines are read in order.
let lines: AsyncIterator<string> | undefined;
async function ask(question: string, { secret = false } = {}): Promise<string> {
  process.stdout.write(question);
  if (!process.stdin.isTTY) {
    lines ??= createInterface({ input: process.stdin })[Symbol.asyncIterator]();
    const next = await lines.next();
    process.stdout.write("\n");
    return next.done ? "" : next.value;
  }
  if (!secret) {
    const reader = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    return new Promise((resolve) => reader.question("", (answer) => (reader.close(), resolve(answer))));
  }
  return new Promise((resolve) => {
    let value = "";
    process.stdin.setRawMode(true);
    process.stdin.resume();
    process.stdin.setEncoding("utf8");
    const finish = () => {
      process.stdin.setRawMode(false);
      process.stdin.pause();
      process.stdin.off("data", onData);
      process.stdout.write("\n");
      resolve(value);
    };
    const onData = (chunk: string) => {
      for (const char of chunk) {
        if (char === "\r" || char === "\n" || char === "\u0004") return finish();
        if (char === "\u0003") {
          process.stdin.setRawMode(false);
          process.stdout.write("\n");
          process.exit(130);
        }
        value = char === "\u007f" || char === "\b" ? [...value].slice(0, -1).join("") : value + char;
      }
    };
    process.stdin.on("data", onData);
  });
}

async function askNewPassword(email: string): Promise<string> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const password = await ask(`Mot de passe (${MIN_PASSWORD_LENGTH} caractères minimum) : `, { secret: true });
    const problem = passwordProblem(password, email);
    if (problem) {
      console.error(problem);
      continue;
    }
    if (password !== (await ask("Confirmez le mot de passe : ", { secret: true }))) {
      console.error("Les deux saisies sont différentes.");
      continue;
    }
    return password;
  }
  throw new Error("Trop d'essais. Rien n'a été modifié.");
}

/** Shows the secret once and only keeps it after the app proves it holds the same one (a typo would lock the admin out). */
async function enrollTotp(email: string): Promise<string> {
  const secret = generateTotpSecret();
  const grouped = secret.match(/.{4}/g)?.join(" ") ?? secret;
  console.log("\nDouble facteur : ajoutez ce compte dans votre application d'authentification");
  console.log("(Google Authenticator, Microsoft Authenticator, Aegis, 1Password...), « saisir une clé » :\n");
  console.log(`  Clé      : ${grouped}`);
  console.log(`  Compte   : ${email}`);
  console.log(`  Lien     : ${otpauthUri({ secret, account: email, issuer: "Quotes admin" })}\n`);
  console.log("Cette clé ne sera plus jamais affichée.");
  for (let attempt = 0; attempt < 3; attempt++) {
    const code = await ask("Code à 6 chiffres affiché par l'application : ");
    if (verifyTotp(secret, code, Date.now(), null).ok) return secret;
    console.error("Code incorrect.");
  }
  throw new Error("Le code n'a pas été confirmé. Rien n'a été modifié.");
}

async function main(): Promise<number> {
  const [command, rawEmail, ...flags] = process.argv.slice(2);
  if (!command || command === "help" || command === "--help") {
    console.log(USAGE);
    return command ? 0 : 2;
  }

  // A key is only a random number: nothing to connect to, nothing stored, so no database here.
  if (command === "key") {
    console.log("Une clé de chiffrement neuve. Mettez-la dans l'environnement du serveur (jamais dans le code, jamais dans git) :\n");
    console.log(`  DATA_ENCRYPTION_KEY=${newKey()}\n`);
    console.log("Puis : npm run admin -- encrypt-secrets");
    console.log("Gardez-la aussi dans votre gestionnaire de mots de passe : sans elle, les doubles facteurs chiffrés sont illisibles.");
    console.log("Pour la changer plus tard : l'ancienne passe dans DATA_ENCRYPTION_KEY_PREVIOUS, la nouvelle dans DATA_ENCRYPTION_KEY, puis encrypt-secrets.");
    return 0;
  }

  const pool = getPool();
  try {
    if (command === "list") {
      const accounts = await listAccounts(pool);
      if (accounts.length === 0) console.log("Aucun compte. Créez-en un : npm run admin -- create <email>");
      for (const account of accounts) {
        const last = account.lastLoginAt ? account.lastLoginAt.toISOString().slice(0, 16).replace("T", " ") : "jamais";
        const factor = !account.totp ? "non" : account.totpSealed ? "oui, chiffré" : "oui, EN CLAIR (npm run admin -- encrypt-secrets)";
        console.log(`${account.email}  2fa:${factor}  ${account.disabled ? "BLOQUÉ  " : ""}dernière connexion: ${last}`);
      }
      return 0;
    }

    if (command === "encrypt-secrets") {
      const report = await sealStoredSecrets(pool, loadKeys());
      await recordAudit(pool, { adminEmail: null, action: "secrets_sealed", detail: { sealed: report.sealed, resealed: report.resealed, unreadable: report.unreadable.length } });
      console.log(`${report.sealed} double(s) facteur(s) chiffré(s), ${report.resealed} rechiffré(s) avec la clé actuelle, ${report.unchanged} déjà à jour.`);
      if (report.unreadable.length > 0) {
        console.error(`\nIllisibles avec les clés du serveur (laissés tels quels) : ${report.unreadable.join(", ")}`);
        console.error("Si la clé qui les a chiffrés a changé, mettez-la dans DATA_ENCRYPTION_KEY_PREVIOUS et relancez. Sinon : npm run admin -- 2fa <email>.");
        return 1;
      }
      return 0;
    }

    if (!rawEmail || !["create", "password", "2fa", "disable", "enable", "revoke"].includes(command)) {
      console.error(USAGE);
      return 2;
    }
    const email = normalizeEmail(rawEmail);
    if (!looksLikeEmail(email)) throw new Error(`« ${rawEmail} » n'est pas une adresse e-mail.`);
    const existing = await findAccountByEmail(pool, email);

    if (command === "create") {
      if (existing) throw new Error(`Le compte ${email} existe déjà (utilisez password ou 2fa).`);
      const withTotp = !flags.includes("--no-2fa");
      if (withTotp) requireKey(loadKeys()); // before the person types anything: the secret must be storable
      const password = await askNewPassword(email);
      const totpSecret = withTotp ? await enrollTotp(email) : null;
      await createAdminAccount(pool, { email, passwordHash: await hashPassword(password), totpSecret });
      await recordAudit(pool, { adminEmail: email, action: "account_created", detail: { totp: totpSecret !== null } });
      console.log(`\nCompte ${email} créé${totpSecret ? " avec double facteur" : " SANS double facteur (déconseillé)"}.`);
      console.log("Connexion : /admin/login");
      return 0;
    }

    if (!existing) throw new Error(`Aucun compte ${email}.`);

    if (command === "password") {
      await setPassword(pool, existing.id, await hashPassword(await askNewPassword(email)));
      await recordAudit(pool, { adminEmail: email, action: "password_changed" });
      console.log(`Mot de passe de ${email} changé. Toutes ses sessions sont fermées.`);
    } else if (command === "2fa") {
      requireKey(loadKeys());
      await setTotpSecret(pool, existing.id, await enrollTotp(email));
      await recordAudit(pool, { adminEmail: email, action: "totp_changed" });
      console.log(`Double facteur de ${email} configuré. Toutes ses sessions sont fermées.`);
    } else if (command === "disable" || command === "enable") {
      await setDisabled(pool, existing.id, command === "disable");
      await recordAudit(pool, { adminEmail: email, action: command === "disable" ? "account_disabled" : "account_enabled" });
      console.log(`Compte ${email} ${command === "disable" ? "bloqué et déconnecté" : "débloqué"}.`);
    } else {
      console.log(`${await closeAllSessions(pool, existing.id)} session(s) fermée(s) pour ${email}.`);
    }
    return 0;
  } finally {
    await pool.end();
  }
}

try {
  process.exitCode = await main();
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
