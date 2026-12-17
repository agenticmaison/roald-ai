import { describe, expect, it } from "vitest";
import {
  checksum,
  nextMigrationName,
  pendingMigrations,
  sortMigrationFiles,
} from "./migrations.ts";

const file = (filename: string, sql = filename) => ({
  filename,
  checksum: checksum(sql),
});

describe("sortMigrationFiles", () => {
  it("orders by number and ignores non-SQL files", () => {
    expect(
      sortMigrationFiles([
        "0010_c.sql",
        ".DS_Store",
        "0002_b.sql",
        "0001_a.sql",
        "README.md",
      ])
    ).toEqual(["0001_a.sql", "0002_b.sql", "0010_c.sql"]);
  });

  it("rejects badly named files", () => {
    for (const bad of ["1_a.sql", "0001-a.sql", "0001_A.sql", "0001_.sql"]) {
      expect(() => sortMigrationFiles([bad])).toThrow("Bad migration file");
    }
  });

  it("rejects two files with the same number", () => {
    expect(() => sortMigrationFiles(["0001_a.sql", "0001_b.sql"])).toThrow(
      "share number 0001"
    );
  });
});

describe("checksum", () => {
  it("is the sha256 of the file text", () => {
    expect(checksum("")).toBe(
      "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"
    );
    expect(checksum("a")).not.toBe(checksum("a "));
  });
});

describe("pendingMigrations", () => {
  const local = [file("0001_a.sql"), file("0002_b.sql"), file("0003_c.sql")];

  it("returns everything for an empty database", () => {
    expect(pendingMigrations(local, [])).toEqual(local);
  });

  it("returns only unapplied files, in order", () => {
    expect(pendingMigrations(local, [local[0], local[1]])).toEqual([local[2]]);
  });

  it("returns nothing when all are applied", () => {
    expect(pendingMigrations(local, local)).toEqual([]);
  });

  it("fails if an applied file changed", () => {
    expect(() =>
      pendingMigrations(local, [file("0001_a.sql", "edited")])
    ).toThrow("0001_a.sql changed after it was applied");
  });

  it("fails if an applied file is missing", () => {
    expect(() => pendingMigrations(local, [file("0000_gone.sql")])).toThrow(
      "file is missing"
    );
  });

  it("fails if a new file sorts before an applied one", () => {
    expect(() => pendingMigrations(local, [local[0], local[2]])).toThrow(
      "0002_b.sql is pending but sorts before 0003_c.sql"
    );
  });
});

describe("nextMigrationName", () => {
  it("starts at 0001", () => {
    expect(nextMigrationName([], "extensions")).toBe("0001_extensions.sql");
  });

  it("follows the highest number and slugs the description", () => {
    expect(
      nextMigrationName(["0001_a.sql", "0009_b.sql"], "Create Users table")
    ).toBe("0010_create_users_table.sql");
  });

  it("needs a description", () => {
    expect(() => nextMigrationName([], " !")).toThrow("description");
  });
});
