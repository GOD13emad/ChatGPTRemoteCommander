import fs from 'node:fs';

function sameSnapshot(left, right) {
  return left.dev === right.dev && left.ino === right.ino
    && left.mode === right.mode && left.uid === right.uid && left.gid === right.gid
    && left.nlink === right.nlink && left.size === right.size
    && left.mtimeNs === right.mtimeNs && left.ctimeNs === right.ctimeNs;
}

/** Read only the ordinary file that passed the caller's metadata checks. */
export function readPinnedFileSync(file, maximum, expected, errorCode = 'PINNED_FILE_CHANGED') {
  const reject = () => { throw Object.assign(new Error(errorCode), { code: errorCode }); };
  const flags = fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW ?? 0)
    | (fs.constants.O_NONBLOCK ?? 0);
  let fd;
  let data;
  try {
    fd = fs.openSync(file, flags);
    const opened = fs.fstatSync(fd, { bigint: true });
    if (!opened.isFile() || !Number.isSafeInteger(maximum) || maximum < 0
      || opened.size < 0n || opened.size > BigInt(maximum)) reject();
    const current = fs.lstatSync(file, { bigint: true });
    if (!current.isFile() || current.isSymbolicLink() || !sameSnapshot(opened, current)) reject();
    if (expected && !sameSnapshot(opened, expected)) reject();

    data = Buffer.alloc(Number(opened.size));
    for (let offset = 0; offset < data.length;) {
      const count = fs.readSync(fd, data, offset, data.length - offset, offset);
      if (count === 0) reject();
      offset += count;
    }
    if (!sameSnapshot(opened, fs.fstatSync(fd, { bigint: true }))
      || !sameSnapshot(opened, fs.lstatSync(file, { bigint: true }))) reject();
    const result = data;
    data = undefined;
    return result;
  } finally {
    data?.fill(0);
    if (fd !== undefined) fs.closeSync(fd);
  }
}
