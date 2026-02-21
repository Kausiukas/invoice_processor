/**
 * Minimal polyfills for pdfjs-dist (used by pdf-parse) in Node.js.
 * Must be imported first in extract.js so they exist before pdf-parse loads.
 */
if (typeof globalThis.DOMMatrix === 'undefined') {
  globalThis.DOMMatrix = class DOMMatrix {
    constructor(init) {
      this.a = 1
      this.b = 0
      this.c = 0
      this.d = 1
      this.e = 0
      this.f = 0
      if (init && typeof init === 'string' && init.startsWith('matrix')) {
        const m = init.replace(/matrix\(|\)/g, '').split(/\s*,\s*/).map(Number)
        if (m.length >= 6) {
          this.a = m[0]
          this.b = m[1]
          this.c = m[2]
          this.d = m[3]
          this.e = m[4]
          this.f = m[5]
        }
      }
    }
    scale() { return this }
    invert() { return new DOMMatrix() }
    multiply() { return this }
    translate() { return this }
    transformPoint() { return { x: 0, y: 0 } }
  }
}

if (typeof globalThis.ImageData === 'undefined') {
  globalThis.ImageData = class ImageData {
    constructor(data, width, height) {
      this.data = data || new Uint8ClampedArray((width || 1) * (height || 1) * 4)
      this.width = width || 1
      this.height = height || 1
    }
  }
}

if (typeof globalThis.Path2D === 'undefined') {
  globalThis.Path2D = class Path2D {
    constructor() {}
    addPath() {}
    arc() {}
    rect() {}
    moveTo() {}
    lineTo() {}
    closePath() {}
  }
}
