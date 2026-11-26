/**
 * Uniformes Raster für Nachbarschaftsabfragen.
 *
 * Wiederverwendet Bucket-Arrays über Frames hinweg, damit `rebuild()` keine
 * neuen Arrays pro Frame erzeugt (weniger GC-Druck auf Mobilgeräten).
 */

const CELL = 72;

export class SpatialGrid {
  constructor() {
    this.cells = new Map();
    this.bucketPool = [];
  }

  static key(cx, cy) {
    return cx * 46341 + cy;
  }

  clear() {
    for (const bucket of this.cells.values()) {
      bucket.length = 0;
      this.bucketPool.push(bucket);
    }
    this.cells.clear();
  }

  rebuild(items) {
    this.clear();
    for (const item of items) {
      const key = SpatialGrid.key(Math.floor(item.x / CELL), Math.floor(item.y / CELL));
      let bucket = this.cells.get(key);
      if (!bucket) {
        bucket = this.bucketPool.pop() ?? [];
        this.cells.set(key, bucket);
      }
      bucket.push(item);
    }
  }

  /** Alle Einträge in Zellen, die den Kreis (x, y, radius) berühren. */
  query(x, y, radius, out = []) {
    out.length = 0;
    const minX = Math.floor((x - radius) / CELL);
    const maxX = Math.floor((x + radius) / CELL);
    const minY = Math.floor((y - radius) / CELL);
    const maxY = Math.floor((y + radius) / CELL);

    for (let cx = minX; cx <= maxX; cx++) {
      for (let cy = minY; cy <= maxY; cy++) {
        const bucket = this.cells.get(SpatialGrid.key(cx, cy));
        if (bucket) {
          for (let i = 0; i < bucket.length; i++) out.push(bucket[i]);
        }
      }
    }
    return out;
  }
}

export const enemyGrid = new SpatialGrid();
