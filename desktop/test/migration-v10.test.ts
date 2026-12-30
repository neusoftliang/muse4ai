import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { expect, it } from "vitest";
import { openDatabase, readSchemaVersion } from "../src/main/db";
import { Repo } from "../src/main/repo";
import { sqlite } from "./helpers";

it("upgrades v9 with a null video-quota day and keeps a saved exhaustion date after reopen", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "muse-v10-"));
  const file = path.join(dir, "store.sqlite");
  const backups = path.join(dir, "backups");
  const v9 = openDatabase(sqlite, file, backups, { targetVersion: 9 });
  v9.db
    .prepare(
      "INSERT INTO accounts(id,alias,alias_key,avatar,state,capabilities,today_count,today_date,fail_times,created_at,rev) VALUES('a1','Mây','mây',0,'ready','{}',0,'','[]',1,1)",
    )
    .run();
  v9.db.close();
  const v10 = openDatabase(sqlite, file, backups);
  expect(v10.migratedFrom).toBe(9);
  expect(v10.backupPath).toBeTruthy();
  const old = new sqlite.DatabaseSync(v10.backupPath!, { readOnly: true });
  expect(readSchemaVersion(old)).toBe(9);
  old.close();
  let repo = new Repo(v10.db);
  expect(repo.getAccount("a1")).toMatchObject({ alias: "Mây", videoQuotaExhaustedOn: null });
  repo.updateAccount("a1", { videoQuotaExhaustedOn: "2026-12-30" });
  v10.db.close();
  const again = openDatabase(sqlite, file, backups);
  repo = new Repo(again.db);
  expect(repo.getAccount("a1")!.videoQuotaExhaustedOn).toBe("2026-12-30");
  again.db.close();
  fs.rmSync(dir, { recursive: true, force: true });
});
