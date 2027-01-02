// Reading a small file a process of the job's user may have put in place:
// never through a link, never blocking on a pipe, never more than `max`
// bytes. Tested in test/files.test.js.
import { closeSync, constants, fstatSync, lstatSync, openSync, readSync } from "node:fs";

// The file's bytes, or null when it is not a regular file of at most `max`
// bytes (or cannot be read).
export function readRegular(file, max) {
  let fd;
  try {
    const st = lstatSync(file);
    if (!st.isFile() || st.size > max) return null;
    fd = openSync(file, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    const at = fstatSync(fd);
    if (!at.isFile() || at.size > max || at.ino !== st.ino || at.dev !== st.dev) return null;
    const buf = Buffer.alloc(max + 1);
    let n = 0;
    for (let k; n <= max && (k = readSync(fd, buf, n, max + 1 - n, n)) > 0;) n += k;
    return n > max ? null : buf.subarray(0, n);
  } catch {
    return null;
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
}
