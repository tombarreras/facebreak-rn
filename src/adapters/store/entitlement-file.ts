// The entitlement cache on the device (006 contracts/store-billing-module.md § Cache adapter;
// research §6, A-10; FR-006): `entitlement.json` in the app's document directory. Read once,
// synchronously, before the first frame; any error or bad content reads as no record. Writes go
// through one chain, to `entitlement.json.part` first and then moved over the old file, so a crash
// never leaves half a record. Nothing leaves the device.
import type { EntitlementCachePort, EntitlementRecord } from '@facebreak/core';
import { parseEntitlementRecord, serializeEntitlementRecord } from '@facebreak/core';
import { File, Paths } from 'expo-file-system';

export const ENTITLEMENT_FILE_NAME = 'entitlement.json';
export const ENTITLEMENT_PART_NAME = 'entitlement.json.part';

export class FileEntitlementCache implements EntitlementCachePort {
  private chain: Promise<unknown> = Promise.resolve();
  private readonly file: (name: string) => File;

  constructor(file: (name: string) => File = (name) => new File(Paths.document, name)) {
    this.file = file;
  }

  read(): EntitlementRecord | null {
    try {
      const file = this.file(ENTITLEMENT_FILE_NAME);
      if (!file.exists) return null;
      return parseEntitlementRecord(file.textSync());
    } catch {
      return null;
    }
  }

  write(record: EntitlementRecord | null): Promise<void> {
    const next = this.chain.catch(() => undefined).then(() => (record === null ? this.remove() : this.replace(record)));
    this.chain = next;
    return next;
  }

  private remove(): void {
    const target = this.file(ENTITLEMENT_FILE_NAME);
    if (target.exists) target.delete();
  }

  private async replace(record: EntitlementRecord): Promise<void> {
    const part = this.file(ENTITLEMENT_PART_NAME);
    try {
      if (part.exists) part.delete();
      part.create();
      await part.write(serializeEntitlementRecord(record));
      await part.move(this.file(ENTITLEMENT_FILE_NAME), { overwrite: true });
    } catch (error) {
      try {
        const leftover = this.file(ENTITLEMENT_PART_NAME);
        if (leftover.exists) leftover.delete();
      } catch {
        // Nothing more to do: the next read ignores the part file anyway.
      }
      throw error;
    }
  }
}
