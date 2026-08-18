import { open, type FileHandle } from 'node:fs/promises'

/**
 * Random-access byte source. The ZIP reader only ever needs to read specific
 * offsets, never the whole file — this satisfies dev prompt §5 (no whole-file
 * reads; 2.8 GB files must work) and lets the same reader run over an in-memory
 * buffer in tests.
 */
export interface RandomAccessSource {
  size(): Promise<number>
  /** Read up to `length` bytes at `offset`. May return fewer near EOF. */
  read(offset: number, length: number): Promise<Uint8Array>
  close(): Promise<void>
}

/** In-memory source (tests, or data already resident). */
export class BufferSource implements RandomAccessSource {
  constructor(private readonly buf: Uint8Array) {}

  async size(): Promise<number> {
    return this.buf.length
  }

  async read(offset: number, length: number): Promise<Uint8Array> {
    if (length <= 0) return new Uint8Array(0)
    const start = Math.max(0, Math.min(offset, this.buf.length))
    const end = Math.max(start, Math.min(offset + length, this.buf.length))
    return this.buf.subarray(start, end)
  }

  async close(): Promise<void> {
    /* nothing to release */
  }
}

/**
 * File source. Opens the path READ-ONLY ('r'). This is the implementation-level
 * guarantee for dev prompt §4 / spec §22 §84: the original file is never opened
 * for writing, so it can never be modified by the repair pipeline.
 */
export class FileSource implements RandomAccessSource {
  private constructor(
    private readonly handle: FileHandle,
    private readonly fileSize: number,
  ) {}

  static async open(path: string): Promise<FileSource> {
    const handle = await open(path, 'r')
    try {
      const stat = await handle.stat()
      return new FileSource(handle, stat.size)
    } catch (err) {
      await handle.close()
      throw err
    }
  }

  async size(): Promise<number> {
    return this.fileSize
  }

  async read(offset: number, length: number): Promise<Uint8Array> {
    if (length <= 0 || offset >= this.fileSize) return new Uint8Array(0)
    const clampedLen = Math.min(length, this.fileSize - offset)
    const buf = Buffer.allocUnsafe(clampedLen)
    const { bytesRead } = await this.handle.read(buf, 0, clampedLen, offset)
    return buf.subarray(0, bytesRead)
  }

  async close(): Promise<void> {
    await this.handle.close()
  }
}
