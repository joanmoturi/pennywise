import { afterEach, describe, expect, it, vi } from "vitest";
import { DriveBackups, DriveSession } from "../src/drive-backup";
import { GoogleDriveRepository, type DriveFile } from "../src/google-services";

afterEach(() => vi.restoreAllMocks());
const driveFile = (appProperties: Record<string, string>): DriveFile => ({
  id: "file-1",
  name: "Pennywise-x.encrypted.json",
  createdTime: "2026-12-06T10:00:00Z",
  size: "2048",
  appProperties: {
    application: "pennywise",
    backupId: "b-1",
    ...appProperties,
  },
});

describe("Google Drive backup adapter", () => {
  it("maps Drive files to backups, including verified and protected flags", async () => {
    vi.spyOn(GoogleDriveRepository.prototype, "list").mockResolvedValue([
      driveFile({ verified: "true", protected: "true" }),
      driveFile({}),
    ]);
    const files = await new DriveBackups(new DriveSession(), "owner").list();
    expect(files).toEqual([
      {
        id: "file-1",
        size: 2048,
        createdTime: "2026-12-06T10:00:00Z",
        backupId: "b-1",
        verified: true,
        protected: true,
      },
      expect.objectContaining({ verified: false, protected: false }),
    ]);
  });
  it("passes Pennywise identity through for verification and removal", async () => {
    const mark = vi
      .spyOn(GoogleDriveRepository.prototype, "markVerified")
      .mockResolvedValue();
    const remove = vi
      .spyOn(GoogleDriveRepository.prototype, "remove")
      .mockResolvedValue();
    const drive = new DriveBackups(new DriveSession(), "owner");
    const file = {
      id: "file-1",
      size: 1,
      createdTime: "",
      backupId: "b-1",
      verified: false,
      protected: false,
    };
    expect(await drive.markVerified(file)).toMatchObject({ verified: true });
    await drive.remove(file);
    expect(mark.mock.calls[0][0]).toMatchObject({ id: "file-1" });
    expect(remove.mock.calls[0][0].appProperties.application).toBe("pennywise");
  });
  it("reports a cancelled Google window as cancelled", async () => {
    const session = new DriveSession();
    vi.spyOn(session.google, "connectDrive").mockResolvedValue();
    await expect(session.connect()).rejects.toThrow(/cancelled/);
  });
});
