import assert from "node:assert/strict";
import { createHash, createHmac } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, it } from "node:test";

import { loadMigrationEnv } from "../../scripts/load-migration-env.ts";
import { appRoleName, connectionUrlFor, newPassword, quoteIdentifier, quoteLiteral, roleProblems, scramVerifier, validRoleName, type RoleFacts } from "./roles.ts";

describe("the application role's name", () => {
  it("is quotes_app unless APP_DB_ROLE says otherwise", () => {
    assert.equal(appRoleName({}), "quotes_app");
    assert.equal(appRoleName({ APP_DB_ROLE: "" }), "quotes_app");
    assert.equal(appRoleName({ APP_DB_ROLE: " site_user " }), "site_user");
  });

  it("refuses anything that is not a plain lowercase name, since it goes into SQL that takes no parameter", () => {
    for (const bad of ['x"; DROP TABLE users; --', "Quotes", "1abc", "a-b", "a b", "a;b", "x'y", "a".repeat(64), "é", "a\0b"]) {
      assert.equal(validRoleName(bad), false, bad);
      assert.throws(() => appRoleName({ APP_DB_ROLE: bad }), /APP_DB_ROLE/);
    }
    assert.equal(validRoleName("a".repeat(63)), true);
    assert.equal(validRoleName("_x9"), true);
  });
});

describe("quoting", () => {
  it("makes an identifier that cannot end early", () => {
    assert.equal(quoteIdentifier("users"), '"users"');
    assert.equal(quoteIdentifier('a"b'), '"a""b"');
    assert.equal(quoteIdentifier('"; DROP TABLE x; --'), '"""; DROP TABLE x; --"');
    assert.throws(() => quoteIdentifier("a\0b"), /NUL/);
  });

  it("makes a text literal that cannot end early, writing a backslash as an E string like the driver does", () => {
    assert.equal(quoteLiteral("plain"), "'plain'");
    assert.equal(quoteLiteral("it's"), "'it''s'");
    assert.equal(quoteLiteral("a\\b"), " E'a\\\\b'");
    assert.equal(quoteLiteral("'; DROP TABLE x; --"), "'''; DROP TABLE x; --'");
    assert.throws(() => quoteLiteral("a\0b"), /NUL/);
  });
});

describe("the password", () => {
  it("is long, random and URL-safe, so it can be put in a connection URL as it is", () => {
    const made = new Set(Array.from({ length: 20 }, newPassword));
    assert.equal(made.size, 20);
    for (const password of made) assert.match(password, /^[A-Za-z0-9_-]{43}$/);
  });

  it("is sent as a SCRAM-SHA-256 verifier, in the form PostgreSQL stores, never as the password itself", () => {
    const password = newPassword();
    const verifier = scramVerifier(password);
    assert.match(verifier, /^SCRAM-SHA-256\$4096:[A-Za-z0-9+/]{22}==\$[A-Za-z0-9+/]{43}=:[A-Za-z0-9+/]{43}=$/);
    assert.ok(!verifier.includes(password));
    assert.notEqual(scramVerifier(password), verifier, "a fresh salt each time");
  });

  it("is the verifier of RFC 7677: the proof and the signature of its worked example come out right", () => {
    const salt = Buffer.from("W22ZaJ0SNY7soEsUEjb6gQ==", "base64");
    const verifier = scramVerifier("pencil", salt, 4096);
    const parts = /^SCRAM-SHA-256\$4096:([^$]+)\$([^:]+):(.+)$/.exec(verifier);
    assert.ok(parts);
    assert.equal(parts[1], "W22ZaJ0SNY7soEsUEjb6gQ==");
    const storedKey = Buffer.from(parts[2], "base64");
    const serverKey = Buffer.from(parts[3], "base64");

    const nonce = "rOprNGfwEbeRWgbNEkqO%hvYDpWUa2RaTCAfuxFIlj)hNlF$k0";
    const authMessage = `n=user,r=rOprNGfwEbeRWgbNEkqO,r=${nonce},s=W22ZaJ0SNY7soEsUEjb6gQ==,i=4096,c=biws,r=${nonce}`;

    // What the server answers with, which only the server's key can make.
    assert.equal(createHmac("sha256", serverKey).update(authMessage).digest("base64"), "6rriTRBi23WpRR/wtup+mMhUZUn/dB5nLTJRsjl95G4=");

    // What the client proves with: undoing the proof with the stored key gives a client key whose hash is the stored key.
    const proof = Buffer.from("dHzbZapWIk4jUhN+Ute9ytag9zjfMHgsqmmiz7AndVQ=", "base64");
    const signature = createHmac("sha256", storedKey).update(authMessage).digest();
    const clientKey = Buffer.from(proof.map((byte, index) => byte ^ signature[index]));
    assert.deepEqual(createHash("sha256").update(clientKey).digest(), storedKey);
  });
});

