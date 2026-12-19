const SECTOR = 2048
const PATH_TABLE_SIZE = 10
// Sectors 0-15 are reserved for boot code, then the two volume descriptors.
const PATH_TABLE_LE = 18
const PATH_TABLE_BE = 19
const ROOT_DIRECTORY = 20
const FIRST_FILE = 21

function bothEndian16(buffer: Buffer, value: number, offset: number) {
  buffer.writeUInt16LE(value, offset)
  buffer.writeUInt16BE(value, offset + 2)
}

function bothEndian32(buffer: Buffer, value: number, offset: number) {
  buffer.writeUInt32LE(value, offset)
  buffer.writeUInt32BE(value, offset + 4)
}

function directoryRecord(
  name: Buffer,
  {
    isDirectory,
    sector,
    size,
  }: Record<"sector" | "size", number> & {
    isDirectory: boolean
  },
) {
  const length = 33 + name.length
  const record = Buffer.alloc(length + (length % 2))
  record[0] = record.length
  bothEndian32(record, sector, 2)
  bothEndian32(record, size, 10)
  // The recording date: 1 January 2000, so equal files give equal images.
  record.set([100, 1, 1, 0, 0, 0, 0], 18)
  record[25] = isDirectory ? 2 : 0
  bothEndian16(record, 1, 28)
  record[32] = name.length
  name.copy(record, 33)
  return record
}

function pathTable(bigEndian: boolean) {
  const table = Buffer.alloc(SECTOR)
  table[0] = 1
  if (bigEndian) {
    table.writeUInt32BE(ROOT_DIRECTORY, 2)
    table.writeUInt16BE(1, 6)
  } else {
    table.writeUInt32LE(ROOT_DIRECTORY, 2)
    table.writeUInt16LE(1, 6)
  }
  return table
}

/**
 * A small ISO 9660 image with `files` in its root, for handing cloud-init its
 * configuration on a disk. Linux shows the names in lower case.
 */
export function buildSeedImage(
  label: string,
  files: Record<string, string>,
): Buffer {
  const contents: Buffer[] = []
  const records = [
    directoryRecord(Buffer.from([0]), {
      isDirectory: true,
      sector: ROOT_DIRECTORY,
      size: SECTOR,
    }),
    directoryRecord(Buffer.from([1]), {
      isDirectory: true,
      sector: ROOT_DIRECTORY,
      size: SECTOR,
    }),
  ]

  let sector = FIRST_FILE
  for (const [name, text] of Object.entries(files).toSorted(([a], [b]) =>
    a < b ? -1 : 1,
  )) {
    const data = Buffer.from(text, "utf8")
    const sectors = Math.max(Math.ceil(data.length / SECTOR), 1)
    const padded = Buffer.alloc(sectors * SECTOR)
    data.copy(padded)
    contents.push(padded)
    records.push(
      directoryRecord(Buffer.from(`${name.toUpperCase()}.;1`, "latin1"), {
        isDirectory: false,
        sector,
        size: data.length,
      }),
    )
    sector += sectors
  }

  const root = Buffer.alloc(SECTOR)
  const listing = Buffer.concat(records)
  if (listing.length > SECTOR) throw new Error("Too many files for the image")
  listing.copy(root)

  const volume = Buffer.alloc(SECTOR)
  volume[0] = 1
  volume.write("CD001", 1, "latin1")
  volume[6] = 1
  volume.fill(" ", 8, 72)
  volume.write(label, 40, 32, "latin1")
  bothEndian32(volume, sector, 80)
  bothEndian16(volume, 1, 120)
  bothEndian16(volume, 1, 124)
  bothEndian16(volume, SECTOR, 128)
  bothEndian32(volume, PATH_TABLE_SIZE, 132)
  volume.writeUInt32LE(PATH_TABLE_LE, 140)
  volume.writeUInt32BE(PATH_TABLE_BE, 148)
  records[0]?.copy(volume, 156)
  volume.fill(" ", 190, 813)
  // Created, modified, expires, effective: "not specified".
  for (const offset of [813, 830, 847, 864]) {
    volume.fill("0", offset, offset + 16)
  }
  volume[881] = 1

  const terminator = Buffer.alloc(SECTOR)
  terminator[0] = 255
  terminator.write("CD001", 1, "latin1")
  terminator[6] = 1

  return Buffer.concat([
    Buffer.alloc(16 * SECTOR),
    volume,
    terminator,
    pathTable(false),
    pathTable(true),
    root,
    ...contents,
  ])
}
