import {
  DriveError,
  GOOGLE_CLIENT_ID,
  GoogleDriveRepository,
  GoogleSession,
  type DriveFile,
} from "./google-services";

export { DriveError, GOOGLE_CLIENT_ID };
export interface DriveAccount {
  id: string;
  email: string;
}
export interface BackupFile {
  id: string;
  size: number;
  createdTime: string;
  backupId: string;
  verified: boolean;
  /** Older manual backups are never pruned automatically. */
  protected: boolean;
}

/** The Google Drive connection the backup engine and screen use. */
export class DriveSession {
  readonly google = new GoogleSession();
  get account(): DriveAccount | undefined {
    const identity = this.google.driveIdentity;
    return identity && { id: identity.sub, email: identity.email };
  }
  /**
   * Opens Google's consent window; must run from a tap. Browser access tokens last
   * about an hour and Google can't renew them without one, so there's no silent resume.
   */
  async connect(hint?: string): Promise<DriveAccount> {
    await this.google.connectDrive(hint);
    const account = this.account;
    if (!account) throw new Error("Google Drive sign-in was cancelled.");
    return account;
  }
  async disconnect(): Promise<void> {
    await this.google.disconnectDrive();
  }
}

function toBackup(file: DriveFile): BackupFile {
  return {
    id: file.id,
    size: Number(file.size ?? 0),
    createdTime: file.createdTime ?? "",
    backupId: file.appProperties.backupId ?? "",
    verified: file.appProperties.verified === "true",
    protected: file.appProperties.protected === "true",
  };
}
function toDrive(file: BackupFile): DriveFile {
  return {
    id: file.id,
    name: "",
    appProperties: { application: "pennywise", backupId: file.backupId },
  };
}

/** Pennywise backups in the user's Drive ("Pennywise Backups" folder). */
export class DriveBackups {
  private readonly drive: GoogleDriveRepository;
  constructor(session: DriveSession, owner: string) {
    this.drive = new GoogleDriveRepository(session.google, owner);
  }
  /** Newest first. */
  async list(): Promise<BackupFile[]> {
    return (await this.drive.list()).map(toBackup);
  }
  /** Idempotent per backupId: a retry returns the earlier upload. */
  async upload(text: string, backupId: string): Promise<BackupFile> {
    return toBackup(await this.drive.upload(text, backupId));
  }
  download(file: BackupFile): Promise<string> {
    return this.drive.download(toDrive(file));
  }
  async markVerified(file: BackupFile): Promise<BackupFile> {
    await this.drive.markVerified(toDrive(file));
    return { ...file, verified: true };
  }
  /** Moves the file to Drive's trash. */
  remove(file: BackupFile): Promise<void> {
    return this.drive.remove(toDrive(file));
  }
}
