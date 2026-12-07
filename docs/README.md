# Pennywise documentation

All existing tracked root guides and documents are retained in the repository.
Daily dashboard, backup health and optional encrypted sync were released to
production on November 16, 2026. Physical two-device/real Drive acceptance remains
unconfirmed; see the sync test report. Historical Kichella filenames are
compatibility/history, not a product
rename. Current product name: Pennywise.

## Daily dashboard and backup health (November 15, 2026)

- [Feature guide, architecture and rollback](BACKUP_HEALTH_AND_DAILY_OVERVIEW.md)
- [Actual usability test results and limitations](archive/USABILITY_TEST_REPORT.md)
- [Desktop overview](images/connected-desktop-overview.png)
- [Mobile overview](images/connected-mobile-overview.png)

## Backup and recovery

- [Encrypted cross-device sync setup](CROSS_DEVICE_SYNC_SETUP.md)
- [Sync architecture, privacy and limitations](CROSS_DEVICE_SYNC_ARCHITECTURE.md)
- [Sync production evidence and remaining acceptance](archive/CROSS_DEVICE_SYNC_TEST_REPORT.md)

- [Cloud architecture](CLOUD_BACKUP_ARCHITECTURE.md)
- [Original architecture audit](archive/CLOUD_BACKUP_ARCHITECTURE_AUDIT.md)
- [Google Drive setup](GOOGLE_DRIVE_SETUP.md)
- [Authentication](AUTHENTICATION_IMPLEMENTATION.md)
- [Automatic backup behavior](AUTOMATIC_BACKUP_BEHAVIOUR.md)
- [Encryption and recovery keys](BACKUP_ENCRYPTION_AND_KEY_RECOVERY.md)
- [Restore and device migration](RESTORE_AND_DEVICE_MIGRATION.md)
- [Cloud tests](archive/CLOUD_BACKUP_TEST_REPORT.md)
- [Security review](archive/CLOUD_BACKUP_SECURITY_AUDIT.md)
- [Costs](CLOUD_BACKUP_COST_ANALYSIS.md)
- [Original release readiness](archive/CLOUD_BACKUP_RELEASE_READINESS.md)

## Bonds and connected finance

- [Bond audit](archive/BOND_LOOKUP_AUDIT.md), [architecture](BOND_LOOKUP_ARCHITECTURE.md),
  [official sources](BOND_DATA_SOURCES.md),
  [matching/verification](BOND_MATCHING_AND_VERIFICATION.md),
  [test results](archive/BOND_LOOKUP_TEST_REPORT.md)
- [Connected finance audit](archive/CONNECTED_FINANCE_AUDIT.md),
  [implementation](CONNECTED_FINANCE_IMPLEMENTATION.md),
  [release/rollback](CONNECTED_FINANCE_RELEASE_AND_ROLLBACK.md)

## Earlier stabilization evidence

- [Technical audit](archive/KICHELLA_TECHNICAL_AUDIT.md)
- [Feature proposal](archive/KICHELLA_FEATURE_CHANGE_PROPOSAL.md)
- [Usability research](archive/KICHELLA_USABILITY_RESEARCH.md) and
  [earlier test report](archive/KICHELLA_USABILITY_TEST_REPORT.md)
- [Bug fixes](archive/KICHELLA_BUG_FIX_REPORT.md),
  [performance](archive/KICHELLA_PERFORMANCE_REPORT.md),
  [storage/offline](archive/KICHELLA_STORAGE_AND_OFFLINE_REPORT.md),
  [visual comparison](archive/KICHELLA_VISUAL_COMPARISON.md),
  [release readiness](archive/KICHELLA_RELEASE_READINESS_REPORT.md)

## Root guides

Start with [README](../README.md). Deployment evidence lives in
[DEPLOYMENT_REPORT](archive/DEPLOYMENT_REPORT.md), with
[deployment guidance](../DEPLOYMENT_GUIDE.md),
[readiness](archive/DEPLOYMENT_READINESS_REPORT.md),
[PWA installation](../PWA_INSTALLATION_GUIDE.md) and
[original implementation report](archive/IMPLEMENTATION_REPORT.md).

Android/SMS: [companion](../ANDROID_COMPANION_GUIDE.md),
[installation](../ANDROID_INSTALLATION_GUIDE.md),
[build/device report](archive/ANDROID_BUILD_AND_DEVICE_REPORT.md),
[SMS integration](../SMS_INTEGRATION_GUIDE.md),
[SMS tests](archive/SMS_INTEGRATION_TEST_REPORT.md),
[SMS privacy](../SMS_PRIVACY_AND_SECURITY.md),
[approval rules](../APPROVAL_RULES_GUIDE.md),
[parsing reference](../TRANSACTION_PARSING_REFERENCE.md),
[original notification integration](../NOTIFICATION_INTEGRATION_GUIDE.md),
[notification tests](archive/NOTIFICATION_INTEGRATION_TEST_REPORT.md) and
[notification privacy](../NOTIFICATION_PRIVACY_AND_SECURITY.md).
