
export class DevTools {
  #socket;
  #serial = 0;
  #requests = new Map();

  static async connect(url) {
    const parsed = new URL(url);
    if (parsed.protocol !== 'ws:' || parsed.hostname !== '127.0.0.1') {
      throw new Error('The recorder only connects to its local browser.');
    }
    const socket = new WebSocket(url);
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        socket.close();
        reject(new Error('DevTools did not connect.'));
      }, 5000);
      socket.addEventListener('open', () => {
        clearTimeout(timer);
        resolve();
      }, { once: true });
      socket.addEventListener('error', () => {
        clearTimeout(timer);
        reject(new Error('Could not connect to Chromium.'));
      }, { once: true });
    });
    return new DevTools(socket);
  }

  constructor(socket) {
    this.#socket = socket;
    socket.addEventListener('message', event => this.#receive(event.data));
    socket.addEventListener('close', () => {
      for (const { reject } of this.#requests.values()) {
        reject(new Error('Chromium disconnected.'));
      }
    });
  }

  #receive(data) {
    const message = JSON.parse(data);
    if (!message.id) {
      return;
    }
    const request = this.#requests.get(message.id);
    if (!request) {
      return;
    }
    if (message.error) {
      request.reject(new Error(message.error.message));
    } else {
      request.resolve(message.result ?? {});
    }
  }


  send(method, params = {}) {
    if (this.#socket.readyState !== WebSocket.OPEN) {
      return Promise.reject(new Error('The browser connection is closed.'));
    }
    const id = ++this.#serial;
    let timer;
    return new Promise((resolve, reject) => {
      timer = setTimeout(() => reject(new Error(method + ' timed out.')), 10000);
      this.#requests.set(id, { resolve, reject });
      this.#socket.send(JSON.stringify({ id, method, params }));
    }).finally(() => {
      clearTimeout(timer);
      this.#requests.delete(id);
    });
  }

  async evaluate(expression, options = {}) {
    const reply = await this.send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
      ...options
    });
    if (reply.exceptionDetails) {
      throw new Error(reply.exceptionDetails.exception?.description ?? reply.exceptionDetails.text);
    }
    return reply.result.value;
  }

  close() {
    this.#socket.close();
  }
}

export async function capturePageImage(page) {
  const requestedAt = Date.now();
  const screenshot = await page.send('Page.captureScreenshot', {
    format: 'png',
    fromSurface: true,
    captureBeyondViewport: false
  });
  const image = Buffer.from(screenshot.data, 'base64');
  const { width, height } = pngDimensions(image);
  return { image, width, height, requestedAt, completedAt: Date.now() };
}

export function pngDimensions(buffer) {
  if (buffer.length < 24 || !buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) {
    throw new Error('Chromium did not return a PNG.');
  }
  if (buffer.toString('ascii', 12, 16) !== 'IHDR') {
    throw new Error('PNG dimensions are unavailable.');
  }
  return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
}