describe("the URL of the application role", () => {
  it("keeps the host, port, database and options of the template, and changes the user and password", () => {
    const url = connectionUrlFor("postgres://owner:old@db.internal:5433/quotes?sslmode=require", "quotes_app", "new-Pass_123");
    assert.equal(url, "postgres://quotes_app:new-Pass_123@db.internal:5433/quotes?sslmode=require");
    assert.ok(!url.includes("owner") && !url.includes("old"));
  });
});

describe("what is wrong with a connection that should be the application's", () => {
  const clean: RoleFacts = { user: "quotes_app", superuser: false, createRole: false, createDb: false, replication: false, bypassRls: false, canCreateInSchema: false, ownedTables: 0, canChangeMigrations: false, canEditAppendOnly: [] };

  it("is nothing for a role that only reads and writes rows", () => {
    assert.deepEqual(roleProblems(clean), []);
  });

  it("names each power that it should not have", () => {
    assert.equal(roleProblems({ ...clean, superuser: true }).length, 1);
    assert.match(roleProblems({ ...clean, superuser: true })[0], /super-utilisateur/);
    assert.match(roleProblems({ ...clean, ownedTables: 14 })[0], /possède 14 table/);
    assert.match(roleProblems({ ...clean, canCreateInSchema: true })[0], /créer des objets/);
    assert.match(roleProblems({ ...clean, canChangeMigrations: true })[0], /registre des migrations/);
    assert.match(roleProblems({ ...clean, canEditAppendOnly: ["admin_audit_log", "visual_events"] })[0], /admin_audit_log, visual_events/);
    assert.match(roleProblems({ ...clean, replication: true })[0], /réplication/);
    assert.match(roleProblems({ ...clean, bypassRls: true })[0], /par ligne/);
    assert.equal(roleProblems({ ...clean, superuser: true, createRole: true, createDb: true, replication: true, bypassRls: true, ownedTables: 1, canCreateInSchema: true, canChangeMigrations: true, canEditAppendOnly: ["x"] }).length, 9);
  });
});

describe(".env.migration, the owner's URL kept apart from the one the site reads", () => {
  const saved = process.env.MIGRATION_DATABASE_URL;
  const directories: string[] = [];
  afterEach(() => {
    if (saved === undefined) delete process.env.MIGRATION_DATABASE_URL;
    else process.env.MIGRATION_DATABASE_URL = saved;
    for (const directory of directories.splice(0)) rmSync(directory, { recursive: true, force: true });
  });

  function folderWith(content: string | null): string {
    const directory = mkdtempSync(path.join(tmpdir(), "quotes-env-"));
    directories.push(directory);
    if (content !== null) writeFileSync(path.join(directory, ".env.migration"), content);
    return directory;
  }

  it("reads the URL, with or without quotes or export, and ignores comments and everything else", () => {
    for (const line of ["MIGRATION_DATABASE_URL=postgres://o:p@h/db", 'MIGRATION_DATABASE_URL="postgres://o:p@h/db"', "export MIGRATION_DATABASE_URL='postgres://o:p@h/db'", "  MIGRATION_DATABASE_URL = postgres://o:p@h/db  "]) {
      delete process.env.MIGRATION_DATABASE_URL;
      loadMigrationEnv(folderWith(`# the owner\nOTHER=1\n${line}\n`));
      assert.equal(process.env.MIGRATION_DATABASE_URL, "postgres://o:p@h/db", line);
    }
  });

  it("takes only that name, and never overrides a value that is already set", () => {
    delete process.env.MIGRATION_DATABASE_URL;
    delete process.env.QUOTES_ONLY_IN_THE_FILE;
    loadMigrationEnv(folderWith("QUOTES_ONLY_IN_THE_FILE=1\nDATABASE_URL=postgres://x\n"));
    assert.equal(process.env.MIGRATION_DATABASE_URL, undefined);
    assert.equal(process.env.QUOTES_ONLY_IN_THE_FILE, undefined);

    process.env.MIGRATION_DATABASE_URL = "postgres://from-the-shell/db";
    loadMigrationEnv(folderWith("MIGRATION_DATABASE_URL=postgres://from-the-file/db\n"));
    assert.equal(process.env.MIGRATION_DATABASE_URL, "postgres://from-the-shell/db");
  });

  it("is fine without the file", () => {
    delete process.env.MIGRATION_DATABASE_URL;
    loadMigrationEnv(folderWith(null));
    assert.equal(process.env.MIGRATION_DATABASE_URL, undefined);
  });
});
