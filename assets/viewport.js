// All UI positions are CSS pixels; stored positions are original pixel centres.
export class Viewport {
  constructor(width, height) {
    this.width = width; this.height = height;
    this.scale = 1; this.x = 0; this.y = 0;
  }
  fit(width, height) {
    this.scale = Math.min(Math.max(1, width - 24) / this.width, Math.max(1, height - 24) / this.height);
    this.x = (width - this.width * this.scale) / 2;
    this.y = (height - this.height * this.scale) / 2;
  }
  toCanvas(u, v) { return [this.x + (u + .5) * this.scale, this.y + (v + .5) * this.scale]; }
  toImage(x, y) {
    if (x < this.x || y < this.y || x >= this.x + this.width * this.scale || y >= this.y + this.height * this.scale) return null;
    return [Math.max(0, Math.min(this.width - 1, (x - this.x) / this.scale - .5)),
      Math.max(0, Math.min(this.height - 1, (y - this.y) / this.scale - .5))].map(v => Math.round(v * 10000) / 10000);
  }
  zoom(factor, x, y) {
    const scale = Math.max(.1, Math.min(16, this.scale * factor));
    const ratio = scale / this.scale;
    this.x = x - (x - this.x) * ratio; this.y = y - (y - this.y) * ratio; this.scale = scale;
  }
}
