// An OLE compound file (MSI installers, old Word, Excel and PowerPoint files, Outlook messages) tells what it is by the
// class id of its root folder (/check). Only that 16-byte id is read: the first entry of the first directory sector.
import { guid, u16, u32 } from './bytes.js';

const KINDS = {
  '000c1084-0000-0000-c000-000000000046': 'msi',
  '000c1086-0000-0000-c000-000000000046': 'msp',
  '000c1082-0000-0000-c000-000000000046': 'mst',
  '00020906-0000-0000-c000-000000000046': 'word',
  '00020900-0000-0000-c000-000000000046': 'word',
  '00020820-0000-0000-c000-000000000046': 'excel',
  '00020810-0000-0000-c000-000000000046': 'excel',
  '64818d10-4f9b-11cf-86ea-00aa00b929e8': 'powerpoint',
  '00020d0b-0000-0000-c000-000000000046': 'outlook',
};

/**
 * @param {{ size: number, read: (offset: number, length: number) => Promise<Uint8Array> }} reader
 * @param {Uint8Array} head the first bytes of the file
 */
export async function readOle(reader, head) {
  const shift = u16(head, 0x1e) ?? 0;
  const dirSector = u32(head, 0x30) ?? 0xffffffff;
  if ((shift !== 9 && shift !== 12) || dirSector >= 0xfffffffa) return { kind: 'other', clsid: '' };
  const at = (dirSector + 1) * 2 ** shift;
  if (at + 128 > reader.size) return { kind: 'other', clsid: '' };
  const root = await reader.read(at, 128);
  // Entry type 5 is the root storage; its class id is at 0x50.
  if (root[0x42] !== 5) return { kind: 'other', clsid: '' };
  const clsid = guid(root, 0x50);
  return { kind: KINDS[clsid] ?? 'other', clsid };
}
