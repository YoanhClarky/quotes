import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { RoleFacts } from "../db/roles.ts";
import { securityNotices, type SecurityFacts } from "./security.ts";

const limited: RoleFacts = { user: "quotes_app", superuser: false, createRole: false, createDb: false, replication: false, bypassRls: false, canCreateInSchema: false, ownedTables: 0, canChangeMigrations: false, canEditAppendOnly: [] };
const owner: RoleFacts = { ...limited, user: "quotes", ownedTables: 14, canCreateInSchema: true, canChangeMigrations: true, canEditAppendOnly: ["admin_audit_log"] };
const ids = (facts: SecurityFacts) => securityNotices(facts).map((notice) => notice.id);

describe("what the dashboard says about the setup", () => {
  it("says nothing when the connection is limited, the key is there and every secret is sealed", () => {
    assert.deepEqual(ids({ role: limited, withSecondFactor: 2, inTheClear: 0, key: "ok" }), []);
  });

  it("says nothing about the key when nobody has a second factor yet, nor when the connection could not be asked", () => {
    assert.deepEqual(ids({ role: null, withSecondFactor: 0, inTheClear: 0, key: "missing" }), []);
  });

  it("warns about a connection that can change the database, and lists what it can do", () => {
    const [notice] = securityNotices({ role: owner, withSecondFactor: 1, inTheClear: 0, key: "ok" });
    assert.equal(notice.id, "database_role");
    assert.ok(notice.details.length >= 3);
    assert.match(notice.fix, /db:roles -- setup/);
  });

  it("asks for a key when there are second factors in the clear and no key, and for the command when there is one", () => {
    assert.deepEqual(ids({ role: limited, withSecondFactor: 2, inTheClear: 2, key: "missing" }), ["key_missing"]);
    const [notice] = securityNotices({ role: limited, withSecondFactor: 2, inTheClear: 1, key: "ok" });
    assert.equal(notice.id, "secrets_in_the_clear");
    assert.match(notice.text, /1 compte\(s\) administrateur sur 2/);
    assert.match(notice.fix, /encrypt-secrets/);
  });

  it("says that a key that is not a key is not one, whatever the accounts hold", () => {
    assert.deepEqual(ids({ role: limited, withSecondFactor: 0, inTheClear: 0, key: "malformed" }), ["key_malformed"]);
  });

  it("can give several at once, the role first", () => {
    assert.deepEqual(ids({ role: owner, withSecondFactor: 1, inTheClear: 1, key: "ok" }), ["database_role", "secrets_in_the_clear"]);
  });
});
