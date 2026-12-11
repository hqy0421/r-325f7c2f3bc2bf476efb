
import { createHash } from 'node:crypto';
import { mkdir, open, readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';

const digestPattern = /^[a-f0-9]{64}$/;

export class MediaStore {
  #root;
  #pending = new Map();

  constructor(root) {
    this.#root = root;
  }

  async storeCapture(capture) {
    const { image, ...facts } = capture;
    const digest = createHash('sha256').update(image).digest('hex');
    let operation = this.#pending.get(digest);
    if (!operation) {
      operation = this.#write(digest, image);
      this.#pending.set(digest, operation);
    }
    try {
      await operation;
    } finally {
      this.#pending.delete(digest);
    }
    return { ...facts, digest, bytes: image.length, url: '/media/' + digest + '.png' };
  }

  async #write(digest, image) {
    await mkdir(this.#root, { recursive: true });
    let file;
    try {
      file = await open(this.#path(digest), 'wx');
      await file.writeFile(image);
    } catch (error) {
      if (error.code !== 'EEXIST') {
        throw error;
      }
      const saved = await stat(this.#path(digest));
      if (saved.size !== image.length) {
        throw new Error('The recorded image is incomplete.');
      }
    } finally {
      await file?.close();
    }
  }

  #path(id) {
    if (!digestPattern.test(id)) {
      throw new Error('Unknown image identifier.');
    }
    return join(this.#root, id + '.png');
  }

  async read(id) {
    await this.#pending.get(id);
    try {
      return await readFile(this.#path(id));
    } catch (error) {
      if (error.code === 'ENOENT') {
        return null;
      }
      throw error;
    }
  }
}
